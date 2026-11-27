// ① Setup (once, online): itinerary -> cloud agent builds the Trek Pack (<= 3 rounds) -> plan warnings ->
// add people (stored on this phone only) -> who gets updates -> download map + on-device model -> ready to go offline.
import { useState } from 'react';
import demo from '../../../shared/demo/ebc-pack.json';
import { checkPlan } from '../domain/engine';
import type { Lang } from '../domain/templates';
import type { Person, Trip } from '../features/app';
import type { Pack } from '../features/pack';
import { Badge, go, useApp } from './common';
import { downloadMap } from './MapView';

type NewPerson = Omit<Person, 'id' | 'code' | 'nextCheckAt'>;
const demoPack = (): Pack => ({ ...(demo as any), builtBy: 'demo', builtAt: Date.now() });
const todayIso = () => new Date().toISOString().slice(0, 10);

export function Setup() {
  const [app, s] = useApp();
  const [step, setStep] = useState(0);
  const [text, setText] = useState('');
  const [pack, setPack] = useState<Pack | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [people, setPeople] = useState<NewPerson[]>([]);
  const [p, setP] = useState<NewPerson>({ name: '', age: null, lang: 'en', meds: '', notes: '' });
  const [contact, setContact] = useState<Trip['contact']>({ type: 'agency', label: '' });
  const [start, setStart] = useState(todayIso());
  const [ready, setReady] = useState<string[]>([]);

  async function build() {
    setBusy('Building your Trek Pack in the cloud…'); setErr('');
    await app.syncNow(); // refresh the real connectivity check
    const r = await app.makePack(text);
    setBusy('');
    if (r.status === 'ok') setPack(r.pack!);
    else setErr(r.status === 'needs_signal' ? 'No signal: the Trek Pack is built in the cloud. Try again with signal, or use the demo pack.' : `Could not read that itinerary (${r.errors.join('; ')}).`);
  }
  async function getReady() {
    const done: string[] = [];
    setBusy('Getting ready…');
    if (app.adapters.prepareDevice) done.push(`On-device AI: ${await app.adapters.prepareDevice()}`);
    else done.push(`On-device AI: ${await app.checkDevice()}`);
    const mb = await downloadMap();
    done.push(mb ? `Offline map: ${mb} MB saved` : 'Offline map file not in this build (places and your trail still show)');
    try { done.push(`Alarms: ${await Notification.requestPermission()}`); } catch { done.push('Alarms: not supported'); }
    await new Promise<void>(res => {
      if (!navigator.geolocation) { done.push('GPS: not available (the map uses the pack instead)'); return res(); }
      navigator.geolocation.getCurrentPosition(
        g => { app.recordPosition({ lat: g.coords.latitude, lng: g.coords.longitude, alt: g.coords.altitude, acc: g.coords.accuracy, at: Date.now() }); done.push('GPS: on'); res(); },
        () => { done.push('GPS: off (the map uses the pack instead)'); res(); }, { timeout: 8000 });
    });
    void app.checkDevice();
    setReady(done); setBusy('');
  }
  function finish() {
    app.createTrip(pack!, people, { ...contact, label: contact.label || contact.type }, start);
    go('#/today');
  }

  const warnings = pack ? checkPlan(pack.days.map(d => d.sleepAltM), app.rules) : { gain: [], rest: [] };
  return (
    <div>
      <div className="steps">{[0, 1, 2, 3].map(i => <span key={i} className={i <= step ? 'on' : ''} />)}</div>

      {step === 0 && <div className="card">
        <h2>1 · Your itinerary</h2>
        <p className="muted">Paste the day-by-day plan from your agency or guidebook. Gemini in the cloud turns it into an offline Trek Pack: sleeping altitude per day, villages below, helipads, clinics and signal spots. <b>Only the itinerary is sent</b>, never names or health notes.</p>
        <textarea value={text} onChange={e => setText(e.target.value)} placeholder="Day 1 fly to Lukla, walk to Phakding. Day 2 Namche Bazaar…" />
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" disabled={!text.trim() || !!busy} onClick={build}>Build my Trek Pack</button>
          <button className="btn ghost" onClick={() => { setText(demo.itineraryText); setPack(demoPack()); }}>Use the demo pack (Everest Base Camp)</button>
        </div>
        {busy && <p className="muted">{busy}</p>}
        {err && <div className="warn">{err}</div>}
        {pack && <>
          <h3 style={{ marginTop: 16 }}>{pack.routeName} <Badge source={pack.builtBy === 'cloud' ? 'cloud' : 'template'} /></h3>
          <p className="muted">{pack.source}</p>
          <table><thead><tr><th>Day</th><th>Sleep at</th><th>Sleep alt.</th><th>Highest</th><th /></tr></thead><tbody>
            {pack.days.map(d => <tr key={d.day}><td>{d.day}</td><td>{d.place}</td><td>{d.sleepAltM} m</td><td>{d.maxAltM} m</td>
              <td>{warnings.gain.includes(d.day) && <span title={app.rules.ruleText['R-GAIN']}>⚠️ +{d.sleepAltM - pack.days[d.day - 1].sleepAltM} m</span>} {warnings.rest.includes(d.day) && <span title={app.rules.ruleText['R-REST']}>⚠️ rest day due</span>}</td></tr>)}
          </tbody></table>
          {(warnings.gain.length > 0 || warnings.rest.length > 0) && <div className="warn">Plan check: {warnings.gain.length ? `${warnings.gain.length} night(s) climb more than 500 m above 3,000 m` : ''}{warnings.gain.length && warnings.rest.length ? '; ' : ''}{warnings.rest.length ? 'a rest day is due' : ''}. {app.rules.ruleText['R-GAIN']} Talk to your agency about an extra night.</div>}
          <p className="muted">{pack.places.length} emergency places in the pack (helipads, clinics, villages, signal spots).</p>
          <button className="btn big" onClick={() => setStep(1)}>Next: who's trekking</button>
        </>}
      </div>}

      {step === 1 && <div className="card">
        <h2>2 · Who's trekking</h2>
        <p className="muted">You'll check yourself and anyone with you. <b>Names, medicines and notes stay on this phone only</b>; the cloud only ever sees a code like P1.</p>
        {people.map((x, i) => <div className="person" key={i}><b>P{i + 1}</b><span className="grow">{x.name} {x.age ? `· ${x.age}` : ''} · {x.lang.toUpperCase()}{x.meds ? ` · 💊 ${x.meds}` : ''}</span><button className="btn small ghost" onClick={() => setPeople(people.filter((_, j) => j !== i))}>Remove</button></div>)}
        <label className="f">Name</label><input type="text" value={p.name} onChange={e => setP({ ...p, name: e.target.value })} />
        <div className="row"><div className="grow"><label className="f">Age</label><input type="number" value={p.age ?? ''} onChange={e => setP({ ...p, age: e.target.value ? +e.target.value : null })} /></div>
          <div className="grow"><label className="f">Language for checks</label><select value={p.lang} onChange={e => setP({ ...p, lang: e.target.value as Lang })}><option value="en">English</option><option value="es">Español</option></select></div></div>
        <label className="f">Medicines (optional)</label><input type="text" value={p.meds} onChange={e => setP({ ...p, meds: e.target.value })} />
        <label className="f">Past altitude problems (optional)</label><input type="text" value={p.notes} onChange={e => setP({ ...p, notes: e.target.value })} />
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn ghost" disabled={!p.name.trim()} onClick={() => { setPeople([...people, { ...p, name: p.name.trim() }]); setP({ name: '', age: null, lang: 'en', meds: '', notes: '' }); }}>Add person</button>
          <button className="btn" disabled={!people.length} onClick={() => setStep(2)}>Next</button>
        </div>
      </div>}

      {step === 2 && <div className="card">
        <h2>3 · Who gets updates</h2>
        <p className="muted">When the phone finds signal, it automatically sends daily scores and any "go down" evacuation request (with GPS) to this contact. They open a private link.</p>
        <label className="f">Send updates to</label>
        <select value={contact.type} onChange={e => setContact({ ...contact, type: e.target.value as Trip['contact']['type'] })}><option value="agency">Trekking agency</option><option value="family">Family</option><option value="friend">A friend at home</option></select>
        <label className="f">Name (e.g. "Kathmandu office")</label><input type="text" value={contact.label} onChange={e => setContact({ ...contact, label: e.target.value })} />
        <label className="f">Day 0 of the trek (start date)</label><input type="date" value={start} onChange={e => setStart(e.target.value)} />
        <button className="btn big" style={{ marginTop: 12 }} onClick={() => setStep(3)}>Next</button>
      </div>}

      {step === 3 && <div className="card">
        <h2>4 · Get ready to go offline</h2>
        <p className="muted">Do this on Wi-Fi. It downloads the on-device AI model (Gemini Nano), the offline map of your trek, and turns on GPS and re-check alarms.</p>
        <button className="btn big" disabled={!!busy} onClick={getReady}>{busy || 'Get ready'}</button>
        {ready.length > 0 && <ul>{ready.map(r => <li key={r}>{r}</li>)}</ul>}
        <button className="btn big ok" style={{ marginTop: 12 }} disabled={!ready.length} onClick={finish}>Ready, you can go offline</button>
        {s.trip && <p className="muted">This replaces the current trip ({s.trip.pack.routeName}).</p>}
      </div>}
    </div>
  );
}
