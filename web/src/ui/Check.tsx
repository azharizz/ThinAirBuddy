// ③ CHECK (PRODUCT.md §6.3, §6.14): the giraffe asks from the last check (code) -> their words (voice or typed)
// -> [code red-flag scan] -> Nano extracts (ONLY_ON_DEVICE) -> one follow-up if unclear -> correct any symptom with
// one tap ("was n") -> guided tests only when needed -> CODE decides -> Result. The tap form needs no AI at all.
import { useEffect, useRef, useState } from 'react';
import { breathsPerMin, needTests, ZERO, type Flag, type Gait, type Scores } from '../domain/engine';
import { deltas, opener } from '../domain/history';
import { FLAG_LABEL, FORM_QUESTIONS } from '../domain/templates';
import type { WordsResult } from '../features/check';
import { encodeResult } from '../features/pairing';
import { takeSay } from '../features/sim';
import { dueNow } from '../features/today';
import { Av, Badge, go, Hd, hhmm, Ic, simOn, Qr, sheet, Spark, toast, useApp, useSpeech } from './kit';
import { Mascot } from './Mascot';

const KEYS: (keyof Scores)[] = ['headache', 'gi', 'fatigue', 'dizziness'];
const ICON: Record<keyof Scores, string> = { headache: 'headache', gi: 'nausea', fatigue: 'fatigue', dizziness: 'dizzy' };
const LBL: Record<keyof Scores, string> = { headache: 'Headache', gi: 'Nausea / vomit', fatigue: 'Fatigue', dizziness: 'Dizziness' };
const SIGNS: Flag[] = ['confusion', 'drowsy', 'breathless_rest', 'cough_froth', 'blue_lips'];
/** Synthetic sentences for the demo (badged demo); real use is the mic or the text box. */
const DEMO_SAYS: Record<'en' | 'es', string[]> = {
  es: ['Solo cansada, un poco de dolor de cabeza', 'Peor dolor de cabeza, vomité, me siento mareada', '¿Puedo tomar ibuprofeno con mis pastillas de la presión?'],
  en: ['Feel great, a bit tired from the climb', 'Not great', 'Bad headache and I am really wrecked', "I can't catch my breath even sitting down"],
};

export function Check({ personId }: { personId: string }) {
  const [app, s] = useApp();
  const person = s.people.find(p => p.id === personId);
  const [text, setText] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const [w, setW] = useState<WordsResult | null>(null);
  const [x, setX] = useState<Scores | null>(null);
  const [follow, setFollow] = useState<{ symptom: keyof Scores; question: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tests, setTests] = useState<{ gait: Gait; bpm: number | null; observed: Flag[]; spo2: string }>({ gait: null, bpm: null, observed: [], spo2: '' });
  const [breathOpen, setBreathOpen] = useState(false);
  const sp = useSpeech(person?.lang ?? 'en', t => setText(t));
  // Simulator: the person's words arrive as if spoken into the mic; everything after is the normal check.
  useEffect(() => { const t = takeSay(personId); if (t) { setText(t); void hear(t); } }, [personId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!person) { go('#/today'); return null; }
  const lang = person.lang, last = app.lastCheck(person.id), f = app.facts();
  const inPerson = dueNow(app).find(d => d.kind === 'in_person' && d.person?.id === person.id);
  const companion = !!s.companion;
  const stepI = !said ? 0 : 1;

  async function hear(t: string) {
    t = t.trim(); if (!t) return;
    if (app.isMedQ(t)) {
      app.askMedicine(t, lang); setText('');
      toast(lang === 'es' ? 'Pregunta a un médico o a tu guía primero. Lo buscaré bien cuando haya señal.' : "Ask a doctor or your guide first. I'll look it up properly when there's signal.");
      return;
    }
    setBusy(true); setSaid(t);
    const r = await app.words(person!.id, t, lang);
    setBusy(false); setW(r);
    if (r.codeFlags.length) { await done(r, ZERO, false); return; } // red flags never wait for AI
    if (r.needForm) { setX({ ...ZERO }); toast('No on-device AI for these words: tap each symptom (same score, no AI).'); return; }
    setX(r.scores); setFollow(r.followup);
  }
  function tapForm() { setSaid(lang === 'es' ? '(formulario, sin IA)' : '(tap form, no AI)'); setX({ ...ZERO }); setW({ codeFlags: [], scores: null, hints: [], source: 'form', followup: null, needForm: true, needTests: false, calls: 0 }); }
  async function done(wr: WordsResult, sc: Scores, withTests: boolean) {
    setBusy(true);
    const sp2 = +tests.spo2;
    const t = withTests ? { gait: tests.gait, breathsPerMin: tests.bpm, observed: tests.observed, spo2: sp2 >= 50 && sp2 <= 100 ? sp2 : null } : null;
    const rec = await app.finish(person!.id, wr, sc, t, said ?? '');
    go(`#/result/${rec.id}`);
  }
  const top = <>
    <div className="prog">{['Listen', 'Confirm', 'Result'].map((l, i) => <div key={l} className={i < stepI ? 'dn' : i === stepI ? 'on' : ''}>{i + 1} · {l}</div>)}</div>
    <div className="who"><Av p={person} v={app.latest(person.id)?.verdict} s={54} /><div className="grow"><div className="n">{person.name.split(' ')[0]}{person.age ? `, ${person.age}` : ''}</div>
      <div className="mut"><Ic n="globe" s={12} /> {lang === 'es' ? 'speaks Spanish' : 'English'} · history <Spark totals={app.checksOf(person.id).reverse().map(c => c.total)} /></div></div>
      <a className="link" onClick={() => go(companion ? '#/me' : '#/today')} aria-label="close"><Ic n="x" s={18} /></a></div>
    {inPerson && <div className="warn"><Ic n="alert" s={14} /> {inPerson.why}</div>}
  </>;

  if (!said) return <>{top}
    <div className="say-mascot"><Mascot mood={sp.on ? 'listening' : busy ? 'thinking' : 'idle'} size={40} /><div className="bubble"><div style={{ marginBottom: 4 }}><Badge source="code" /> <span className="mut">{last ? `from the check at ${hhmm(last.at)}` : 'first check'}</span></div>
      <b>“{opener(last, lang)}”</b>{lang === 'es' && <div className="en">{opener(last, 'en')}</div>}</div></div>
    <button className={`mic ${sp.on ? 'listen' : ''}`} onClick={() => (sp.on ? sp.stop() : sp.start())} aria-label="speak"><Ic n="mic" s={48} w={2} /></button>
    <div className="mut" style={{ textAlign: 'center', marginBottom: 10 }}>{sp.on ? <b style={{ color: 'var(--hat)' }}><i className="rec" /> Listening (on this device)</b> : 'Tap and let them talk. Or type their words.'}</div>
    <textarea className="f" rows={2} value={text} placeholder={lang === 'es' ? 'Sus palabras…' : 'Their words…'} onChange={e => setText(e.target.value)} />
    <button className="btn" disabled={busy || !text.trim()} onClick={() => hear(text)}>{busy ? <span className="spin" /> : <Ic n="chip" s={18} />} Read their words</button>
    {simOn() && <div style={{ marginTop: 10 }}><div className="mut" style={{ marginBottom: 4 }}>Demo: tap what they say</div>{DEMO_SAYS[lang].map(t => <button key={t} className="say" onClick={() => { setText(t); void hear(t); }}>“{t}”</button>)}</div>}
    <div style={{ textAlign: 'center', marginTop: 6 }}><button className="btn sm ghost" onClick={tapForm}><Ic n="tap" s={14} /> No voice / no Nano? 4-question tap form</button></div>
  </>;

  const quote = <div className="quote">“{said}”</div>;
  if (follow && x) return <>{top}{quote}
    <div className="say-mascot"><Mascot mood="thinking" size={40} /><div className="bubble"><Badge source={w?.source === 'cloud' ? 'cloud' : 'device'} /> <b>{follow.question}</b></div></div>
    <div className="row">{[0, 1, 2, 3].map(n => <button key={n} className="btn ghost grow" onClick={() => { setX({ ...x, [follow.symptom]: n }); setFollow(null); }}>{n}</button>)}</div>
    <div className="mut" style={{ textAlign: 'center', marginTop: 6 }}>0 none · 1 mild · 2 moderate · 3 severe</div>
  </>;
  if (!x || !w) return <>{top}{quote}<div className="card" style={{ textAlign: 'center' }}><span className="spin" style={{ borderColor: '#1d274233', borderTopColor: 'var(--navy)' }} /> Reading on this device…</div></>;

  const dl = deltas(x, last), form = w.source === 'form';
  const testsNeeded = needTests(x, w.hints, [], app.rules) || !!inPerson;
  const finish = () => {
    if (companion) return companionDone();
    void done(w, x, testsNeeded);
  };
  function companionDone() {
    const c = s.companion!;
    void app.finish(person!.id, w!, x!, null, said ?? '', 'companion').then(rec => {
      sheet(<CompanionResult tripId={c.tripId} personId={c.personId} leader={c.leader} rec={rec} />);
      go('#/me');
    });
  }
  return <>{top}{quote}
    <div className="card"><Hd n="chip" c={form ? 't-code' : 't-dev'} title={form ? 'Tap each symptom' : 'What I heard'} sub="0 none → 3 severe · tap to fix" right={<Badge source={form ? 'form' : w.source} />} />
      {form && <div className="mut" style={{ marginBottom: 6 }}>{KEYS.map(k => FORM_QUESTIONS[lang][k]).join(' · ')}</div>}
      <div className="sym">{KEYS.map(k => <div className="chip" key={k} onClick={() => setX({ ...x, [k]: (x[k] + 1) % 4 })} role="button" aria-label={`${LBL[k]} ${x[k]}`}>
        <div className="top"><span className="em"><Ic n={ICON[k]} s={18} /></span>{LBL[k]}<b style={{ marginLeft: 'auto', fontSize: 15 }}>{x[k]}</b></div>
        <div className="row" style={{ gap: 6 }}><div className={`lv l${x[k]} grow`}>{[1, 2, 3].map(n => <i key={n} className={x[k] >= n ? 'on' : ''} />)}</div>
          {last && dl[k] !== 0 && <span className={`delta ${dl[k] > 0 ? 'up' : 'dn'}`}>{dl[k] > 0 ? '↑' : '↓'} was {last.scores[k]}</span>}</div></div>)}</div>
      {(f.gainTodayM != null || f.curAltM != null) && <div className="mut" style={{ marginTop: 6 }}>Context: {f.gainTodayM ? `${f.gainTodayM >= 0 ? '+' : ''}${f.gainTodayM} m since last night, ` : ''}{f.curAltM ? `${f.curAltM.toLocaleString('en')} m now` : ''}.</div>}
    </div>
    {testsNeeded && !companion ? <>
      <div className="card"><Hd n="nav" c="t-check" title="Heel-to-toe walk" sub="a few steps on a line, then turn around" />
        <div className="tri">
          {([['ok', 'g', 'ok', 'Steady'], ['wobbly', 'a', 'wave', 'Wobbly'], ['cannot', 'r', 'x', "Can't"]] as const).map(([v, c, icon, label]) =>
            <button key={v} className={`btn pick ${c} ${tests.gait === v ? 'on' : ''}`} aria-pressed={tests.gait === v} onClick={() => setTests({ ...tests, gait: v })}><Ic n={icon} s={20} w={2.8} />{label}</button>)}
        </div>
        <div className="mut" style={{ marginTop: 6 }}>Compare with how they walked at home. Wobbly or can't = brain-swelling warning sign (UIAA).</div>
        <div style={{ marginTop: 8 }}>
          <a className="link" onClick={() => setBreathOpen(!breathOpen)}>+ breath count{tests.bpm != null ? ` (${tests.bpm}/min)` : ''}</a>
          <div className="row" style={{ marginTop: 6 }}><span className="mut grow">SpO₂ from an oximeter (optional, trend only)</span><input className="f" style={{ width: 74 }} inputMode="numeric" placeholder="%" value={tests.spo2} onChange={e => setTests({ ...tests, spo2: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></div>
          {breathOpen && <Breath limit={app.rules.breath.warnPerMin} onDone={bpm => { setTests({ ...tests, bpm }); setBreathOpen(false); }} />}
          <div style={{ marginTop: 6 }}><div className="mut">Also seen now?</div>{SIGNS.map(sg => <label key={sg} className="row" style={{ gap: 6, fontSize: 13, margin: '3px 0' }}>
            <input type="checkbox" checked={tests.observed.includes(sg)} onChange={e => setTests({ ...tests, observed: e.target.checked ? [...tests.observed, sg] : tests.observed.filter(o => o !== sg) })} />{FLAG_LABEL[sg]}</label>)}</div>
        </div>
      </div>
      <button className="btn" disabled={busy || !tests.gait} onClick={finish}>{busy ? <span className="spin" /> : null} See result <Ic n="chev" s={18} /></button>
      {!tests.gait && <div className="mut" style={{ textAlign: 'center', marginTop: 4 }}>The walk test is needed here: it finds what the words can't.</div>}
    </> : <button className="btn" disabled={busy} onClick={finish}>{busy ? <span className="spin" /> : null} {companion ? 'See my result' : 'See result'} <Ic n="chev" s={18} /></button>}
  </>;
}

function Breath({ onDone, limit }: { onDone: (bpm: number) => void; limit: number }) {
  const [count, setCount] = useState(0), [left, setLeft] = useState<number | null>(null), [firstCount, setFirst] = useState<number | null>(null);
  const timer = useRef<number>(0);
  const start = () => { setCount(0); setLeft(30); const t0 = Date.now(); timer.current = window.setInterval(() => { const l = 30 - Math.floor((Date.now() - t0) / 1000); setLeft(Math.max(0, l)); if (l <= 0) window.clearInterval(timer.current); }, 250); };
  const running = left != null && left > 0;
  return <div className="card flat" style={{ marginTop: 8, textAlign: 'center' }}>
    {!running && left !== 0 && <button className="btn sm" onClick={start}><Ic n="clock" s={14} /> {firstCount == null ? 'Start 30-second count' : 'Second 30-second count'}</button>}
    {running && <><button className="breath" onClick={() => setCount(c => c + 1)}>{count}</button><div className="mut">Tap at each breath, at rest · {left} s</div></>}
    {left === 0 && <div><b>{count}</b> breaths in 30 s = <b>{breathsPerMin(count, firstCount)}</b>/min
      <div>{firstCount == null && <button className="btn sm ghost" onClick={() => { setFirst(count); setLeft(null); }}>Count once more</button>}
        <button className="btn sm" onClick={() => onDone(firstCount == null ? breathsPerMin(count) : breathsPerMin(firstCount, count))}>Use this</button></div></div>}
    <div className="mut" style={{ marginTop: 4 }}>Over {limit}/min at rest is a lung warning sign on its own (threshold in Remote Config).</div>
  </div>;
}

function CompanionResult({ tripId, personId, leader, rec }: { tripId: string; personId: string; leader: string; rec: { scores: Scores; flags: Flag[]; total: number; verdict: string; at: number } }) {
  const payload = encodeResult(tripId, personId, rec.scores, rec.flags, rec.at);
  return <><h2>Show this to {leader}</h2>
    <div className="mut">Your self-check: <b>{rec.total}/12</b>. {rec.verdict !== 'ok' ? <b>Not OK: {leader} will check you in person.</b> : 'OK. Keep telling your guide how you feel.'}</div>
    <div style={{ textAlign: 'center', margin: '10px 0' }}><Qr text={payload} size={200} /></div>
    <div className="mut" style={{ textAlign: 'center' }}><code>{payload}</code></div>
    <button className="btn" onClick={() => sheet(null)}>Done</button></>;
}
