// Shell: phone layout (Today · Plan · Check · Pair · Down) for the trail, web layout for "Plan at home" (wide screens)
// and the read-only Follow page. Hash routes so everything works offline from the service worker.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { decode } from '../features/pairing';
import { Check } from './Check';
import { Down } from './Down';
import { Eval } from './Eval';
import { Follow } from './Follow';
import { Av, Badge, go, hhmm, Ic, isDemo, Overlays, scoreText, sheet, toast, useApp } from './kit';
import { Mascot, MOODS, moodOf } from './Mascot';
import { Pair } from './Pair';
import { Plan } from './Plan';
import { Result } from './Result';
import { Today } from './Today';

const subHash = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };
const useWide = () => { const [w, setW] = useState(() => matchMedia('(min-width: 900px)').matches); useEffect(() => { const m = matchMedia('(min-width: 900px)'); const f = () => setW(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []); return w; };

export function App() {
  const hash = useSyncExternalStore(subHash, () => location.hash);
  const [app, s] = useApp();
  const wide = useWide();
  const [, page = '', arg = ''] = hash.split('/');
  const route = page || (s.companion ? 'me' : 'today');
  useEffect(() => { window.scrollTo(0, 0); }, [route, arg]);
  if (route === 'follow') return <Web tab="follow"><Follow tripId={arg} /></Web>;
  if (route === 'plan' && wide && !s.companion) return <Web tab="plan"><Plan wide focus={arg} /></Web>;
  if (route === 'eval') return <Web tab="eval"><Eval /></Web>;
  if (route === 'mascots') return <Web tab="eval"><Gallery /></Web>;
  const titles: Record<string, [string, string]> = {
    today: ['Today', `${app.placeHere() ?? 'Your trip'}${app.altNow() != null ? ` · ${app.altNow()!.toLocaleString('en')} m` : ''}`], plan: ['Plan', 'optional · works offline'], pair: ['Pair', 'family, agency, own phones'],
    check: ['Check', 'Lake Louise score'], result: ['Result', ''], down: ['Going down', s.descent ? `with ${s.people.find(p => p.id === s.descent!.personId)?.name ?? ''}` : ''],
    me: ['My phone', s.companion ? `${s.companion.leader}'s group` : ''], join: ['Join a group', 'offline, by QR'], answer: ['Medicine question', 'cloud AI'],
  };
  const [t1, t2] = titles[route] ?? titles.today;
  const watch = s.people.filter(p => { const c = app.latest(p.id); return c && c.verdict !== 'ok'; }).length;
  const view = route === 'check' ? <Check personId={arg} key={arg} /> : route === 'result' ? <Result checkId={arg} /> : route === 'plan' ? <Plan focus={arg} />
    : route === 'pair' ? <Pair /> : route === 'down' ? <Down /> : route === 'me' ? <Me /> : route === 'join' ? <Join payload={hash.slice('#/join/'.length)} />
    : route === 'answer' ? <AnswerView id={arg} /> : <Today focus={arg} />;
  return <div className="shell">
    <Status />
    <div className="appbar"><Mascot mood={moodOf(app)} size={34} radius={11} /><div className="grow"><div className="t">{t1}</div><div className="s">{t2}</div></div>
      {route === 'today' && watch > 0 && <span className="chipx a"><Ic n="alert" s={12} /> {watch} not OK</span>}
      <button className="ib" title="Where AI ran" onClick={() => sheet(<Behind />)}><Ic n="code" s={16} /></button></div>
    <div className="screen">{view}</div>
    {!s.companion && route !== 'join' && <Nav route={route} />}
    <Overlays />
  </div>;
}

function Status() {
  const [app, s] = useApp();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30_000); return () => clearInterval(t); }, []);
  const waiting = s.jobs.filter(j => j.state !== 'sent').length, on = app.isOnline();
  return <div className="status"><span>{hhmm(app.now())}{isDemo() && <> <span className="demo-tag">demo</span></>}</span>
    <span>{waiting > 0 && <span className="outb"><Ic n="send" s={11} w={2.6} /> {waiting} {on ? 'sending' : 'to send'}</span>}</span>
    <span className={`pill ${on ? 'on' : 'off'}`} title={s.forceOffline ? 'Test mode: no signal. Tap to use the real connection.' : 'Tap to test with no signal'}
      onClick={() => { app.setForceOffline(!s.forceOffline); toast(s.forceOffline ? 'Using the real connection again.' : 'Test: no signal. Everything keeps working; the outbox waits.'); }}>
      <Ic n="signal" s={12} w={2.6} /> {s.forceOffline ? 'No signal (test)' : on ? 'Signal' : s.online === null ? '…' : 'No signal'}</span></div>;
}

function Nav({ route }: { route: string }) {
  const [, s] = useApp();
  const B = ({ k, i, l }: { k: string; i: string; l: string }) => <button className={`${route === k ? 'on' : ''} ${k === 'down' ? `down${s.descent ? ' live' : ''}` : ''}`} disabled={k === 'down' && !s.descent} onClick={() => go(`#/${k}`)}><Ic n={i} s={22} />{l}</button>;
  return <nav className="bnav"><B k="today" i="home" l="Today" /><B k="plan" i="map" l="Plan" />
    <button className="fab" onClick={() => sheet(<Picker />)}><span className="c"><Ic n="check" s={26} w={2.6} /></span>Check</button>
    <B k="pair" i="link" l="Pair" /><B k="down" i="down" l="Down" /></nav>;
}

/** Who are you checking? Anyone can check anyone: the sick person can't judge themselves. */
function Picker() {
  const [app, s] = useApp();
  return <><div className="row" style={{ marginBottom: 6 }}><Mascot size={40} radius={12} /><div><h2 style={{ margin: 0 }}>Who are you checking?</h2><div className="mut">Anyone can check anyone: the sick person can't judge themselves.</div></div></div>
    {s.people.map(p => { const c = app.latest(p.id); return <div className="person" key={p.id} onClick={() => { sheet(null); go(`#/check/${p.id}`); }}><Av p={p} v={c?.verdict} s={40} /><span className="grow"><b>{p.name}</b> <span className="mut">{p.age ?? ''}</span><div className="mut">{c ? `Last: ${hhmm(c.at)} · ${scoreText(c)}` : 'no check yet'}</div></span><Ic n="chev" /></div>; })}
    {!s.people.length && <div className="mut" style={{ margin: '8px 0' }}>Nobody added yet.</div>}
    <button className="btn ghost" onClick={() => { sheet(null); go('#/plan/people'); }}><Ic n="plus" s={16} /> Add a person</button>
    <button className="btn ghost" onClick={() => sheet(null)}>Cancel</button></>;
}

/** "Behind the scenes": every AI call, where it ran and why (green device, blue cloud). Code decisions are never AI. */
function Behind() {
  const [app, s] = useApp();
  const c = app.counts();
  const why: Record<string, string> = { private: 'health text: this device only', cloud_first: 'no health data: cloud with signal', offline_device: 'no signal: on this device', needs_cloud: 'needs the cloud (grounding / big model)', device_slow: 'device slow: fixed text', cloud_slow: 'cloud slow: on this device', too_big: 'too big for the device', no_signal: 'queued: no signal', no_device: 'no on-device model: tap form / template', cloud_fallback: 'cloud failed: device answered' };
  return <><h2 style={{ marginTop: 0 }}>Where AI ran</h2>
    <div className="count" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}><div><span className="tile sm t-dev"><Ic n="phone" s={15} /></span><span><b>{c.device}</b>on-device AI</span></div>
      <div><span className="tile sm t-cloud"><Ic n="cloud" s={15} /></span><span><b>{c.cloud}</b>cloud AI</span></div>
      <div><span className="tile sm t-code"><Ic n="code" s={15} /></span><span><b>{s.checks.length}</b>verdicts by code</span></div></div>
    <div className="mut" style={{ margin: '4px 0 8px' }}>Gemini Nano on this device: <b>{s.deviceStatus}</b>. The score, red flags, tests, plan rules, oxygen and "go down" are always fixed code.</div>
    <div style={{ maxHeight: 280, overflow: 'auto' }}>{[...s.logs].reverse().map((l, i) => <div className="logrow" key={i}><span style={{ width: 40 }}>{hhmm(l.at)}</span><b style={{ width: 70 }}>{l.task}</b><span>{l.source ? <Badge source={l.source} short /> : <span className="badge code">{l.status}</span>} {why[l.why] ?? l.why} · {l.ms} ms</span></div>)}
      {!s.logs.length && <div className="mut">No AI calls yet in this session.</div>}</div>
    <button className="btn" onClick={() => sheet(null)}>Close</button></>;
}

function Web({ tab, children }: { tab: 'plan' | 'follow' | 'eval'; children: React.ReactNode }) {
  return <div className="web">
    <div className="wnav"><Mascot size={30} radius={9} /><span className="bn">Thin Air Buddy</span>
      <div className="wtabs">{tab === 'follow' ? <button className="on"><Ic n="eye" s={14} /> Follow the trip</button> : <><button className={tab === 'plan' ? 'on' : ''} onClick={() => go('#/plan')}><Ic n="map" s={14} /> Plan at home</button><button onClick={() => go('#/today')}><Ic n="phone" s={14} /> Phone view</button></>}</div>
      <div className="r">{isDemo() && <span className="demo-tag">demo</span>}<span className="mut">Altitude sickness checks, even with no signal.</span>
        {tab !== 'follow' && <button className="btn sm ghost" onClick={() => sheet(<Behind />)}><Ic n="code" s={14} /> Where AI ran</button>}</div></div>
    <div className="wscreen">{children}</div><Overlays /></div>;
}

/** A trekker's own phone (companion): sees only themselves and the plan; results go to the group phone by QR. */
function Me() {
  const [app, s] = useApp();
  const c = s.companion;
  if (!c) { go('#/today'); return null; }
  const me = s.people[0], last = me ? app.latest(me.id) : null;
  return <>
    <div className="mini"><div className="row"><Mascot size={30} radius={9} /><div><b>{c.leader}'s group</b><div className="mut">leader: {c.leader} · joined by QR · plan: {c.plan}</div></div></div>
      {me && <div className="mem" style={{ marginTop: 8, background: '#fff' }}><Av p={me} v={last?.verdict} s={36} /><div className="grow"><b>Me ({me.name})</b><div className="mut">{last ? `self-check ${hhmm(last.at)}: ${last.total}/12` : 'no self-check yet'}</div></div>{last && <span className={`dv2 ${last.verdict === 'ok' ? 'ok' : 'no'}`}>{last.verdict === 'ok' ? 'ok' : 'not ok'}</span>}</div>}
      <button className="btn" onClick={() => go(`#/check/${me.id}`)}><Ic n="check" s={18} /> Check myself</button>
      <div className="mut" style={{ marginTop: 8 }}>You see <b>only yourself</b> and the group plan. Others' checks stay on {c.leader}'s phone. A result that is not OK always means {c.leader} checks you in person.</div></div>
    <button className="btn ghost" onClick={() => { app.leaveCompanion(); go('#/today'); }}>Leave the group</button>
  </>;
}

function Join({ payload }: { payload: string }) {
  const [app, s] = useApp();
  const d = decode(`#/join/${payload}`);
  if (d.kind !== 'join') return <div className="warn">This join code is not valid.</div>;
  const c = d.companion;
  return <div className="card"><Hd2 /><h2>Join {c.leader}'s group as {c.name}?</h2>
    <div className="mut">This phone becomes your own check-in phone: you can check yourself, and show the result to {c.leader} by QR. No account, no internet needed.</div>
    {s.people.length > 0 && !s.companion && <div className="warn" style={{ marginTop: 8 }}>This phone already holds a group ({s.people.length} people). Joining replaces it on this phone.</div>}
    <button className="btn" onClick={() => { app.becomeCompanion(c); go('#/me'); }}><Ic n="ok" s={18} /> Join</button>
    <button className="btn ghost" onClick={() => go('#/today')}>Cancel</button></div>;
}
const Hd2 = () => <Mascot size={54} radius={16} />;

function AnswerView({ id }: { id: string }) {
  const [app, s] = useApp();
  const a = s.answers.find(x => x.id === id);
  useEffect(() => { if (a && !a.read) app.markAnswerRead(a.id); }, [a?.id]);
  if (!a) return <div className="mut">Answer not found.</div>;
  return <><div className="quote" style={{ marginLeft: 0 }}>“{a.question}”</div>
    <div className="card flat" style={{ fontSize: 14 }}><Badge source="cloud" /> <b>{a.caution}</b><div style={{ marginTop: 6 }}>{a.answer}</div>
      {a.sources.length === 0 && <div className="mut" style={{ marginTop: 6 }}>No sources: Google Search isn't included in this app's free plan. Check it with a doctor or pharmacist.</div>}
      {a.sources.length > 0 && <div className="mut" style={{ marginTop: 6 }}>Sources: {a.sources.map((x, i) => <span key={i}>{i ? ' · ' : ''}{x.uri ? <a className="link" href={x.uri} target="_blank" rel="noreferrer">{x.title ?? x.uri}</a> : x.title}</span>)}</div>}
      <div className="mut" style={{ marginTop: 6 }}>A headache at altitude can also be altitude sickness: do a check.</div></div>
    <button className="btn" onClick={() => go('#/today')}>OK</button></>;
}

/** #/mascots: every mood, large, looping (review the motion design; the app picks the mood from its state). */
const WHEN: Record<string, string> = { idle: 'Today, all fine', happy: 'Result: OK to continue', worried: 'Result: don\'t go higher', alarm: 'Go down now / going down',
  cold: 'Freezing night ahead (≤ −5 °C)', sleepy: 'Night (22:00–05:00)', thinking: 'AI reading their words', listening: 'Mic on, listening' };
function Gallery() {
  return <><h2 style={{ margin: '4px 0 12px' }}>Thin Air Buddy moods</h2><div className="gf-gallery">{MOODS.map(m =>
    <figure key={m}><Mascot mood={m} size={140} /><figcaption>{m}</figcaption><small>{WHEN[m]}</small></figure>)}</div></>;
}
