// ① PLAN (optional, never blocks Today; PRODUCT.md §6.9 F1/F3): pick a route (1 tap), type days by hand (no AI),
// or "Fill from text" (cloud with signal, Nano offline). The chart flags days that break the ascent rules.
import { useEffect, useRef, useState } from 'react';
import { KINDS, planWarnings, type Kind } from '../domain/plan';
import type { Lang } from '../domain/templates';
import { encodePlan } from '../features/pairing';
import { PlanChart } from './charts';
import { Av, Badge, go, Hd, Ic, Qr, toast, useApp, useSpeech } from './kit';

export function Plan({ wide, focus }: { wide?: boolean; focus?: string }) {
  const [app, s] = useApp();
  const p = s.plan, kind: Kind = p?.kind ?? 'A';
  const w = p ? planWarnings(p.days, p.start.altM, app.rules) : [];
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const peopleRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focus === 'people') peopleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [focus]);
  const sp = useSpeech('en', t => setText(t));
  const online = app.isOnline();
  async function fill() {
    setBusy(true);
    const r = await app.fillPlan(text);
    setBusy(false);
    if (!r.ok) toast(r.why === 'queued' || r.why === 'no_device' ? 'No signal and no on-device AI here: pick a route or type the days.' : 'Could not read that. Type the days instead.');
    else toast(`${r.source === 'cloud' ? 'Cloud AI' : 'On-device AI'} filled the days. ${r.unknown ? `${r.unknown} place(s) without a known altitude: type it in.` : 'Altitudes from the offline list.'}${r.source === 'device' ? ' With signal, the cloud re-checks the plan by itself.' : ''}`);
  }
  const src = (d: { src: string }) => d.src === 'ai_device' ? <Badge source="device" short={!wide} /> : d.src === 'ai_cloud' ? <Badge source="cloud" short={!wide} /> : <Badge source={d.src === 'route' ? 'route' : 'manual'} />;
  const editor = <>
    <div className="seg">{(Object.keys(KINDS) as Kind[]).map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => app.pickRoute(KINDS[k].routes[0])}><span className="e"><Ic n={KINDS[k].icon} s={20} /></span>{KINDS[k].label}</button>)}</div>
    <div className="mut" style={{ fontSize: 12, margin: '2px 2px 6px' }}>{KINDS[kind].hint}{p && ` Start: ${p.start.place}, ${p.start.altM.toLocaleString('en')} m.`}</div>
    <div className="chips">{KINDS[kind].routes.map(n => <button key={n} className={p?.route === n ? 'on' : ''} onClick={() => app.pickRoute(n)}>{n}</button>)}</div>
    {p && <div className="card" style={{ padding: '10px 10px 8px' }}><PlanChart start={p.start.altM} days={p.days} w={w} wide={wide} />
      <div className="grid-2" style={{ marginTop: 6 }}>
        <div><label className="fl">First night (start date)</label><input className="f" type="date" value={p.startDate ?? ''} onChange={e => app.setStartDate(e.target.value || null)} /></div>
        <div><label className="fl">Start altitude (m)</label><input className="f" type="number" value={p.start.altM} onChange={e => app.setStart({ ...p.start, altM: parseInt(e.target.value) || 0 })} /></div>
      </div>
      <div className="mut" style={{ fontSize: 11, marginTop: 4 }}>The start date tells followers where you should be each night ("overdue" after {app.rules.followers.overdueHours} h of silence).</div>
    </div>}
    <div className="card" style={{ padding: '6px 8px 8px' }}><table className="pe"><tbody>{(p?.days ?? []).map((d, i) => <FragmentRow key={i}>
      <tr><td className="mut">D{i + 1}</td>
        <td><input value={d.place} onChange={e => app.editDay(i, { place: e.target.value })} aria-label={`Day ${i + 1} place`} /></td>
        <td><input className={`alt ${d.altM ? '' : 'need'}`} value={d.altM ?? ''} placeholder="m?" inputMode="numeric" onChange={e => app.editDay(i, { altM: parseInt(e.target.value) || null })} aria-label={`Day ${i + 1} sleeping altitude`} /></td>
        <td>{src(d)}</td>
        <td><button className="x" title="add a rest day after this day" onClick={() => app.addRest(i)}><Ic n="plus" s={11} w={3} />rest</button><button className="x" title="remove this day" onClick={() => app.delDay(i)}><Ic n="x" s={12} w={2.6} /></button></td></tr>
      {w[i] && <tr><td /><td colSpan={4} className={`wtxt ${w[i]!.lvl === 'r' ? 'r' : w[i]!.lvl === 'i' ? 'mut' : 'a'}`}><Ic n={w[i]!.lvl === 'r' ? 'stop' : w[i]!.lvl === 'i' ? 'cable' : 'alert'} s={12} w={2.4} /> {w[i]!.msg}</td></tr>}
    </FragmentRow>)}</tbody></table>
      {!p?.days.length && <div className="mut" style={{ padding: 6 }}>No days yet. Pick a route above, add days by hand, or fill them from text.</div>}
      <button className="btn sm ghost" onClick={() => app.addDay()}><Ic n="plus" s={14} w={2.6} /> add day</button>
      {p && <button className="btn sm ghost" onClick={() => app.setPlan(null)}><Ic n="trash" s={14} /> clear plan</button>}</div>
    <div className="card"><Hd n="rows" c={online ? 't-cloud' : 't-dev'} title="Fill from text" sub="optional · paste, type or say the trip" right={online ? <Badge source="cloud" /> : <Badge source="device" />} />
      <textarea className="f" value={text} onChange={e => setText(e.target.value)} rows={3} placeholder="e.g. Dingboche tomorrow, rest there, then Lobuche, then Gorak Shep" />
      <button className="btn sm" disabled={busy || !text.trim()} onClick={fill}>{busy ? <span className="spin" /> : <Ic n="rows" s={14} />} Fill the days</button>
      <button className="btn sm ghost" onClick={() => (sp.on ? sp.stop() : sp.start())}><Ic n="mic" s={14} /> {sp.on ? 'Listening…' : 'Say it'}</button>
      <div className="mut" style={{ marginTop: 4 }}>{online ? 'With signal: cloud Gemini (sees only the route).' : 'No signal: Gemini Nano on this device.'} AI only fills the table; you can edit everything; the rules are code.</div></div>
  </>;
  const people = <div ref={peopleRef}><People /></div>;
  if (wide) return <div className="grid2">
    <div><div className="row" style={{ marginBottom: 8 }}><span className="tile t-plan"><Ic n="map" /></span><div><h2 style={{ margin: 0 }}>Plan your trip</h2><div className="mut">The chart flags days that break the ascent rule.</div></div></div>{editor}<Ready /></div>
    <div>
      <div className="card"><Hd n="qr" c="t-pair" title="Send to the phone" sub="scan with the app · no account" />
        {p ? <div className="row" style={{ alignItems: 'flex-start' }}><Qr text={encodePlan(p)} size={140} /><div className="mut">On the phone: <b>Pair → Scan</b>. The plan goes over; people's health details are typed on the phone only.</div></div> : <div className="mut">Make a plan first.</div>}</div>
      {people}<Gear />
    </div></div>;
  return <>
    <div className="mut" style={{ margin: '0 2px 8px' }}>Pick a trip, type the days by hand, or let AI fill them. Never blocks Today.</div>
    {editor}{people}<Gear /><Ready />
    <Erase />
  </>;
}
const FragmentRow = ({ children }: { children: React.ReactNode }) => <>{children}</>;

function People() {
  const [app, s] = useApp();
  const [name, setName] = useState(''), [age, setAge] = useState(''), [lang, setLang] = useState<Lang>('en'), [meds, setMeds] = useState(''), [device, setDevice] = useState<'none' | 'companion' | 'this'>('none');
  function add() {
    if (!name.trim()) return;
    app.addPerson({ name: name.trim(), age: parseInt(age) || null, lang, meds: meds.trim(), notes: '', device });
    setName(''); setAge(''); setMeds(''); setDevice('none');
  }
  return <div className="card"><Hd n="users" c="t-check" title={`Who's going · ${s.people.length}`} sub="stays on this phone (names, medicines)" />
    {s.people.map(p => <div className="row" key={p.id} style={{ margin: '6px 0' }}><Av p={p} s={30} v={app.latest(p.id)?.verdict} />
      <div className="grow mut"><b style={{ color: 'var(--ink)' }}>{p.name}</b>{p.age ? `, ${p.age}` : ''} · {p.lang === 'es' ? 'Spanish' : 'English'}{p.meds ? ` · ${p.meds}` : ''} · {p.device === 'this' ? 'this phone' : p.device === 'companion' ? 'own phone' : 'no phone'}</div>
      <button className="x btn sm ghost" style={{ margin: 0 }} title="remove" onClick={() => app.removePerson(p.id)}><Ic n="x" s={12} /></button></div>)}
    <div className="grid-2" style={{ marginTop: 6 }}>
      <div><label className="fl">Name</label><input className="f" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Sofia" /></div>
      <div><label className="fl">Age</label><input className="f" value={age} onChange={e => setAge(e.target.value)} inputMode="numeric" /></div>
      <div><label className="fl">Language</label><select className="f" value={lang} onChange={e => setLang(e.target.value as Lang)}><option value="en">English</option><option value="es">Spanish</option></select></div>
      <div><label className="fl">Phone</label><select className="f" value={device} onChange={e => setDevice(e.target.value as 'none')}><option value="none">No phone</option><option value="companion">Own phone (pairs)</option><option value="this">This phone (me)</option></select></div>
    </div>
    <label className="fl">Medicines (optional, never leaves this phone)</label><input className="f" value={meds} onChange={e => setMeds(e.target.value)} />
    <button className="btn sm" disabled={!name.trim()} onClick={add}><Ic n="plus" s={14} /> Add person</button>
  </div>;
}

function Gear() {
  const [app, s] = useApp();
  const c = s.oxygen.cylinders;
  return <div className="card"><Hd n="oxy" c="t-oxy" title="Oxygen cylinders" sub="for the oxygen planner (optional)" />
    {c.map((x, i) => <div className="row" key={i} style={{ margin: '4px 0' }}><b style={{ width: 54 }}>Cyl {i + 1}</b>
      <input className="f" style={{ width: 70 }} type="number" value={x.litres} onChange={e => app.setCylinders(c.map((y, k) => k === i ? { ...y, litres: +e.target.value || 0 } : y))} /> L
      <input className="f" style={{ width: 80 }} type="number" value={x.startBar} onChange={e => app.setCylinders(c.map((y, k) => k === i ? { ...y, startBar: +e.target.value || 0 } : y))} /> bar
      <button className="x btn sm ghost" style={{ margin: 0 }} onClick={() => app.setCylinders(c.filter((_, k) => k !== i))}><Ic n="x" s={12} /></button></div>)}
    <button className="btn sm ghost" onClick={() => app.setCylinders([...c, { litres: 4, startBar: 300 }])}><Ic n="plus" s={14} /> add cylinder</button>
    <div className="mut" style={{ marginTop: 4 }}>The app only does the arithmetic. The flow is set by the guide or a doctor.</div></div>;
}

function Ready() {
  const [app, s] = useApp();
  const [busy, setBusy] = useState(false);
  const st = s.deviceStatus;
  const ok = st === 'available';
  async function prepare() {
    setBusy(true);
    const r = await app.adapters.prepareDevice?.();
    await app.checkDevice(); setBusy(false);
    toast(r === 'available' ? 'Gemini Nano is ready on this device.' : r === 'downloading' || r === 'downloadable' ? 'Gemini Nano is downloading. Keep Wi-Fi on; the tap form works meanwhile.' : 'Gemini Nano is not available on this device. The tap form gives the same score.');
  }
  return <div className="card"><Hd n="phone" c={ok ? 't-dev' : 't-mute'} title="Ready for offline" sub="download on Wi-Fi, before you go" />
    <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
      <span className={`chipx ${s.plan ? 'g' : ''}`}><Ic n="mountain" s={12} /> Places {s.plan ? 'saved' : '(pick a route)'}</span>
      <span className={`chipx ${ok ? 'g' : st === 'downloading' ? 'a' : 'r'}`}><Ic n="chip" s={12} /> Gemini Nano: {ok ? 'ready' : st === 'downloading' ? 'downloading' : st === 'downloadable' ? 'not downloaded' : st === 'no_api' ? 'not on this browser' : 'not available'}</span>
      <span className="chipx g"><Ic n="tap" s={12} /> Tap form: always</span>
    </div>
    {!ok && st !== 'no_api' && st !== 'unavailable' && app.adapters.prepareDevice && <button className="btn sm" disabled={busy} onClick={prepare}>{busy ? <span className="spin" /> : <Ic n="chip" s={14} />} Download Gemini Nano</button>}
    {(st === 'no_api' || st === 'unavailable') && <div className="mut" style={{ marginTop: 4 }}>No on-device model here (Chrome desktop with Gemini Nano, or a Pixel 10/11 / Galaxy S26+). Checks use the 4-question tap form: same score, no AI, never a silent cloud call.</div>}
  </div>;
}

function Erase() {
  const [app] = useApp();
  return <button className="btn sm ghost" onClick={() => { app.reset(); toast('Everything on this device was erased.'); go('#/today'); }}><Ic n="reset" s={14} /> Erase this device</button>;
}
