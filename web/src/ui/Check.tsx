// ③ Check one person: their words -> [code red-flag scan] -> Nano extracts -> (one follow-up, answered by taps)
// -> guided tests only when needed -> code decides -> Result. The tap form works with no AI at all.
import { useRef, useState } from 'react';
import { breathsPerMin, needTests, type Flag, type Gait, type Scores } from '../domain/engine';
import { FLAG_LABEL, FORM_QUESTIONS, LEVELS } from '../domain/templates';
import type { WordsResult } from '../features/check';
import { Badge, go, useApp } from './common';

type Step = 'words' | 'busy' | 'followup' | 'form' | 'tests';
const SIGNS: Flag[] = ['confusion', 'drowsy', 'breathless_rest', 'cough_froth', 'blue_lips'];

function Mic({ lang, onText }: { lang: 'en' | 'es'; onText: (t: string) => void }) {
  const SR = (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition;
  const [on, setOn] = useState(false);
  if (!SR) return null;
  const start = () => {
    const r = new SR();
    r.lang = lang === 'es' ? 'es-ES' : 'en-US';
    if ('processLocally' in r) r.processLocally = true; // on-device speech-to-text where Chrome supports it
    r.interimResults = false;
    r.onresult = (e: any) => onText(Array.from(e.results as ArrayLike<any>).map((x: any) => x[0].transcript).join(' '));
    r.onend = () => setOn(false);
    r.onerror = () => setOn(false);
    setOn(true); r.start();
  };
  return <button className="tap" onClick={start} disabled={on}>{on ? '🎙 Listening…' : lang === 'es' ? '🎙 ¿Cómo te sientes?' : '🎙 How do you feel?'}</button>;
}

function Levels({ value, onPick, lang }: { value: number | null; onPick: (n: number) => void; lang: 'en' | 'es' }) {
  return <div className="levels">{LEVELS[lang].map((l, n) => <button key={n} className={value === n ? 'sel' : ''} onClick={() => onPick(n)}>{n} · {l}</button>)}</div>;
}

function BreathCounter({ onDone }: { onDone: (bpm: number) => void }) {
  const [count, setCount] = useState(0), [left, setLeft] = useState<number | null>(null), [first, setFirst] = useState<number | null>(null);
  const timer = useRef<number>(0);
  const start = () => {
    setCount(0); setLeft(30);
    const t0 = Date.now();
    timer.current = window.setInterval(() => {
      const l = 30 - Math.floor((Date.now() - t0) / 1000);
      setLeft(Math.max(0, l));
      if (l <= 0) window.clearInterval(timer.current);
    }, 250);
  };
  const running = left != null && left > 0;
  const finished = left === 0;
  return <div>
    {!running && !finished && <button className="btn ghost" onClick={start}>{first == null ? 'Start 30-second breath count' : 'Count again (30 s)'}</button>}
    {running && <button className="tap" onClick={() => setCount(c => c + 1)}>Tap each breath · {count}<br /><small>{left}s</small></button>}
    {finished && <div className="row">
      <span className="grow">{count} breaths in 30 s = <b>{breathsPerMin(count, first)}</b>/min{first != null ? ' (two counts)' : ''}</span>
      {first == null && <button className="btn small ghost" onClick={() => { setFirst(count); setLeft(null); }}>Count once more</button>}
      <button className="btn small" onClick={() => onDone(first == null ? breathsPerMin(count) : breathsPerMin(first, count))}>Use this</button>
    </div>}
  </div>;
}

export function Check({ personId }: { personId: string }) {
  const [app, s] = useApp();
  const person = s.people.find(p => p.id === personId);
  const [step, setStep] = useState<Step>('words');
  const [text, setText] = useState('');
  const [w, setW] = useState<WordsResult | null>(null);
  const [scores, setScores] = useState<Partial<Scores>>({});
  const [gait, setGait] = useState<Gait>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const [observed, setObserved] = useState<Flag[]>([]);
  const [spo2, setSpo2] = useState('');
  if (!person || !s.trip) { go('#/today'); return null; }
  const lang = person.lang;

  async function done(sc: Scores | null, wr: WordsResult, withTests: boolean) {
    setStep('busy');
    const tests = withTests ? { gait, breathsPerMin: bpm, observed, spo2: spo2 ? +spo2 : null } : null;
    const rec = await app.finish(personId, wr, sc, tests, text);
    go(`#/result/${rec.id}`);
  }
  async function analyze() {
    setStep('busy');
    const r = await app.words(text, lang);
    setW(r);
    if (r.codeFlags.length) return done(null, r, false); // red flag found by code: no AI needed to decide
    if (r.needForm) { setScores({}); return setStep('form'); }
    setScores(r.scores!);
    if (r.followup) return setStep('followup');
    return r.needTests ? setStep('tests') : done(r.scores, r, false);
  }
  const full = (x: Partial<Scores>): x is Scores => ['headache', 'gi', 'fatigue', 'dizziness'].every(k => (x as any)[k] != null);
  const afterScores = (sc: Scores, wr: WordsResult) => needTests(sc, wr.hints, [], app.rules) ? setStep('tests') : done(sc, wr, false);
  const formW = (): WordsResult => w ?? { codeFlags: [], scores: null, hints: [], source: 'form', followup: null, needForm: true, needTests: false, calls: 0 };

  return (
    <div>
      <div className="card">
        <div className="row"><h2 className="grow">Check {person.name}</h2><span className="muted">{person.code} · {s.trip.pack.days[app.dayIndex()].sleepAltM} m</span></div>
        {step === 'words' && <>
          <p className="muted">Ask them how they feel and let them answer in their own words. Their words stay on this phone.</p>
          <Mic lang={lang} onText={t => setText(x => (x ? x + ' ' : '') + t)} />
          <label className="f">Their words</label>
          <textarea value={text} onChange={e => setText(e.target.value)} placeholder={lang === 'es' ? 'Solo cansada, un poco de dolor de cabeza…' : 'Bad headache, didn\'t eat, a bit dizzy…'} />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn big" disabled={!text.trim()} onClick={analyze}>Check</button>
            <button className="btn ghost" onClick={() => { setW(null); setStep('form'); }}>Use the 4-question tap form</button>
          </div>
        </>}
        {step === 'busy' && <p>Checking… <span className="muted">(code first, then Gemini Nano on this device)</span></p>}

        {step === 'followup' && w?.followup && <>
          <p>Their words: "{text}" <Badge source={w.source} /></p>
          <h3>{w.followup.question}</h3>
          <Levels lang={lang} value={null} onPick={n => { const sc = { ...(scores as Scores), [w.followup!.symptom]: n }; setScores(sc); afterScores(sc, w); }} />
        </>}

        {step === 'form' && <>
          <p className="muted">{w?.needForm ? 'The on-device model is not available or too slow, so we use the standard Lake Louise questions. Same score, no AI.' : 'The 2018 Lake Louise questions. Same score, no AI.'}</p>
          {(Object.keys(FORM_QUESTIONS[lang]) as (keyof Scores)[]).map(k => <div key={k}>
            <label className="f">{FORM_QUESTIONS[lang][k]}</label>
            <Levels lang={lang} value={scores[k] ?? null} onPick={n => setScores({ ...scores, [k]: n })} />
          </div>)}
          <button className="btn big" style={{ marginTop: 12 }} disabled={!full(scores)} onClick={() => afterScores(scores as Scores, formW())}>Next</button>
        </>}

        {step === 'tests' && w !== undefined && <>
          {w && <p>Their words: "{text}" <Badge source={w.source} /></p>}
          <div className="warn">A few quick checks you do <b>for</b> them (a sick person can't judge themselves).</div>
          <h3>1 · Heel-to-toe walk</h3>
          <p className="muted">Ask them to walk 10 steps in a straight line, heel touching toe. Watch closely.</p>
          <div className="three">{(['ok', 'wobbly', 'cannot'] as const).map(g => <button key={g} className={gait === g ? 'sel' : ''} onClick={() => setGait(g)}>{{ ok: 'Steady', wobbly: 'Wobbly', cannot: "Can't do it" }[g]}</button>)}</div>
          <h3 style={{ marginTop: 14 }}>2 · Breathing at rest</h3>
          <p className="muted">They sit still for a minute first. Tap once for every breath for 30 seconds.</p>
          {bpm == null ? <BreathCounter onDone={setBpm} /> : <p><b>{bpm}</b> breaths/min <button className="btn small ghost" onClick={() => setBpm(null)}>Redo</button></p>}
          <h3 style={{ marginTop: 14 }}>3 · Do you see any of these?</h3>
          {SIGNS.map(f => <label key={f} className="person" style={{ cursor: 'pointer' }}>
            <input type="checkbox" checked={observed.includes(f)} onChange={e => setObserved(e.target.checked ? [...observed, f] : observed.filter(x => x !== f))} />
            <span className="grow">{FLAG_LABEL[f]}{w?.hints.includes(f) ? ' · mentioned in their words' : ''}</span></label>)}
          <label className="f">Oxygen (SpO₂ %) from a pulse oximeter, optional (trend only, never overrides symptoms)</label>
          <input type="number" value={spo2} onChange={e => setSpo2(e.target.value)} />
          <button className="btn big" style={{ marginTop: 12 }} disabled={gait == null} onClick={() => done(full(scores) ? scores : w?.scores ?? null, w ?? formW(), true)}>See result</button>
        </>}
      </div>
    </div>
  );
}
