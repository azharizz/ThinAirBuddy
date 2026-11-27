// ④ Result: green / amber (re-check alarm) / red (Go Down plan + the way down on the map + evacuation message).
// Always shows the rule that fired, read aloud, and where the words were read.
import { nearest, type Place } from '../domain/engine';
import { FLAG_LABEL } from '../domain/templates';
import { Badge, fmtIn, fmtTime, go, Pika, speak, useApp } from './common';
import { MapView } from './MapView';

export function Result({ checkId }: { checkId: string }) {
  const [app, s] = useApp();
  const c = s.checks.find(x => x.id === checkId);
  const person = c && s.people.find(p => p.id === c.personId);
  if (!c || !person || !s.trip) { go('#/today'); return null; }
  const pack = s.trip.pack, here = pack.days[c.dayIndex];
  const from = { lat: c.lat ?? here.lat ?? 0, lng: c.lng ?? here.lng ?? 0 };
  const rt = app.rules.ruleText as Record<string, string>;

  // Go Down plan: the lowest-needed altitude (code), the place on your way down that reaches it, and the nearest help.
  const down = c.verdict === 'go_down' && c.descentAltM != null ? (() => {
    const passed = pack.days.slice(0, c.dayIndex + 1).filter(d => d.lat != null);
    const reach = passed.filter(d => d.sleepAltM <= c.descentAltM!).sort((a, b) => b.sleepAltM - a.sleepAltM)[0];
    const help = (t: Place['type']) => nearest(from, pack.places.filter(p => p.type === t))[0];
    const signal = nearest(from, [...pack.places.filter(p => p.type === 'signal'), ...s.signalSpots.map(x => ({ ...x, name: 'Signal worked here', type: 'signal' as const, altM: null, note: fmtTime(x.at) }))])[0];
    return { reach, helipad: help('helipad'), clinic: help('clinic'), signal };
  })() : null;
  const evac = s.jobs.find(j => j.id === 'e' + c.id);
  const say = `${c.explain.title}. ${c.explain.body}`;

  return (
    <div>
      <div className={`result ${c.verdict}`}>
        <div className="row"><Pika mood={c.verdict} size={56} /><div className="grow"><div style={{ fontWeight: 800 }}>{person.name} · {here.sleepAltM.toLocaleString()} m · {fmtTime(c.at)}</div>
          <div>{c.inferredBy === 'code' ? 'Danger sign found: no score needed' : <>Lake Louise score {c.total}{c.ams ? ` · AMS ${c.band}` : ''}</>}</div></div></div>
        <h2>{c.explain.title}</h2>
        <p>{c.explain.body}</p>
        <div style={{ marginTop: 10 }}><Badge source={c.explain.source} /> <span style={{ fontSize: 13 }}>Words read: <b>{({ device: 'on this device', cloud: 'cloud', code: 'danger words found by code', form: 'tap form' } as Record<string, string>)[c.inferredBy] ?? c.inferredBy}</b> · {c.calls} AI call{c.calls === 1 ? '' : 's'}</span></div>
      </div>
      <button className="btn ghost" onClick={() => speak(say, person.lang)}>🔊 Read aloud</button>

      <div className="card">
        <h3>Why</h3>
        {c.ruleIds.map(id => <p key={id} style={{ margin: '4px 0' }}>• {rt[id]}</p>)}
        {c.flags.length > 0 && <p className="muted">Signs: {c.flags.map(f => FLAG_LABEL[f]).join(' · ')}</p>}
        {c.words && <p className="muted">Their words: "{c.words}"</p>}
        {c.inferredBy !== 'code' && <p className="muted">Scores: headache {c.scores.headache} · nausea {c.scores.gi} · tired {c.scores.fatigue} · dizzy {c.scores.dizziness}{c.tests ? ` · walk test: ${c.tests.gait ?? '-'} · breaths ${c.tests.breathsPerMin ?? '-'}/min${c.tests.spo2 ? ` · SpO₂ ${c.tests.spo2}%` : ''}` : ''}</p>}
      </div>

      {c.verdict === 'no_higher' && <div className="card">
        <h3>What to do now</h3>
        <p>Stay at {here.sleepAltM.toLocaleString()} m or lower. Rest, drink, eat if you can. <b>Re-check {person.nextCheckAt ? fmtIn(person.nextCheckAt) : 'in 4 h'}</b>: an alarm is set. If it gets worse at any time, go down.</p>
      </div>}

      {down && <div className="card">
        <h2 style={{ color: 'var(--red)' }}>Go down: to about {c.descentAltM!.toLocaleString()} m</h2>
        <p style={{ marginTop: 0 }}>{down.reach ? <>Back the way you came to <b>{down.reach.place}</b> ({down.reach.sleepAltM.toLocaleString()} m, {(here.sleepAltM - down.reach.sleepAltM).toLocaleString()} m lower), where they last felt OK or the next safe step down.</> : <>Go down at least 300 m, back the way you came.</>} <b>Don't let them go alone.</b> Go now, even at night if it is safe to walk.</p>
        <MapView pack={pack} trail={s.trail} pos={from} signalSpots={s.signalSpots} full down={{ target: down.reach ? { lat: down.reach.lat!, lng: down.reach.lng!, name: `${down.reach.place} ${down.reach.sleepAltM} m` } : null, highlight: [] }} />
        <div className="kv" style={{ marginTop: 10 }}>
          {down.helipad && <><b>🚁 Helipad</b><span>{down.helipad.name} · {(down.helipad.distM / 1000).toFixed(1)} km</span></>}
          {down.clinic && <><b>✚ Clinic</b><span>{down.clinic.name} · {(down.clinic.distM / 1000).toFixed(1)} km</span></>}
          {down.signal && <><b>📶 Signal</b><span>{down.signal.name} · {(down.signal.distM / 1000).toFixed(1)} km</span></>}
        </div>
        <div className={evac ? 'danger' : 'warn'} style={{ marginTop: 10 }}>
          {evac ? <>Evacuation request to {s.trip.contact.label}: <b>{evac.state === 'sent' ? 'SENT ✓' : 'waiting for signal: sends by itself'}</b><br /><code style={{ fontSize: 13 }}>{(evac.data as any)?.sms}</code></> : 'Evacuation request sent.'}
        </div>
      </div>}

      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn big" onClick={() => go('#/today')}>Back to Today</button>
      </div>
      <p className="muted">Decision support from published guidelines (Wilderness Medical Society; 2018 Lake Louise score). It can only make the cautious call stricter, never say "safe to go higher". A doctor or guide decides.</p>
    </div>
  );
}

export function FullMap() {
  const [app, s] = useApp();
  if (!s.trip) { go('#/setup'); return null; }
  const today = s.trip.pack.days[0];
  return <div>
    <MapView pack={s.trip.pack} trail={s.trail} pos={app.usablePos() ?? (today.lat != null ? { lat: today.lat, lng: today.lng! } : null)} signalSpots={s.signalSpots} full />
    <p className="muted">Blue line: your GPS trail (the way down is this trail in reverse). Dotted: the planned route. 🚁 helipads · ✚ clinics · 📶 signal spots (from the pack, and where sending last worked). Works with no signal.</p>
    <button className="btn" onClick={() => go('#/today')}>Back</button>
  </div>;
}
