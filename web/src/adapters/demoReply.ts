// DEMO mode only (no Firebase config): canned, deterministic "AI" so the whole loop can be tried without a project.
// Every answer is badged "demo" in the UI. Real builds use Firebase AI Logic (firebaseAiLogic.ts).
import demo from '../../../shared/demo/ebc-pack.json';
import { normalize } from '../domain/engine';
import type { InferenceRequest, InferenceResult } from '../ports';

const lvl = (t: string, words: string[]) => {
  const hit = words.find(w => t.includes(w));
  if (!hit) return 0;
  const i = t.indexOf(hit), ctx = t.slice(Math.max(0, i - 25), i + hit.length + 25);
  if (/(worst|unbearable|splitting|can't get up|insoportable|peor)/.test(ctx)) return 3;
  if (/(bad|really|very|pounding|throbbing|moderate|a lot|mucho|fuerte|muy|moderad)/.test(ctx)) return 2;
  return 1;
};

export function demoReply(r: InferenceRequest): InferenceResult {
  const device = r.mode === 'only_on_device' || r.mode === 'prefer_on_device';
  const src = device ? 'device' as const : 'cloud' as const;
  const t = normalize(r.text ?? '');
  const out = (o: unknown): InferenceResult => ({ raw: JSON.stringify(o), source: src });
  switch (r.task) {
    case 'extract': {
      const no = (w: string) => new RegExp(`(no|sin) ${w}`).test(t);
      return out({
        headache: no('headache') || no('dolor de cabeza') ? 0 : lvl(t, ['headache', 'head hurts', 'head is pounding', 'dolor de cabeza', 'cabeza']),
        gi: lvl(t, ['nause', 'threw up', 'vomit', "didn't eat", 'not hungry', 'no appetite', 'appetite is poor', 'queasy', 'sin hambre', 'vomit', 'nausea']),
        fatigue: lvl(t, ['tired', 'exhausted', 'weak', 'drained', 'cansad', 'agotad', 'debil']),
        dizziness: lvl(t, ['dizzy', 'lightheaded', 'light headed', 'faint', 'spinning', 'marea']),
        hints: /wobbl|unsteady|stumbl/.test(t) ? ['ataxia'] : [], unclear: /^(not great|meh|so so|regular|mas o menos)$/.test(t),
      });
    }
    case 'followup': return out({ symptom: 'headache', question: r.prompt.includes('Spanish') ? '¿Te duele la cabeza ahora?' : 'Do you have a headache right now?' });
    case 'explain': return out(JSON.parse(r.text ?? '{}').decision === 'go_down'
      ? { title: 'Go down now', body: 'A danger sign was found. Go down now with someone; even 300 to 1,000 m lower helps a lot.' }
      : JSON.parse(r.text ?? '{}').decision === 'no_higher'
        ? { title: "Don't go higher today", body: 'This is altitude sickness. Rest here, drink, and check again in 4 hours. If it gets worse, go down.' }
        : { title: 'You can continue', body: 'No altitude sickness by the score. Go slow, drink, and check again this evening.' });
    case 'ask': return out({ answer: 'Demo mode: trip answers come from your pack (altitudes, villages, helipads, signal spots).', fromPack: true });
    case 'medq': return { raw: JSON.stringify({ answer: 'Demo mode: a real build asks cloud Gemini with Google Search grounding and shows the sources.', caution: 'Confirm with a doctor or pharmacist.' }), source: 'cloud' };
    case 'packRead': return out({ routeName: demo.routeName, days: demo.days });
    case 'packFix': return out({ routeName: demo.routeName, days: demo.days });
    case 'packPlaces': return out({ places: demo.places });
    default: return out({});
  }
}
