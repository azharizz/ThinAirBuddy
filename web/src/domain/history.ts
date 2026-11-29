// Checks use the person's history (PRODUCT.md §6.14). Code writes the opening question from the last check
// (0 AI calls). The 4 Lake Louise items are always scored fresh; "was n" is shown next to each one.
import type { Scores } from './engine';
import type { Lang } from './templates';

export type LastCheck = { at: number; scores: Scores; total: number } | null;
const SEV: Record<Lang, string[]> = { en: ['', 'mild', 'moderate', 'bad'], es: ['', 'leve', 'moderado', 'fuerte'] };
const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function opener(last: LastCheck, lang: Lang): string {
  if (!last) return lang === 'es'
    ? '¿Cómo te sientes? ¿Dolor de cabeza, náuseas o poco apetito, cansancio, mareo?'
    : 'How do you feel? Any headache, nausea or poor appetite, tiredness, dizziness?';
  const t = hhmm(last.at), h = last.scores.headache;
  if (lang === 'es') return h
    ? `A las ${t} tenías dolor de cabeza ${SEV.es[h]}. ¿Está mejor, igual o peor? ¿Náuseas, cansancio, mareo?`
    : `A las ${t} estabas ${last.total ? 'un poco cansada o cansado' : 'bien'}, sin dolor de cabeza. ¿Cómo te sientes ahora? ¿Te duele la cabeza?`;
  return h
    ? `At ${t} you had a ${SEV.en[h]} headache. Better, same or worse? Any nausea, tiredness, dizziness?`
    : `At ${t} you felt ${last.total ? 'a bit tired' : 'fine'}, no headache. How do you feel now? Any headache?`;
}

/** Per symptom: +n / -n versus the last check (0 = same or no last check). */
export function deltas(now: Scores, last: LastCheck): Scores {
  const z = (k: keyof Scores) => (last ? now[k] - last.scores[k] : 0);
  return { headache: z('headache'), gi: z('gi'), fatigue: z('fatigue'), dizziness: z('dizziness') };
}

/** Context line given to Nano with the words (~40 tokens): lets it understand "worse than before". Never names. */
export const lastCheckText = (last: LastCheck) => last
  ? `last check ${hhmm(last.at)}: headache ${last.scores.headache}, nausea ${last.scores.gi}, fatigue ${last.scores.fatigue}, dizziness ${last.scores.dizziness} (0-3)`
  : 'no earlier check';
