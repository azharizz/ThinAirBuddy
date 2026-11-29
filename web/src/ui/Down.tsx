// ⑤ GOING DOWN (F6, F12, F13): live "-210 of -500 m", ETA from your own track, 30-min re-checks, oxygen time left vs
// the way down and first light, incident log (Nano, on device), handover card, evacuation message + outbox ladder.
import { useEffect, useState } from 'react';
import { minutesToFirstLight, oxygenWarnings, to15 } from '../domain/oxygen';
import { simulateDescent } from '../features/demo';
import { AltProfile, TrackMap } from './charts';
import { Badge, go, Hd, hhmm, hm, Ic, simOn, km, Qr, sheet, toast, useApp, useSpeech } from './kit';
import { placeOf } from './Today';

export function Down() {
  const [app, s] = useApp();
  const d = s.descent;
  const [walking, setWalking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [gauge, setGauge] = useState(''), [temp, setTemp] = useState('');
  const sp = useSpeech('en', t => setNote(t));
  const [stop, setStop] = useState<(() => void) | null>(null);
  useEffect(() => () => stop?.(), [stop]);
  if (!d) return <div className="card"><Hd n="down" c="t-mute" title="Not going down" sub="this lights up only after a red result" /><button className="btn ghost" onClick={() => go('#/today')}>Back to Today</button></div>;
  const p = s.people.find(x => x.id === d.personId), n = p?.name.split(' ')[0] ?? 'them';
  const pr = app.descentProgress()!, f = app.facts(), ox = app.oxy(), o = s.oxygen;
  const fl = minutesToFirstLight(app.now());
  const eta = d.etaMin != null ? Math.max(0, Math.round(d.etaMin * (1 - pr.pct / 100))) : null;
  const ow = ox ? oxygenWarnings(ox, eta, fl) : [];
  const c = s.checks.filter(x => x.personId === d.personId).sort((a, b) => b.at - a.at)[0];
  const evac = c ? s.jobs.find(j => j.id === 'e' + c.id) : null, sent = !evac || evac.state === 'sent';
  const sms = c && p ? app.evacSms(c, p) : '';
  const targetPt = d.reach ? { lat: d.reach.lat, lng: d.reach.lng, name: d.reach.name } : null;
  async function addNote(t: string) {
    if (!t.trim()) return;
    setBusy(true); const r = await app.incidentNote(t); setBusy(false); setNote('');
    toast(r.source === 'form' ? 'Saved as a note (no on-device AI here).' : `${r.n} event(s) from your words, on this device.`);
  }
  async function showHandover() {
    if (!p) return;
    const h = await app.handover(p.id, 'en');
    sheet(<><h3><Ic n="file" s={13} /> {h.title} <Badge source={h.source} /></h3><div style={{ fontSize: 13 }}>{h.body}</div>
      <div className="mut" style={{ marginTop: 6 }}>Facts come from the fixed-code records{h.source === 'device' ? '; Nano only wrote the sentences' : ''}. Shown on this phone only.</div>
      <button className="btn" onClick={() => sheet(null)}>Close</button></>);
  }
  function porter() {
    sheet(<><div className="porter">EVACUATION<br />{p?.name}{p?.age ? `, ${p.age}` : ''} · Altitude illness{c?.flags.length ? ` (${c.flags.join(', ')})` : ''}<br />Near {app.placeHere() ?? '?'} {km(pr.cur)} m<br />{new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}<br />Group {s.groupCode}</div>
      <div style={{ margin: '10px 0' }}><Qr text={sms} size={160} /></div><div className="mut">Any phone can send this text by SMS.</div><button className="btn" onClick={() => sheet(null)}>Close</button></>);
  }
  return <>
    <div className="dhero"><div className="row"><b style={{ fontSize: 15 }}><Ic n="down" s={18} w={2.6} /> With {n} · don't go alone</b></div>
      <div className="alts" style={{ marginTop: 6 }}><b>{km(pr.cur)} m</b><span>→ {km(d.targetAltM)} m{d.targetName ? `, where ${n} slept well (${d.targetName})` : ''}</span></div>
      <div className="bar"><i style={{ width: `${pr.pct}%` }} /></div>
      <div style={{ fontSize: 12.5, opacity: .92 }}>{pr.arrived ? <b><Ic n="ok" s={13} w={3} /> Reached the target altitude. Keep watching; re-check in 1 h.</b>
        : <>−{pr.done} of −{pr.need} m{eta != null ? ` · ETA ~${hm(eta)} (your own track)` : ''} · re-check {d.nextAt > app.now() ? `in ${hm((d.nextAt - app.now()) / 60_000)}` : 'now'}</>}</div>
      {d.nextAt <= app.now() && !pr.arrived && <div className="row" style={{ marginTop: 8 }}><span className="grow"><b>30-min re-check: how is {n}?</b></span>
        <button className="btn sm g" onClick={() => app.descentRecheck('better')}>Better</button><button className="btn sm a" onClick={() => app.descentRecheck('same')}>Same</button><button className="btn sm r" style={{ background: '#fff', color: 'var(--r)' }} onClick={() => app.descentRecheck('worse')}>Worse</button></div>}
      {simOn() && !pr.arrived && <button className="btn" style={{ background: '#fff', color: 'var(--r)', marginTop: 10 }} onClick={() => { if (walking) { stop?.(); setWalking(false); return; } setWalking(true); setStop(() => simulateDescent(app, () => setWalking(false))); }}>
        {walking ? <><Ic n="pause" s={16} /> walking down…</> : <><Ic n="play" s={16} /> Walk down (demo: replays your track)</>}</button>}
      {pr.arrived && <button className="btn" style={{ background: '#fff', color: 'var(--r)', marginTop: 10 }} onClick={() => { app.endDescent(); go('#/today'); }}><Ic n="ok" s={16} /> End going-down mode</button>}
    </div>
    <div className="card"><Hd n="map" c="t-down" title="The way down" sub="the way you came up, reversed" />
      <TrackMap trail={s.trail} help={app.help()} down={{ target: targetPt }} label={q => placeOf(app, q)} />
      <div className="prof"><AltProfile trail={s.trail} nights={f.nights} gainToday={null} target={d.targetAltM} /></div></div>
    <div className="card"><Hd n="oxy" c="t-oxy" title="Oxygen" sub="approximate · fixed maths" right={<Badge source="code" />} />
      {!o.cylinders.length && <div className="mut">No cylinders listed. Add them in Plan → Oxygen cylinders.</div>}
      {o.cylinders.map((cy, i) => { const b = ox ? ox.per[i].bar : cy.startBar; return <div className="cyl" key={i}><b style={{ width: 66 }}>Cyl {i + 1}{o.inUse === i && <> <i className="rec g" /></>}</b><span className="tank"><i style={{ width: `${Math.max(0, Math.min(100, b / 3))}%` }} /></span><span style={{ width: 52, textAlign: 'right' }}>{b} bar</span><b style={{ width: 70, textAlign: 'right' }}>{ox ? hm(ox.per[i].minutes) : '—'}</b></div>; })}
      <div className="row" style={{ marginTop: 6 }}><span className="mut grow">Flow, set by the guide/doctor:</span><input className="f" type="number" step="0.5" min="0" value={o.flowLpm ?? ''} placeholder="?" style={{ width: 70 }} onChange={e => app.setFlow(e.target.value ? +e.target.value : null)} /> L/min</div>
      {o.cylinders.length > 0 && o.inUse == null && <button className="btn sm" disabled={!o.flowLpm} onClick={() => app.startCylinder(0)}><Ic n="oxy" s={14} /> Start cylinder 1</button>}
      {o.inUse != null && ox && <>
        <div className="row" style={{ margin: '8px 0 4px' }}><div className="grow"><div className="mut">Total left</div><div className="big2">{hm(ox.totalMin)}</div></div></div>
        <div className="row" style={{ gap: 6 }}><input className="f" style={{ width: 90 }} inputMode="numeric" placeholder="gauge bar" value={gauge} onChange={e => setGauge(e.target.value)} /><input className="f" style={{ width: 80 }} inputMode="numeric" placeholder={`°C ${app.tempNow() ?? ''}`} value={temp} onChange={e => setTemp(e.target.value)} />
          <button className="btn sm ghost" style={{ margin: 0 }} disabled={!(+gauge > 0)} onClick={() => { app.logGauge({ gaugeBar: +gauge, tempC: temp !== '' ? +temp : app.tempNow() ?? 15 }); setGauge(''); }}><Ic n="eye" s={14} /> Log gauge</button></div>
        <div className="mut" style={{ marginTop: 4 }}>Based on {ox.measured ? <><b>{n}'s own gauge readings</b> ({ox.measured.n}) → really <b>{ox.flowLpm.toFixed(1)} L/min</b></> : <>the set flow ({ox.setLpm} L/min). Log the gauge twice to use the real use.</>}</div>
        {o.reads.length > 1 && <div className="mut" style={{ fontSize: 11 }}>Readings: {o.reads.filter(r => r.cyl === o.inUse).map(r => `${hhmm(r.at)} ${r.gaugeBar} bar${r.tempC !== 15 ? ` (${r.tempC} °C → ${Math.round(to15(r.gaugeBar, r.tempC))})` : ''}`).join(' · ')}. Cold makes the needle read low; compared at 15 °C.</div>}
        <div style={{ marginTop: 6 }}>
          {ow.includes('short_descent') && <div className="bad"><Ic n="stop" s={14} /> May not last the way down: keep going, check the spare.</div>}
          {ow.includes('short_night') && <div className="warn"><Ic n="alert" s={14} /> Not enough oxygen for the night at this flow.</div>}
          {ow.includes('leak') && <div className="warn"><Ic n="alert" s={14} /> Using more than the set {ox.setLpm} L/min: check mask fit, tubing and regulator for leaks.</div>}
          {ow.includes('last_cylinder') && <div className="warn"><Ic n="alert" s={14} /> Last cylinder.</div>}
          {!ow.length && <div className="chipx g" style={{ whiteSpace: 'normal' }}><Ic n="ok" s={12} /> Enough for the way down{eta != null ? ` (${hm(eta)})` : ''}{fl != null ? ` and until first light (${hm(fl)})` : ''}</div>}
        </div></>}
      <div className="mut" style={{ marginTop: 6 }}>Oxygen buys time; going down is the treatment. The app never sets the flow.</div></div>
    <div className="card"><Hd n="mic" c="t-log" title="Incident log" sub="talk: it becomes timed events" right={<Badge source="device" />} />
      <div className="row" style={{ gap: 6 }}><input className="f grow" value={note} placeholder="e.g. gave her oxygen, two litres, just now" onChange={e => setNote(e.target.value)} onKeyDown={e => e.key === 'Enter' && addNote(note)} />
        <button className="btn sm ghost" style={{ margin: 0 }} onClick={() => (sp.on ? sp.stop() : sp.start())} aria-label="speak"><Ic n="mic" s={16} /></button>
        <button className="btn sm" style={{ margin: 0 }} disabled={busy || !note.trim()} onClick={() => addNote(note)}>{busy ? <span className="spin" /> : 'Add'}</button></div>
      {simOn() && ['Gave her oxygen, two litres, just now', "She vomited again but she's walking with help", 'Gave her the dexamethasone the doctor prescribed'].map(t => <button key={t} className="say" style={{ marginTop: 6 }} onClick={() => addNote(t)}><Ic n="mic" s={13} /> “{t}”</button>)}
      {s.events.filter(e => e.personId === d.personId || e.personId == null).map(e => <div className="ev" key={e.id}><b>{hhmm(e.at)}</b><span>{e.type} · {e.detail}</span></div>)}
      <button className="btn sm ghost" onClick={showHandover}><Ic n="file" s={14} /> Handover card for clinic / helicopter crew</button></div>
    <div className="card"><Hd n="send" c="t-down" title="Evacuation request" sub="SMS-size message (LLS = Lake Louise score)" />
      <div className="sms">{sms}</div>
      <div className="ladder" style={{ marginTop: 8 }}>
        <div>{sent ? <span className="lstep ok"><Ic n="ok" s={12} w={3} /></span> : <span className="lstep no"><Ic n="x" s={12} w={3} /></span>} <span>Data / lodge Wi-Fi {sent ? <>— <b className="gr">sent</b></> : '— waiting, sends by itself'}</span></div>
        <div><span className="lstep"><Ic n="minus" s={12} w={3} /></span> <span><a className="link" href={`sms:?&body=${encodeURIComponent(sms)}`}>SMS</a> (you tap send; works with 1 bar)</span></div>
        <div><span className="lstep no"><Ic n="x" s={12} w={3} /></span> <span>Satellite SOS: not confirmed in Nepal; share to inReach if you carry one</span></div>
        <div><span className="lstep go"><Ic n="signal" s={12} w={3} /></span> <span>{app.isOnline() ? <b>Signal here now: the outbox is sending.</b> : f.signal ? <><b>Nearest signal: {f.signal.name ?? 'a spot on your track'}</b>{f.signal.downMin >= 5 ? `, ~${hm(f.signal.downMin)} away on your track` : ', just behind you'} · data worked there {hhmm(f.signal.at)}</> : 'No signal spot measured on this trip yet.'}</span></div>
        <a className="link" onClick={porter}><Ic n="file" s={13} /> Big-text card for a porter / lodge phone</a></div></div>
  </>;
}
