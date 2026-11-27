// ② Today (home): map card, today/tomorrow + plan warning, people with status and trend, next checks, outbox, questions.
import { useState } from 'react';
import { tomorrowWarnings } from '../domain/engine';
import type { Lang } from '../domain/templates';
import { Badge, fmtIn, fmtTime, go, useApp, VERDICT_WORD } from './common';
import { MapView } from './MapView';

export function Today() {
  const [app, s] = useApp();
  const [q, setQ] = useState('');
  const [qLang, setQLang] = useState<Lang>(s.people[0]?.lang ?? 'en');
  const [reply, setReply] = useState<{ text: string; source?: string } | null>(null);
  if (!s.trip) { go('#/setup'); return null; }
  const days = s.trip.pack.days, i = app.dayIndex(), today = days[i], tomorrow = days[i + 1];
  const warn = tomorrowWarnings(days.map(d => d.sleepAltM), i, app.verdictsToday(), app.rules);
  const waiting = s.jobs.filter(j => j.state !== 'sent');
  const counts = app.counts();
  const now = Date.now();

  return (
    <div>
      <div className="card">
        <div className="row">
          <button className="btn small ghost" aria-label="Previous day" onClick={() => app.shiftDay(-1)}>◀</button>
          <div className="grow" style={{ textAlign: 'center' }}><b>Day {today.day}</b> · {s.trip.pack.routeName}</div>
          <button className="btn small ghost" aria-label="Next day" onClick={() => app.shiftDay(1)}>▶</button>
        </div>
        <h2 style={{ marginTop: 10 }}>Today: {today.place} · {today.sleepAltM.toLocaleString()} m</h2>
        {tomorrow
          ? <p style={{ margin: 0 }}>Tomorrow: {tomorrow.place} · {tomorrow.sleepAltM.toLocaleString()} m ({tomorrow.sleepAltM - today.sleepAltM >= 0 ? '+' : ''}{tomorrow.sleepAltM - today.sleepAltM} m) {warn.length === 0 && '✅'}</p>
          : <p style={{ margin: 0 }}>Last day of the trek.</p>}
        {warn.map(w => <div key={w} className={w === 'R-PERSON' ? 'danger' : 'warn'}>⚠️ {(app.rules.ruleText as Record<string, string>)[w]}{w !== 'R-PERSON' ? ' Add a rest day?' : ''}</div>)}
      </div>

      <div onClick={() => go('#/map')} style={{ cursor: 'pointer' }}>
        <MapView pack={s.trip.pack} trail={s.trail} pos={app.usablePos() ?? (today.lat != null ? { lat: today.lat, lng: today.lng! } : null)} signalSpots={s.signalSpots} />
      </div>

      <div className="card">
        <h2>Check someone</h2>
        {s.people.map(p => {
          const c = app.checksOf(p.id), last = c[0], before = c[1];
          const trend = last && before ? (last.total > before.total ? '↑ worse' : last.total < before.total ? '↓ better' : '→ same') : '';
          const due = p.nextCheckAt != null && p.nextCheckAt <= now;
          return (
            <button className="person" key={p.id} onClick={() => go(`#/check/${p.id}`)}>
              <span className={`dot ${last && last.dayIndex === i ? last.verdict : 'none'}`} />
              <span className="grow"><b>{p.name}</b> <span className="muted">{p.code}</span><br />
                <span className="muted">{last ? `${VERDICT_WORD[last.verdict]} · score ${last.total} · ${fmtTime(last.at)} ${trend}` : 'Not checked yet'}</span></span>
              <span className={due ? 'pill off' : 'pill'}>{p.nextCheckAt ? (due ? 'Check now' : `Next ${fmtIn(p.nextCheckAt, now)}`) : 'Check'}</span>
            </button>
          );
        })}
      </div>

      <div className="card">
        <div className="row"><h3 className="grow">Outbox</h3><span className={`pill ${s.online ? 'on' : 'off'}`}>{s.online ? 'Signal' : s.online === false ? 'No signal' : 'Checking…'}</span></div>
        <p className="muted" style={{ margin: 0 }}>{waiting.length ? `${waiting.length} waiting to send to ${s.trip.contact.label}` : 'Nothing waiting.'}{s.lastSync ? ` · last sent ${fmtTime(s.lastSync)}` : ''}</p>
        {waiting.some(j => j.type === 'evac') && <div className="danger">Evacuation request waiting. It sends by itself as soon as there is signal: walk to the nearest signal spot on the map.</div>}
        <button className="btn small ghost" style={{ marginTop: 8 }} onClick={() => app.syncNow()}>Try to send now</button>
      </div>

      <div className="card">
        <h3>Ask a question</h3>
        <p className="muted">Trip questions are answered from your pack on this device. <b>Medicine questions are never answered on the device</b>: they wait for signal and go to cloud Gemini with sources.</p>
        <div className="row"><input type="text" className="grow" value={q} onChange={e => setQ(e.target.value)} placeholder="Where is the nearest helipad?" style={{ width: 'auto' }} />
          <select value={qLang} onChange={e => setQLang(e.target.value as Lang)} style={{ width: 90 }}><option value="en">EN</option><option value="es">ES</option></select>
          <button className="btn small" disabled={!q.trim()} onClick={async () => { const r = await app.ask(q, qLang); setReply({ text: r.text, source: r.kind === 'medq' ? 'code' : r.source }); setQ(''); }}>Ask</button></div>
        {reply && <p>{reply.text} <Badge source={reply.source} /></p>}
        {s.pending.map(x => <p key={x.id} className="muted">⏳ "{x.question}": waiting for signal</p>)}
        {s.answers.slice().reverse().map(a => <div key={a.id} className="card" style={{ margin: '8px 0' }}>
          <b>{a.question}</b> <Badge source="cloud" /><p style={{ margin: '6px 0' }}>{a.answer}</p><p className="muted" style={{ margin: 0 }}>{a.caution}</p>
          {a.sources.filter(x => x.uri).map(x => <div key={x.uri}><a href={x.uri} target="_blank" rel="noreferrer">{x.title ?? x.uri}</a></div>)}
        </div>)}
      </div>

      <div className="card">
        <h3>Where the AI ran</h3>
        <p className="muted" style={{ margin: 0 }}>On-device model: <b>{s.deviceStatus}</b> · this session: <b>{counts.device}</b> on this device · <b>{counts.cloud}</b> in the cloud. Decisions are always made by code.</p>
      </div>
      <p className="muted" style={{ textAlign: 'center' }}>Decision support based on published guidelines (WMS, Lake Louise 2018). Not a medical device: a doctor or guide decides. · <a href="#/setup">New trip</a> · <a href="#/eval">Evaluation</a></p>
    </div>
  );
}
