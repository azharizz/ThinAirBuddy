// Simulator side panel (every build). Lives OUTSIDE the app UI (its own fixed rail, mounted next to <App/>),
// so it stays on every page. It only changes inputs; the "What the code did" block shows the real app's reaction.
import { useEffect, useState } from 'react';
import { minutesToFirstLight, oxygenWarnings } from '../domain/oxygen';
import { dueNow, nextAction } from '../features/today';
import { ROUTES } from '../domain/plan';
import type { Scores } from '../domain/engine';
import { simulateDescent } from '../features/demo';
import * as sim from '../features/sim';
import { go, hhmm, Ic, toast, useApp } from './kit';

const OPEN = 'tab:sim:open';

const open_ = (u: string) => window.open(u, '_blank');
/** Example words (synthetic). Tapping one only fills the box; you can change it before saying it. */
const SAYS: Record<'en' | 'es', string[]> = {
  en: ['Feel great, a bit tired from the climb', 'Bad headache and I am really wrecked', "I can't catch my breath even sitting down", "My head is pounding and I can't walk straight"],
  es: ['Solo cansada, un poco de dolor de cabeza', 'Me duele bastante la cabeza, tengo náuseas', '¿Puedo tomar ibuprofeno con mis pastillas de la presión?'],
};
const NOTES = ['Gave her oxygen, two litres, just now', "She vomited again but she's walking with help", 'Gave her the dexamethasone the doctor prescribed'];

export function Sim() {
  const [app, s] = useApp();
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN) ? localStorage.getItem(OPEN) === '1' : matchMedia('(min-width: 1200px)').matches);
  const [walking, setWalking] = useState<null | (() => void)>(null);
  const [who, setWho] = useState(''), [words, setWords] = useState('');
  const [route, setRoute] = useState(Object.keys(ROUTES)[0]), [ago_, setAgo] = useState(0);
  const [tapper, setTapper] = useState(''), [taps, setTaps] = useState<Scores>({ headache: 1, gi: 0, fatigue: 1, dizziness: 0 });
  const [low, setLow] = useState(() => app.tempNow() ?? -8);
  const [, tick] = useState(0);
  const [follow, setFollow] = useState(() => location.hash.startsWith('#/follow'));
  useEffect(() => { const f = () => setFollow(location.hash.startsWith('#/follow')); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { localStorage.setItem(OPEN, open ? '1' : '0'); document.body.classList.toggle('sim-open', open); }, [open]);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 15_000); return () => clearInterval(t); }, []);
  if (!open) return <button className="sim-tab" onClick={() => setOpen(true)} title="Simulator"><Ic n="play" s={14} /> Simulator{sim.simOffset() ? ` · +${Math.round(sim.simOffset() / 360_000) / 10} h` : ''}</button>;

  const now = app.now(), off = sim.simOffset(), f = app.facts(), nx = nextAction(app), due = dueNow(app);
  const next = sim.nextStop(app), list = sim.stops(app), far = !!next && sim.tooFarToWalk(sim.hereStop(app), next);
  const op = app.oxy(), ow = op ? oxygenWarnings(op, s.descent?.etaMin ?? null, minutesToFirstLight(now)) : [];
  const waiting = s.jobs.filter(j => j.state !== 'sent');
  const B = ({ on, children, k, dis }: { on: () => void; children: React.ReactNode; k?: boolean; dis?: boolean }) =>
    <button className={k ? 'on' : ''} disabled={dis} onClick={on}>{children}</button>;


  return <aside className={`sim ${follow ? 'follow' : ''}`} aria-label="Demo simulator">
    <div className="sim-h"><div><b>Simulator</b><span>inputs only</span></div><div className="sim-hb"><button className="sim-fresh" onClick={() => void sim.freshInstall()} title="Delete everything saved in this browser and start like a new install">Start fresh</button><button onClick={() => setOpen(false)} title="Hide"><Ic n="x" s={14} /></button></div></div>
    {follow && <p className="sim-note"><b>This tab is the family's view.</b> Change the trip in the phone tab; here only the clock and the signal matter.</p>}
    <p className="sim-note">Changes only what a real trip would feed the app: time, GPS, signal, cold, gauge reads, the people's answers. It can break the AI (no Nano, slow cloud) but never answers for it: every AI answer and every decision is real.</p>

    <div className="sim-stage ph"><b>A</b><div>Before the trip<span>plan, people, phones, at the start</span></div></div>

    <section className="ph"><h4><Ic n="users" s={13} /> Setup <em>{s.plan ? 'trip set' : 'no trip'} · {s.people.length} people</em></h4>
      <div className="sim-mut">1 · The guide plans the trip</div>
      <div className="sim-row"><select style={{ width: 'auto', flex: 1 }} value={route} onChange={e => setRoute(e.target.value)}>{Object.keys(ROUTES).map(r => <option key={r}>{r}</option>)}</select>
        <select style={{ width: 'auto' }} value={ago_} onChange={e => setAgo(+e.target.value)}><option value={0}>starts today</option><option value={1}>started yesterday</option><option value={2}>started 2 days ago</option></select>
        <B on={() => { sim.setTrip(app, route, ago_); go('#/plan'); }}>Set</B></div>
      <div className="sim-mut">2 · Someone joins (made-up people)</div>
      <div className="sim-row">{sim.TREKKERS.filter(t => !s.people.some(p => p.name === t.name)).map(t => <B key={t.name} on={() => { sim.addTrekker(app, t); go('#/plan/people'); }}>+ {t.name}, {t.age}{t.lang === 'es' ? ' · es' : ''}{t.device === 'companion' ? ' · own phone' : ''}</B>)}</div>
      <div className="sim-mut">3 · The group is at the start</div>
      <div className="sim-row"><B dis={!list.length} on={() => { sim.atTrailhead(app); go('#/today'); }}>{list[0] ? `At ${list[0].name} (${list[0].alt.toLocaleString('en')} m)` : 'Set a trip first'}</B></div>
      {s.people.some(p => p.device === 'companion') && <><div className="sim-mut">4 · Their own phones pair</div>
        <div className="sim-row">{s.people.filter(p => p.device === 'companion').map(p => <B key={p.id} k={p.paired} dis={p.paired} on={() => app.markPaired(p.id)}>{p.paired ? `${p.name} paired` : `${p.name}'s phone pairs`}</B>)}</div></>}
    </section>

    <div className="sim-stage ph"><b>B</b><div>On the trail<span>move the group, move time, the night cold</span></div></div>

    <section className="ph"><h4><Ic n="mountain" s={13} /> GPS <em>{app.placeHere() ?? '—'}{f.curAltM != null ? ` · ${f.curAltM.toLocaleString('en')} m` : ''}</em></h4>
      <div className="sim-row"><B k={!sim.gpsSimulated()} on={() => sim.setGpsSimulated(app, false)}>This device</B><B k={sim.gpsSimulated()} on={() => sim.setGpsSimulated(app, true)}>Simulated</B></div>
      {!list.length ? <div className="sim-mut">Set a trip in A first.</div> : !sim.hereStop(app) && !walking ? <div className="sim-mut">No position yet. Put the group at the start (A, step 3), or switch to Simulated.</div> : <>
        {!s.descent && <div className="sim-row"><B dis={!next && !walking} k={!!walking} on={() => { if (walking) { walking(); setWalking(null); return; } if (far) { sim.travelTo(app, next!); return; } setWalking(() => sim.walkTo(app, next!, () => setWalking(null))); }}>
          {walking ? 'Stop walking' : next ? `${far ? 'Fly / drive' : 'Walk'} to ${next.name} (${next.alt.toLocaleString('en')} m)` : 'Last stop reached'}</B></div>}
        {!s.descent && !walking && next && due.some(d => d.kind === 'morning') && <div className="sim-mut">Morning check is due: guides check everyone before walking higher.</div>}
        {!s.descent && !walking && next && <div className="sim-mut">{far ? 'Too far to walk: a flight or jeep, about 3 h, leaves in the morning.' : `Trail pace with a 30-min tea break, leaves 08:00 · ~${Math.round(sim.trailMinutes(sim.hereStop(app) ?? next, next) / 6) / 10} h`}</div>}
        {s.descent && !s.descent.reach && !walking && <div className="sim-mut">Your track never went lower than here, so there is no way down to replay. Start the trip higher up to try a descent.</div>}
        {s.descent?.reach && <div className="sim-row"><B k={!!walking} on={() => { if (walking) { walking(); setWalking(null); return; } sim.setGpsSimulated(app, true); setWalking(() => simulateDescent(app, () => setWalking(null), () => sim.advance(app, 6 * 60_000, false))); }}>{walking ? 'Stop walking down' : 'Walk down (the way you came up)'}</B></div>}
        <div className="sim-row"><select value="" onChange={e => { const st = list.find(x => x.name === e.target.value); if (st) sim.teleport(app, st); }}>
          <option value="">Jump by vehicle to…</option>{list.map(x => <option key={x.name} value={x.name}>{x.name} · {x.alt.toLocaleString('en')} m</option>)}</select></div></>}</section>

    <section><h4><Ic n="clock" s={13} /> Clock <em>{hhmm(now)}{off ? ` · +${Math.round(off / 3_600_000 * 10) / 10} h` : ' · real'}</em></h4>
      <div className="sim-row"><B on={() => sim.advance(app, 30 * 60_000)}>+30 min</B><B on={() => sim.advance(app, 2 * 3_600_000)}>+2 h</B>
        <B on={() => sim.jumpTo(app, 21)}>21:00</B><B on={() => sim.untilNextAlarm(app)}>Until next alarm</B></div>
      <div className="sim-row"><B on={() => { sim.realTime(app); toast('Back to real time: the simulated future was removed.'); }} dis={!off}>Back to real time</B></div></section>

    <section className="ph"><h4><Ic n="thermo" s={13} /> Night low <em>tonight {app.tempNow() ?? '—'} °C</em></h4>
      <div className="sim-row"><input type="range" min={-25} max={10} value={low} onChange={e => setLow(+e.target.value)} onPointerUp={() => sim.setNightLow(app, low)} onKeyUp={() => sim.setNightLow(app, low)} /><b>{low} °C</b></div></section>

    <div className="sim-stage ph"><b>C</b><div>Someone feels unwell<span>their words or taps start a check; oxygen if needed</span></div></div>

    <section className="ph"><h4><Ic n="mic" s={13} /> A person says</h4>
      {!s.people.length ? <div className="sim-mut">Add people in A first (or on the Plan page).</div> : <>
        <div className="sim-row"><select value={who} onChange={e => setWho(e.target.value)}>{s.people.map(p => <option key={p.id} value={p.id}>{p.name} · {p.lang}</option>)}{s.descent && <option value="note">Guide's note (going down)</option>}</select></div>
        <div className="sim-row">{(who === 'note' ? NOTES : SAYS[s.people.find(p => p.id === (who || s.people[0].id))?.lang ?? 'en']).map(t => <B key={t} on={() => setWords(t)}>{t.length > 28 ? t.slice(0, 26) + '…' : t}</B>)}</div>
        <textarea className="sim-say" rows={3} value={words} onChange={e => setWords(e.target.value)} placeholder="Any language, as they would say it: 'my head hurts a lot and I feel sick'" />
        <div className="sim-row"><B dis={!words.trim()} on={() => { if (who === 'note') void app.incidentNote(words.trim()).then(() => toast('Note added to the going-down log.')); else go(sim.say(who || s.people[0].id, words.trim())); setWords(''); }}>{who === 'note' ? 'Say it (adds a note)' : 'Say it (opens their check)'}</B></div></>}</section>

    {s.people.some(p => p.device === 'companion' && p.paired) && <section className="ph"><h4><Ic n="phone" s={13} /> Own phone check</h4>
      <div className="sim-row"><select value={tapper} onChange={e => setTapper(e.target.value)}><option value="">Who taps on their own phone…</option>{s.people.filter(p => p.device === 'companion' && p.paired).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      {(['headache', 'gi', 'fatigue', 'dizziness'] as const).map(k => <div className="sim-row" key={k}><span style={{ width: 70 }}>{k === 'gi' ? 'stomach' : k}</span>{[0, 1, 2, 3].map(v => <B key={v} k={taps[k] === v} on={() => setTaps({ ...taps, [k]: v })}>{v}</B>)}</div>)}
      <div className="sim-row"><B dis={!tapper} on={() => void app.receiveCompanionResult({ personId: tapper, scores: taps, flags: [], at: app.now() }).then(r => toast(r.ok ? 'Their result arrived on the group phone.' : `Not taken: ${r.why}`))}>Send to the group phone</B></div></section>}

    <section className="ph"><h4><Ic n="oxy" s={13} /> Oxygen <em>{op ? `${Math.round(op.totalMin / 60 * 10) / 10} h left` : 'off'}</em></h4>
      <div className="sim-row"><B on={() => sim.startOxygen(app)} dis={s.oxygen.inUse != null}>Start 2 L/min</B>
        <B dis={s.oxygen.inUse == null} on={() => sim.gaugeAfter30(app)}>Gauge +30 min</B><B dis={s.oxygen.inUse == null} on={() => sim.gaugeAfter30(app, 1.6)}>Leak +30 min</B></div></section>

    <div className="sim-stage ph"><b>D</b><div>Lose signal or AI<span>show what still works offline</span></div></div>

    <section><h4><Ic n="signal" s={13} /> Signal &amp; cloud</h4>
      <div className="sim-row"><B k={!s.forceOffline} on={() => app.setForceOffline(false)}>Signal</B><B k={s.forceOffline} on={() => app.setForceOffline(true)}>No signal</B></div>
      <div className="sim-row">{(['ok', 'slow', 'fail'] as const).map(m => <B key={m} k={sim.cloudMode() === m} on={() => sim.setCloud(app, m)}>Cloud {m === 'ok' ? 'OK' : m}</B>)}</div></section>

    <section className="ph"><h4><Ic n="chip" s={13} /> Gemini Nano <em>{s.deviceStatus}</em></h4>
      <div className="sim-row">{(['real', 'downloading', 'unavailable'] as const).map(m => <B key={m} k={sim.nanoMode() === m} on={() => void sim.setNano(app, m)}>{m === 'real' ? 'Real device' : m === 'downloading' ? 'Downloading' : 'None'}</B>)}</div></section>

    <div className="sim-stage ph"><b>E</b><div>Back home<span>what the family sees</span></div></div>

    <section className="ph"><h4><Ic n="users" s={13} /> Family</h4>
      <div className="sim-row"><B on={() => open_(`${location.pathname}#/follow/${s.tripId}`)}>Open the family view (new tab)</B></div>
      <div className="sim-mut">What someone at home sees. Try No signal (D) and the clock (B) to see "overdue".</div></section>

    <section className="sim-out ph"><h4><Ic n="code" s={13} /> What the code did <em>live</em></h4>
      <dl>
        <dt>Next button</dt><dd>{nx?.label ?? '—'}</dd>
        <dt>Due now</dt><dd>{due.length ? due.map(d => `${d.kind}${d.person ? ` · ${d.person.name}` : ''}`).join(', ') : 'nothing'}</dd>
        <dt>Track</dt><dd>{f.lastNight ? `slept ${f.lastNight.sleepAltM.toLocaleString('en')} m` : 'no night yet'}{f.gainTodayM != null ? ` · ${f.gainTodayM >= 0 ? '+' : ''}${f.gainTodayM} m today` : ''}{f.arrivedAt ? ` · arrived ${hhmm(f.arrivedAt)}` : ' · not arrived'}</dd>
        <dt>Rules (last check)</dt><dd>{(() => { const c = [...s.checks].sort((a, b) => b.at - a.at)[0]; return c ? `${s.people.find(p => p.id === c.personId)?.name ?? '?'}: ${c.verdict} · ${c.ruleIds.join(', ')}` : '—'; })()}</dd>
        <dt>Oxygen</dt><dd>{op ? `${op.flowLpm.toFixed(1)} L/min${op.measured ? ' measured' : ' set'}${ow.length ? ` · ${ow.join(', ')}` : ''}` : '—'}</dd>
        <dt>Outbox</dt><dd>{waiting.length ? waiting.map(j => j.type).join(', ') : 'empty'}{s.lastSync ? ` · last sync ${hhmm(s.lastSync)}` : ''}</dd>
        <dt>AI calls</dt><dd>{s.logs.slice(-3).reverse().map((l, i) => <div key={i}>{l.task} → {l.source ?? l.status} ({l.why})</div>)}{!s.logs.length && '—'}</dd>
      </dl></section>
  </aside>;
}
