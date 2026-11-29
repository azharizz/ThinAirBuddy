// The Check pipeline (PRODUCT.md §6.3): max 3 Nano calls, usually 2. Code decides; Nano reads words and explains.
//   0. code red-flag scan  -> hit: straight to verdict (0-1 calls)
//   1. extract  (Nano, on-device only)      -> scores + hints
//   2. followup (Nano, only if "unclear")   -> one question, answered by TAPS (no extra AI call)
//   3. explain  (Nano, ONLY_ON_DEVICE)      -> plain words; template text if slow/missing (never the cloud: health text)
import { decideVerdict, needTests, scanHints, scanRedFlags, testFlags, ZERO, type Flag, type Prev, type Rules, type Scores, type Tests } from '../domain/engine';
import { FOLLOWUP_FALLBACK, template, type Lang } from '../domain/templates';
import type { InferenceRouter } from './inferenceRouter';

export type Source = 'device' | 'cloud' | 'form' | 'code' | 'template';
export type WordsResult = {
  codeFlags: Flag[]; scores: Scores | null; hints: Flag[]; source: Source;
  followup: { symptom: keyof Scores; question: string } | null;
  needForm: boolean; needTests: boolean; calls: number;
};
export type CheckOutcome = {
  verdict: 'ok' | 'no_higher' | 'go_down'; ruleIds: string[]; total: number; ams: boolean; band: string;
  flags: Flag[]; scores: Scores; explain: { title: string; body: string; source: Source }; calls: number; inferredBy: Source;
};

/** Count only calls that reached a model (not "no device" / "queued" / "blocked"). */
const madeCall = (s: string) => !['no_device', 'queued', 'blocked'].includes(s);

/** context: the last check + ~150-token track facts (code-made), so "worse than before" is understood. Never names. */
export async function analyzeWords(text: string, lang: Lang, router: InferenceRouter, rules: Rules, context = 'no earlier check'): Promise<WordsResult> {
  const codeFlags = scanRedFlags(text, rules), codeHints = scanHints(text, rules);
  const base = { codeFlags, hints: codeHints, followup: null, needTests: codeHints.length > 0 };
  if (codeFlags.length) return { ...base, scores: null, source: 'code', needForm: false, calls: 0 };

  const r = await router.run<Scores & { hints: Flag[]; unclear: boolean }>('extract', { text, vars: { context } });
  if (r.status !== 'ok' && r.status !== 'draft') return { ...base, scores: null, source: 'form', needForm: true, calls: madeCall(r.status) ? 1 : 0 };
  const { headache, gi, fatigue, dizziness, hints: aiHints, unclear } = r.data!;
  const hints = [...new Set([...codeHints, ...(aiHints ?? [])])];
  const scores = { headache, gi, fatigue, dizziness };
  let followup: WordsResult['followup'] = null, calls = 1;
  if (unclear) {
    const f = await router.run<{ symptom: keyof Scores; question: string }>('followup', { text, vars: { lang: lang === 'es' ? 'Spanish' : 'English' } });
    if (madeCall(f.status)) calls++;
    followup = f.status === 'ok' ? f.data! : FOLLOWUP_FALLBACK[lang];
  }
  return { ...base, scores, hints, source: r.source ?? 'device', followup, needForm: false, needTests: needTests(scores, hints, codeFlags, rules), calls };
}

export async function finishCheck(a: {
  scores: Scores | null; codeFlags: Flag[]; tests: Tests | null; prev: Prev; lang: Lang; callsSoFar: number; inferredBy: Source; facts?: string;
}, router: InferenceRouter, rules: Rules): Promise<CheckOutcome> {
  const scores = a.scores ?? ZERO;
  const flags = [...new Set([...a.codeFlags, ...(a.tests ? testFlags(a.tests, rules) : [])])];
  const v = decideVerdict(scores, flags, a.prev, rules);
  let explain: CheckOutcome['explain'] = { ...template(v.verdict, a.lang), source: 'template' };
  let calls = a.callsSoFar;
  if (calls < rules.callBudget.check) {
    // Only the decision goes in (no names, no words): small and not sensitive.
    const facts = JSON.stringify({ decision: v.verdict, score: v.total, band: v.band, reasons: v.ruleIds.map(id => (rules.ruleText as Record<string, string>)[id]), trip: a.facts ?? '' });
    const e = await router.run<{ title: string; body: string }>('explain', { text: facts, vars: { lang: a.lang === 'es' ? 'Spanish' : 'English' } });
    if (madeCall(e.status)) calls++;
    if (e.status === 'ok' && e.source) explain = { ...e.data!, source: e.source };
  }
  return { ...v, flags, scores, explain, calls, inferredBy: a.inferredBy };
}
