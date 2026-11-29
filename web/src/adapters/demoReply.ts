// TESTS ONLY: scripted model replies for the pipeline tests. The app never uses canned AI answers.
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
  const device = r.mode === 'only_on_device';
  const src = device ? 'device' as const : 'cloud' as const;
  const t = normalize(r.text ?? '');
  const out = (o: unknown): InferenceResult => ({ raw: JSON.stringify(o), source: src });
  switch (r.task) {
    case 'extract': {
      const no = (w: string) => new RegExp(`(no|sin) ${w}`).test(t);
      return out({
        headache: no('headache') || no('dolor de cabeza') ? 0 : lvl(t, ['headache', 'head hurts', 'head is pounding', 'dolor de cabeza', 'cabeza']),
        gi: lvl(t, ['nause', 'threw up', 'vomit', "didn't eat", 'not hungry', 'no appetite', 'appetite is poor', 'queasy', 'sin hambre', 'vomit', 'nausea']),
        fatigue: lvl(t, ['tired', 'exhausted', 'wrecked', 'weak', 'drained', 'cansad', 'agotad', 'debil']),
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
    case 'planFill': {
      // Split "Dingboche tomorrow, rest there, then Thukla camp and Lobuche" into nights. The cloud also knows Thukla.
      const parts = (r.text ?? '').split(/,|\bthen\b|\band\b|\by luego\b|\.|;/i).map(x => x.trim()).filter(Boolean);
      return out({ days: parts.map(p => /\b(rest|descanso)\b/i.test(p)
        ? { place: '', rest: true, altM: null }
        : { place: p.replace(/\b(tomorrow|today|there|we go|go|to|then|day \d+|mañana|hoy)\b/gi, '').replace(/\s+/g, ' ').trim(), rest: false, altM: !device && /thukla/i.test(p) ? 4620 : null })
        .filter(d => d.rest || d.place) });
    }
    case 'incident': {
      const ev = [];
      if (/oxyg|oxíg/.test(t)) ev.push({ type: 'oxygen', detail: /(\d+)\s*(l|litre|liter)/.test(t) ? `Oxygen started, ${t.match(/(\d+)\s*(l|litre|liter)/)![1]} L/min (as stated)` : /two litres|2 litres|dos litros/.test(t) ? 'Oxygen started, 2 L/min (as stated)' : 'Oxygen started (flow not stated)', minutesAgo: null });
      if (/vomit/.test(t)) ev.push({ type: 'symptom', detail: /help|support|ayuda/.test(t) ? 'Vomited again; walking with support' : 'Vomited again', minutesAgo: null });
      if (/dexa|acetazol|diamox|nifedip|gave her the|gave him the/.test(t)) ev.push({ type: 'medicine', detail: `${/dexa/.test(t) ? 'Dexamethasone' : 'Medicine'} given (as stated). Dose: not stated`, minutesAgo: null });
      if (!ev.length) ev.push({ type: 'other', detail: (r.text ?? '').slice(0, 110), minutesAgo: null });
      return out({ events: ev });
    }
    case 'handover': return out({ title: 'Handover: altitude illness', body: (r.text ?? '').split('\n').slice(0, 8).join(' ') });
    case 'summary': {
      const es = r.prompt.includes('Spanish'), down = /descending/.test(r.text ?? '');
      return out({ text: es
        ? (down ? 'El grupo está bajando con el guía porque una persona empeoró por la noche. La agencia tiene la solicitud de evacuación. Próxima actualización cuando el teléfono encuentre señal.' : 'Todo normal según la última actualización. Próxima actualización cuando el teléfono encuentre señal.')
        : (down ? 'One person got worse overnight; the group is descending with the guide. The evacuation request is open with the agency. Next update when the phone finds signal.' : 'No issues at the last update. Next update when the phone finds signal.') });
    }
    case 'review': return out({ text: /go_down|no_higher/.test(r.text ?? '')
      ? 'Symptoms began on the first night above 4,000 m, right after the biggest climb of the trip. The score rose while staying at the same altitude, which is why the rule said go down. Next trip: slower days above 3,500 m.'
      : 'No altitude sickness so far: every check was OK, including the first night after the biggest climb. Keep the same pace and keep checking twice a day.' });
    case 'report': return out({ summary: 'Altitude illness during an EBC trek. Symptoms rose overnight at about 4,400 m; the fixed rules said go down; the group descended with the guide. Every line below keeps its original time and rule.', lines: (r.text ?? '').split('\n').filter(Boolean) });
    case 'recheck': {
      const lines = (r.text ?? '').split('\n'), sug = [];
      for (const l of lines) {
        const m = l.match(/^day (\d+): (.*?) (\d+|unknown) m/);
        if (!m) continue;
        if (m[3] === 'unknown' && /thukla/i.test(m[2])) sug.push({ day: +m[1], action: 'set_alt', altM: 4620, reason: 'Thukla is about 4,620 m (Google Maps).' });
        else if (/\[code warning R-GAIN\]/.test(l) && /lobuche/i.test(m[2])) sug.push({ day: +m[1], action: 'add_rest', altM: null, reason: `${m[2]} is a big climb with no rest day after: add one.` });
      }
      return out({ note: 'Places and altitudes checked with Google Maps. HRA Pheriche aid post is usually open in the autumn season.', suggestions: sug.slice(0, 3) });
    }
    default: return out({});
  }
}
