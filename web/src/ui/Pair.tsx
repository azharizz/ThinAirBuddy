// ⑥ PAIR (F10): how it connects (companion phone -> QR offline -> this phone -> signal -> web followers), your group
// (who has which device + one action each), who follows and what they have received. No accounts.
import { useEffect, useRef, useState } from 'react';
import { decode, encodeJoin, followUrl } from '../features/pairing';
import { Av, go, Hd, hhmm, Ic, Qr, sheet, toast, useApp } from './kit';

export function Pair() {
  const [app, s] = useApp();
  const waiting = s.jobs.filter(j => j.state !== 'sent').length, sent = s.jobs.filter(j => j.state === 'sent').length, nf = s.followers.length;
  const online = app.isOnline(), origin = location.origin;
  const Link = ({ ok, t }: { ok: boolean; t: string }) => <div className={`lnk ${ok ? 'ok' : ''}`}><span /><b>{t}</b></div>;
  const Node = ({ i, c, t, sub }: { i: string; c: string; t: string; sub: string }) => <div className="nd"><span className={`tile ${c}`}><Ic n={i} s={18} /></span><b>{t}</b><small>{sub}</small></div>;
  const comp = s.people.filter(p => p.device === 'companion');
  const leader = s.people.find(p => p.device === 'this')?.name ?? 'the guide';
  const joinFor = (pid: string) => { const p = s.people.find(x => x.id === pid)!; return encodeJoin(origin, { tripId: s.tripId, personId: p.id, name: p.name.split(' ')[0], lang: p.lang, leader: leader.split(' ')[0], plan: s.plan?.route ?? 'own plan' }); };
  function showJoin(pid: string) {
    const p = s.people.find(x => x.id === pid)!;
    sheet(<><div className="row" style={{ marginBottom: 8 }}><span className="tile t-dev"><Ic n="phone" /></span><div><h2 style={{ margin: 0 }}>{p.name.split(' ')[0]}'s phone joins</h2><div className="mut">They scan this with their camera. Works offline. They see only themselves and the plan.</div></div></div>
      <div style={{ textAlign: 'center', margin: '10px 0' }}><Qr text={joinFor(pid)} size={210} /></div>
      <button className="btn" onClick={() => { app.markPaired(pid); sheet(null); toast(`${p.name.split(' ')[0]} is paired. Their self-check reaches you by QR.`); }}>They scanned it</button>
      <button className="btn ghost" onClick={() => sheet(null)}>Cancel</button></>);
  }
  function showFollow() {
    sheet(<><div className="row" style={{ marginBottom: 8 }}><span className="tile t-cloud"><Ic n="eye" /></span><div><h2 style={{ margin: 0 }}>Follow this trip</h2><div className="mut">Family or agency scan once. Read-only website: scores, last position, evacuation requests.</div></div></div>
      <div style={{ textAlign: 'center', margin: '10px 0' }}><Qr text={followUrl(origin, s.tripId)} size={210} /></div>
      <div className="mut" style={{ textAlign: 'center', wordBreak: 'break-all' }}><a className="link" href={followUrl(origin, s.tripId)} target="_blank" rel="noreferrer">{followUrl(origin, s.tripId)}</a></div>
      <button className="btn" onClick={() => sheet(null)}>Done</button></>);
  }
  return <>
    <div className="card"><Hd n="link" c="t-pair" title="How it connects" sub="no account, no internet needed on the trail" />
      <div className="flow"><Node i="phone" c="t-dev" t="Own phones" sub={comp.length ? `${comp.filter(p => p.paired).length}/${comp.length} paired` : 'none'} /><Link ok={comp.some(p => p.paired)} t="QR · offline" />
        <Node i="phone" c="t-check" t="This phone" sub="group leader" /><Link ok={online && nf > 0} t={online ? 'signal' : 'needs signal'} />
        <Node i="laptop" c="t-cloud" t="Family + agency" sub={nf ? `${nf} following` : 'none yet'} /></div>
      <div className="mut" style={{ marginTop: 6 }}>{waiting ? <b style={{ color: 'var(--a-ink)' }}>{waiting} update{waiting > 1 ? 's' : ''} waiting: sends by itself at the next signal.</b> : sent || s.lastSync ? `All sent. Last at ${s.lastSync ? hhmm(s.lastSync) : '?'}${s.lastSyncPlace ? `, ${s.lastSyncPlace}` : ''}.` : 'Nothing to send yet.'}</div></div>
    <h3 style={{ margin: '4px 2px 8px' }}>Your group · {s.people.length}</h3>
    {s.people.map(p => { const c = app.latest(p.id);
      return <div className="mem" key={p.id}><Av p={p} v={c?.verdict} s={40} /><div className="grow"><div className="row" style={{ gap: 6, flexWrap: 'wrap' }}><b>{p.name}</b>
        {p.device === 'this' ? <span className="dv2 me"><Ic n="phone" s={11} w={2.6} /> this phone · leader</span> : p.device === 'none' ? <span className="dv2"><Ic n="users" s={11} w={2.6} /> no phone · you check them</span>
          : p.paired ? <span className="dv2 ok"><Ic n="phone" s={11} w={2.6} /> own phone · paired</span> : <span className="dv2 no"><Ic n="phone" s={11} w={2.6} /> own phone · not paired</span>}</div>
        <div className="mut">{c ? `${c.by === 'companion' ? 'self-check' : 'last check'} ${hhmm(c.at)} · score ${c.total}/12` : 'no check yet'}</div></div>
        {p.device === 'companion' && (p.paired ? <button className="btn sm ghost" onClick={() => sheet(<Scanner />)}><Ic n="qr" s={14} /> Scan result</button> : <button className="btn sm" onClick={() => showJoin(p.id)}><Ic n="qr" s={14} /> Pair</button>)}
      </div>; })}
    {!s.people.length && <div className="mem"><span className="tile t-mute"><Ic n="users" s={17} /></span><div className="grow mut">Add the people with you in Plan.</div><button className="btn sm" onClick={() => go('#/plan/people')}>Add</button></div>}
    <h3 style={{ margin: '6px 2px 8px' }}>Following on the web · {nf}</h3>
    {nf ? s.followers.map(f => <div className="mem" key={f.id}><span className="tile t-cloud"><Ic n="eye" s={17} /></span><div className="grow"><b>{f.role === 'agency' ? 'Agency office' : f.role === 'family' ? 'Family' : 'Friend'}</b> <span className="mut">({f.lang === 'es' ? 'Spanish' : 'English'})</span>
      <div className="mut">{s.lastSync ? `has updates up to ${hhmm(s.lastSync)}${s.lastSyncPlace ? ` · ${s.lastSyncPlace}` : ''}` : 'joined · waiting for the first update'}</div></div><span className={`dv2 ${waiting ? 'no' : 'ok'}`}>{waiting ? `${waiting} waiting` : 'up to date'}</span></div>)
      : <div className="mem"><span className="tile t-mute"><Ic n="eye" s={17} /></span><div className="grow mut">Family and the agency scan your follow code once, at home or here. They appear here after the next signal.</div><button className="btn sm" onClick={showFollow}><Ic n="qr" s={14} /> Show</button></div>}
    <div className="row" style={{ gap: 6, margin: '4px 0 10px', flexWrap: 'wrap' }}>
      <button className="btn sm ghost" onClick={showFollow}><Ic n="qr" s={14} /> Follow code</button>
      <button className="btn sm ghost" onClick={() => sheet(<Scanner />)}><Ic n="camera" s={14} /> Scan (result or plan)</button></div>
    <div className="card flat"><label className="row" style={{ gap: 8 }}><input type="checkbox" checked={s.shareNames} onChange={e => app.setShareNames(e.target.checked)} /><span className="grow"><b>Show first names to followers</b><div className="mut">Off: followers see person codes (P1, P2…).</div></span></label>
      <div className="mut" style={{ marginTop: 6 }}><b style={{ color: 'var(--ink)' }}>Followers see</b> scores, last position, evacuation requests. <b style={{ color: 'var(--ink)' }}>Never</b> medicines, people's own words or the GPS trail.</div></div>
    <div className="card flat"><Hd n="link" c="t-mute" title="Later" sub="not in the hackathon build" /><div className="mut">Auto-sync by Bluetooth (Nearby Connections) · SpO₂ / heart rate from a watch (Health Connect)</div></div>
  </>;
}

/** Scan a QR with the camera (BarcodeDetector, on device) or paste the code. Handles a companion result or a plan from the website. */
export function Scanner() {
  const [app] = useApp();
  const video = useRef<HTMLVideoElement>(null);
  const [text, setText] = useState(''), [err, setErr] = useState('');
  const BD = (globalThis as any).BarcodeDetector;
  useEffect(() => {
    if (!BD) return;
    let stream: MediaStream | null = null, alive = true;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream; await video.current.play();
        const det = new BD({ formats: ['qr_code'] });
        while (alive) { const r = await det.detect(video.current).catch(() => []); if (r[0]?.rawValue) { void handle(r[0].rawValue); return; } await new Promise(z => setTimeout(z, 300)); }
      } catch { setErr('Camera not available: paste the code below.'); }
    })();
    return () => { alive = false; stream?.getTracks().forEach(t => t.stop()); };
  }, []);
  async function handle(raw: string) {
    const d = decode(raw), s = app.get();
    if (d.kind === 'result') {
      if (d.tripId !== s.tripId) { setErr('This result is from another group.'); return; }
      const r = await app.receiveCompanionResult(d);
      if (!r.ok) { setErr(`Not added: ${r.why}.`); return; }
      sheet(null);
      toast(r.rec.verdict === 'ok' ? 'Self-check received: OK.' : 'Self-check received: not OK. Check them in person now.');
      go(r.rec.verdict === 'ok' ? '#/pair' : `#/check/${r.rec.personId}`);
    } else if (d.kind === 'plan') {
      app.setPlan({ ...d.plan, editedAt: app.now() }); sheet(null); toast('Plan received from the website.'); go('#/plan');
    } else setErr('Not a Thin Air Buddy code (result or plan).');
  }
  return <><h2 style={{ marginTop: 0 }}>Scan a code</h2>
    {BD && !err && <video ref={video} className="vid" muted playsInline />}
    {err && <div className="warn">{err}</div>}
    <label className="fl">Or paste the code</label><textarea className="f" rows={2} value={text} onChange={e => setText(e.target.value)} placeholder="TAB1|R|… or TAB1|P|…" />
    <button className="btn" disabled={!text.trim()} onClick={() => handle(text)}>Use this code</button>
    <button className="btn ghost" onClick={() => sheet(null)}>Cancel</button></>;
}
