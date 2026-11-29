// Fixed texts: used when Nano is missing/slow (the decision is already made by code), and for the red-flag path.
import type { Verdict } from './engine';

export type Lang = 'en' | 'es';
const T: Record<Lang, Record<Verdict, { title: string; body: string }>> = {
  en: {
    ok: { title: 'OK to continue', body: 'No altitude sickness by the score. Drink, eat, go slow, and check again this evening or tomorrow morning.' },
    no_higher: { title: "Don't go higher. Rest", body: 'This is altitude sickness. Stay at this altitude or lower, rest, drink, and check again in 4 hours. If it gets worse, go down.' },
    go_down: { title: 'Go down now', body: 'This is a danger sign. Go down now, even at night if it is safe to walk. Do not go alone. Even 300 to 1,000 m lower helps a lot.' },
  },
  es: {
    ok: { title: 'Puedes continuar', body: 'Sin mal de altura según la puntuación. Bebe, come, ve despacio y revisa otra vez esta tarde o mañana temprano.' },
    no_higher: { title: 'No subas más. Descansa', body: 'Es mal de altura. Quédate a esta altura o más abajo, descansa, bebe y revisa otra vez en 4 horas. Si empeora, baja.' },
    go_down: { title: 'Baja ahora', body: 'Es una señal de peligro. Baja ahora, incluso de noche si es seguro caminar. No vayas solo. Bajar 300 a 1.000 m ayuda mucho.' },
  },
};
export const template = (v: Verdict, lang: Lang) => T[lang][v];

export const FOLLOWUP_FALLBACK: Record<Lang, { symptom: 'headache'; question: string }> = {
  en: { symptom: 'headache', question: 'How is your headache right now?' },
  es: { symptom: 'headache', question: '¿Cómo está tu dolor de cabeza ahora?' },
};

export const LEVELS: Record<Lang, string[]> = { en: ['None', 'Mild', 'Moderate', 'Severe'], es: ['Nada', 'Leve', 'Moderado', 'Fuerte'] };

export const FORM_QUESTIONS: Record<Lang, Record<'headache' | 'gi' | 'fatigue' | 'dizziness', string>> = {
  en: { headache: 'Headache', gi: 'Nausea / no appetite / vomiting', fatigue: 'Tired / weak', dizziness: 'Dizzy / light-headed' },
  es: { headache: 'Dolor de cabeza', gi: 'Náuseas / sin apetito / vómitos', fatigue: 'Cansancio / debilidad', dizziness: 'Mareo' },
};

export const FLAG_LABEL: Record<string, string> = {
  confusion: 'Confused or acting strangely', ataxia: "Can't walk heel-to-toe in a straight line", drowsy: 'Very drowsy, hard to wake',
  breathless_rest: 'Breathless while resting', cough_froth: 'Frothy or pink cough', blue_lips: 'Blue lips or fingertips',
  worse_after_rest: 'Worse despite rest', fast_breathing: 'Very fast breathing at rest',
};
export const FLAG_LABEL_ES: Record<string, string> = {
  confusion: 'Confusión o conducta extraña', ataxia: 'No puede caminar en línea recta talón-punta', drowsy: 'Muy somnoliento, cuesta despertarlo',
  breathless_rest: 'Falta de aire en reposo', cough_froth: 'Tos con espuma o rosada', blue_lips: 'Labios o dedos azulados',
  worse_after_rest: 'Peor a pesar del descanso', fast_breathing: 'Respiración muy rápida en reposo',
};
