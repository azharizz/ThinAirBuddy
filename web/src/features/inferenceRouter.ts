// InferenceRouter: the ONLY way features call AI. Order: decide (domain/router) -> token budget -> privacy guard
// -> Firebase AI Logic -> timeout fallback -> schema validation. Reused from Nobody Missing, plus the token budget
// measured in PRODUCT.md §2.2 (prompts <= ~1,000 tokens keep a Nano call under ~2.5 s).
import pack from '../../../shared/prompts/pack.json';
import { decide, isOnDeviceReady, type Mode, type TaskPolicy } from '../domain/router';
import { parseAndValidate, SCHEMAS } from '../domain/validate';
import type { GroundingPlace, InferencePort, InferenceResult } from '../ports';

export type RouteStatus = 'ok' | 'draft' | 'no_device' | 'queued' | 'blocked' | 'invalid' | 'error';
export type RouteResult<T = any> = { status: RouteStatus; data?: T; source?: 'device' | 'cloud'; raw?: string; errors?: string[]; places?: GroundingPlace[] };
export type RouterRules = {
  routerPolicy: Record<string, TaskPolicy>; accuracyBarPoints: number; models: Record<string, string>;
  timeouts: { deviceMs: number; cloudMs: number }; tokenBudget: number;
};
/** Why a call ran where it ran: shown in "Where AI ran". */
export type Why = 'private' | 'cloud_first' | 'offline_device' | 'needs_cloud' | 'device_slow' | 'cloud_slow' | 'too_big' | 'no_signal' | 'no_device' | 'cloud_fallback';
export type RunLog = { task: string; status: RouteStatus; source: 'device' | 'cloud' | null; why: Why; ms: number; at: number };
type Input = { text?: string; vars?: Record<string, string>; location?: { lat: number; lng: number }; image?: { mime: string; data: string } };

class Timeout extends Error {}
const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Timeout()), ms))]);
/** ~4 characters per token (English/Spanish). */
export const estTokens = (s: string) => Math.ceil(s.length / 4);

export type InferenceRouter = ReturnType<typeof createInferenceRouter>;

export function createInferenceRouter(inference: InferencePort, rules: RouterRules, online: () => boolean, prompts: Record<string, string> = pack.tasks, onLog?: (l: RunLog) => void) {
  function buildPrompt(task: string, vars: Record<string, string> = {}) {
    let p = prompts[task] ?? '';
    for (const [k, v] of Object.entries(vars)) p = p.split(`{${k}}`).join(v);
    return p;
  }

  async function call(task: string, policy: TaskPolicy, mode: Mode, input: Input): Promise<InferenceResult> {
    const prompt = buildPrompt(task, input.vars);
    const grounding = policy.grounding === 'maps' || policy.grounding === 'search' ? (policy.grounding as 'maps' | 'search') : undefined;
    const isDevice = mode === 'only_on_device' || mode === 'prefer_on_device';
    const req = { task, prompt, text: input.text, schema: SCHEMAS[policy.schema], mode, model: rules.models[policy.model], grounding, location: input.location, image: input.image };
    // The model is still loading (cold start ~8 s, measured): wait for it, as long as the warm-up's own cap (3 device
    // timeouts). Loading doesn't count toward the call's timeout. A model still not ready by then is stuck: tap form.
    if (isDevice && warming && !(await Promise.race([warming.then(() => true), new Promise<boolean>(ok => setTimeout(() => ok(false), rules.timeouts.deviceMs * 3))])))
      throw new Timeout();
    const cloudMs = input.image ? rules.timeouts.cloudMs * 3 : rules.timeouts.cloudMs; // reading a photo takes longer
    // A task may allow a slower device answer (planFill: no health data, not urgent).
    try { return await withTimeout(inference.generate(req), isDevice ? policy.deviceMs ?? rules.timeouts.deviceMs : cloudMs); }
    catch (e) {
      // Overloaded primary cloud model -> the lite model.
      const backup = rules.models.cloudLite;
      if (!isDevice && !(e instanceof Timeout) && req.model !== backup) return withTimeout(inference.generate({ ...req, model: backup }), cloudMs);
      throw e;
    }
  }

  async function run<T = any>(task: string, input: Input = {}): Promise<RouteResult<T>> {
    const t0 = Date.now();
    const { result, why } = await route<T>(task, input);
    onLog?.({ task, status: result.status, source: result.source ?? null, why, ms: Date.now() - t0, at: t0 });
    return result;
  }

  async function route<T>(task: string, input: Input): Promise<{ result: RouteResult<T>; why: Why }> {
    const policy = rules.routerPolicy[task];
    const isOnline = online();
    const status = await inference.onDeviceStatus();
    const dev = isOnDeviceReady(status !== 'no_api', status);
    const d = decide(task, { onDeviceAvailable: dev, online: isOnline }, rules.routerPolicy, rules.accuracyBarPoints);
    if (d.action === 'no_device') return { result: { status: 'no_device' }, why: 'no_device' };
    if (d.action === 'queue') return { result: { status: 'queued' }, why: 'no_signal' };
    if (d.action === 'block' || !d.mode) return { result: { status: 'blocked' }, why: 'no_device' };
    let mode = d.mode;
    let why: Why = policy.cloudOnly ? 'needs_cloud' : d.mode === 'prefer_in_cloud' ? 'cloud_first' : policy.sensitive ? 'private' : 'offline_device';

    // Token budget (measured): too big for a fast device answer.
    const tokens = estTokens(buildPrompt(task, input.vars) + (input.text ?? ''));
    if ((mode === 'only_on_device' || mode === 'prefer_on_device') && tokens > rules.tokenBudget) {
      if (policy.sensitive) input = { ...input, text: (input.text ?? '').slice(0, Math.max(200, rules.tokenBudget * 4 - buildPrompt(task, input.vars).length)) };
      else if (isOnline) { mode = 'only_in_cloud'; why = 'too_big'; }
    }

    let res: InferenceResult;
    try { res = await call(task, policy, mode, input); }
    catch (e) {
      const deviceTried = mode === 'only_on_device' || mode === 'prefer_on_device';
      // Health words never fall back to the cloud: the caller uses the tap form / template text.
      if (deviceTried && policy.sensitive) return { result: { status: 'error', errors: [String(e)] }, why: 'device_slow' };
      if (deviceTried && isOnline) {
        why = 'device_slow';
        try { res = await call(task, policy, 'only_in_cloud', input); } catch (e2) { return { result: { status: 'error', errors: [String(e2)] }, why }; }
      } else if (mode === 'prefer_in_cloud' && dev) {
        // Cloud slow or failing although "online": no health data here, so Nano may take it.
        why = 'cloud_slow';
        try { res = await call(task, policy, 'only_on_device', input); } catch (e2) { return { result: { status: 'error', errors: [String(e2)] }, why }; }
      } else return { result: { status: e instanceof Timeout && !deviceTried ? 'queued' : 'error', errors: [String(e)] }, why };
    }
    // Privacy guard post-check (SDK#10635): an on-device-only request must never be answered by the cloud.
    if (mode === 'only_on_device' && res.source !== 'device') return { result: { status: 'blocked', errors: ['cloud answered an on-device-only request'] }, why: 'no_device' };
    if (why === 'cloud_first' && res.source === 'device') why = 'cloud_fallback';
    const v = parseAndValidate<T>(res.raw, SCHEMAS[policy.schema]);
    if (!v.valid) return { result: { status: 'invalid', source: res.source, raw: res.raw, errors: v.errors }, why };
    return { result: { status: d.action === 'device_draft' ? 'draft' : 'ok', data: v.value, source: res.source, places: res.places }, why };
  }

  /** Load Gemini Nano at app start so the first check isn't slow (7.8 s cold, measured). No user data.
   *  A device call made while the model is still loading waits for it first: loading doesn't count against the timeout. */
  let warming: Promise<boolean> | null = null;
  function warm() {
    return warming ??= (async () => {
      if ((await inference.onDeviceStatus()) !== 'available') return false;
      try { await withTimeout(inference.generate({ task: 'warm', prompt: 'Reply with {}', schema: { type: 'object' }, mode: 'only_on_device', model: rules.models.cloudLite }), rules.timeouts.deviceMs * 3); return true; }
      catch { return false; }
    })();
  }

  return { run, warm };
}
