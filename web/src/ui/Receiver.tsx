// Update receiver page (F10) for the agency / family: opens the private trip link #/receiver/<tripId>.
// Shows person codes, scores, red flags and GPS only (no names: they never left the trekker's phone).
import { useEffect, useState } from 'react';
import { fmtTime, isDemo, useApp, VERDICT_WORD } from './common';

type Doc = Record<string, any>;
export function Receiver({ tripId }: { tripId: string }) {
  const [app] = useApp();
  const [checks, setChecks] = useState<Doc[]>([]), [evac, setEvac] = useState<Doc[]>([]), [err, setErr] = useState(''), [at, setAt] = useState(0);
  useEffect(() => {
    const load = async () => {
      try {
        setChecks((await app.adapters.sync.list(`trips/${tripId}/checks`) as Doc[]).sort((a, b) => b.time - a.time));
        setEvac((await app.adapters.sync.list(`trips/${tripId}/evac`) as Doc[]).sort((a, b) => b.createdAt - a.createdAt));
        setErr(''); setAt(Date.now());
      } catch (e) { setErr(String(e)); }
    };
    load(); const t = setInterval(load, 15000); return () => clearInterval(t);
  }, [tripId]);
  const latestBy = new Map<string, Doc>();
  for (const c of checks) if (!latestBy.has(c.personCode)) latestBy.set(c.personCode, c);
  return (
    <div>
      <div className="card"><h2>Trip updates</h2><p className="muted" style={{ margin: 0 }}>Trip {tripId} · refreshed {at ? fmtTime(at) : '…'} · updates arrive whenever the trekker's phone finds signal.</p>
        {isDemo() && <div className="warn">Demo build: no cloud, so nothing arrives here. Set up Firebase (README) to use this page.</div>}
        {err && <div className="warn">{err}</div>}</div>
      {evac.filter(e => e.status === 'open').map(e => <div className="danger" key={e.id}>
        🚨 EVACUATION REQUEST · {e.personCode} · {VERDICT_WORD[e.verdict as 'go_down']} · score {e.total} · {(e.redFlags ?? []).join(', ') || 'worsening'} · {fmtTime(e.createdAt)}<br />
        <a href={`https://www.openstreetmap.org/?mlat=${e.lat}&mlon=${e.lng}#map=14/${e.lat}/${e.lng}`} target="_blank" rel="noreferrer">GPS {Number(e.lat).toFixed(4)}, {Number(e.lng).toFixed(4)}</a><br /><code>{e.sms}</code>
      </div>)}
      <div className="card"><h3>Latest per person</h3>
        {[...latestBy.values()].map(c => <div className="person" key={c.id}><span className={`dot ${c.verdict}`} /><span className="grow"><b>{c.personCode}</b> · {VERDICT_WORD[c.verdict as 'ok']} · score {c.lls?.total} · {c.altM} m · {fmtTime(c.time)}</span></div>)}
        {!latestBy.size && <p className="muted">No updates yet.</p>}
      </div>
      <div className="card"><h3>All checks</h3><table><thead><tr><th>Time</th><th>Who</th><th>Alt.</th><th>Score</th><th>Result</th><th>Read by</th></tr></thead><tbody>
        {checks.map(c => <tr key={c.id}><td>{fmtTime(c.time)}</td><td>{c.personCode}</td><td>{c.altM} m</td><td>{c.lls?.total}</td><td>{VERDICT_WORD[c.verdict as 'ok']}</td><td>{c.inferredBy}</td></tr>)}
      </tbody></table></div>
    </div>
  );
}
