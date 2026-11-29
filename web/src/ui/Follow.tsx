// W2 FOLLOW (F11, web): read-only page for family and the agency. Shows only what the phone synced: person codes
// (or first names if allowed), scores, last position, evacuation requests, a cloud summary in the follower's language,
// the trip review and (agency) the auto-drafted incident record to approve. "Overdue" is computed here, in the browser.
import * as sim from '../features/sim';
import { FLAG_LABEL, FLAG_LABEL_ES } from '../domain/templates';
import { useEffect, useState } from 'react';
import type { Lang } from '../domain/templates';
import { newId } from '../features/app';
import { TrackMap } from './charts';
import { Badge, Hd, hhmm, hm, Ic, Tile, useApp } from './kit';

type Doc = Record<string, any>;
type Viewer = { id: string; role: 'family' | 'agency'; lang: Lang };
const T = {
  en: { evac: 'Evacuation request', over: (h: number) => `Overdue: no update for ${h} h`, overSub: 'Call the lodge or start your search procedure.', quiet: 'Quiet: no signal up there (normal)', fine: 'All fine at the last update',
    last: 'Last update', alert: (h: number) => `Alert only after ${h} h.`, summary: 'Summary', waiting: 'waiting for signal', never: 'Never shown here: medicines, their own words, the raw GPS trail.' },
  es: { evac: 'Solicitud de evacuación', over: (h: number) => `Atrasado: sin noticias desde hace ${h} h`, overSub: 'Llama al albergue o activa el procedimiento de búsqueda.', quiet: 'Tranquilo: no hay señal allá arriba (normal)', fine: 'Todo bien en la última actualización',
    last: 'Última actualización', alert: (h: number) => `Alerta solo después de ${h} h.`, summary: 'Resumen', waiting: 'esperando señal', never: 'Nunca se muestran aquí: medicamentos, sus propias palabras ni el recorrido GPS.' },
};

/** Time of an update; older than today's -> with the weekday, so "11:20" never reads as today. */
const when = (t: number) => new Date(t).toDateString() === new Date(sim.simNow()).toDateString() ? hhmm(t) : `${new Date(t).toLocaleDateString('en-GB', { weekday: 'short' })} ${hhmm(t)}`;

export function Follow({ tripId }: { tripId: string }) {
  const [app] = useApp();
  const key = `viewer:${tripId}`;
  const [viewer, setViewer] = useState<Viewer | null>(() => app.adapters.storage.load<Viewer>(key) ?? null);
  const [d, setD] = useState<{ trip: Doc | null; checks: Doc[]; evac: Doc[]; events: Doc[]; summary: Doc | null; reviews: Doc[]; report: Doc | null; at: number; err: string }>({ trip: null, checks: [], evac: [], events: [], summary: null, reviews: [], report: null, at: 0, err: '' });
  useEffect(() => {
    if (!viewer) return;
    const sync = app.adapters.sync, b = `trips/${tripId}`;
    void sync.put(`${b}/followers/${viewer.id}`, { role: viewer.role, lang: viewer.lang, at: app.now() }).catch(() => {});
    const load = async () => {
      try {
        const [trip, checks, evac, events, summary, reviews, report] = await Promise.all([sync.get(b), sync.list(`${b}/checks`), sync.list(`${b}/evac`), sync.list(`${b}/events`), sync.get(`${b}/summaries/${viewer.lang}`), sync.list(`${b}/reviews`), sync.get(`${b}/report/current`)]);
        setD({ trip, checks: checks.sort((x: Doc, y: Doc) => y.time - x.time), evac: evac.sort((x: Doc, y: Doc) => y.createdAt - x.createdAt), events: events.sort((x: Doc, y: Doc) => x.at - y.at), summary, reviews, report, at: app.now(), err: '' });
      } catch (e) { setD(x => ({ ...x, err: String(e) })); }
    };
    void load(); const t = setInterval(load, 10_000); return () => clearInterval(t);
  }, [tripId, viewer?.id]);
  if (!viewer) return <div className="card" style={{ maxWidth: 560, margin: '20px auto' }}><Hd n="eye" c="t-cloud" title="Follow this trip" sub="read-only · updates arrive when the phone finds signal" />
    <div className="mut" style={{ marginBottom: 8 }}>Who is following? This sets the language of the summary.</div>
    {([['family', 'es', 'Family · español'], ['family', 'en', 'Family · English'], ['agency', 'en', 'Agency office · English']] as const).map(([role, lang, l]) =>
      <button key={l} className="btn ghost" onClick={() => { const v = { id: newId(), role, lang }; app.adapters.storage.save(key, v); setViewer(v); }}>{l}</button>)}</div>;
  const t = T[viewer.lang], es = viewer.lang === 'es', overdueH = app.rules.followers.overdueHours;
  const last = d.trip?.lastSeen as Doc | undefined, since = last?.at ? (app.now() - last.at) / 3_600_000 : null;
  const open = d.evac.find(e => e.status === 'open');
  const people: Doc[] = d.trip?.people ?? [];
  const latestBy = new Map<string, Doc>(); for (const c of d.checks) if (!latestBy.has(c.personCode)) latestBy.set(c.personCode, c);
  const evacBy = new Map<string, Doc>(); for (const e of d.evac) if (!evacBy.has(e.personCode)) evacBy.set(e.personCode, e);
  const name = (code: string) => people.find(p => p.code === code)?.name ?? code;
  const exp = (d.trip?.expected as Doc[] | undefined)?.find(x => x.date === new Date().toISOString().slice(0, 10));
  const banner = <>{open && <div className="banner evac"><Tile n="alert" c="" /><div className="grow"><div className="ti">{t.evac} · {name(open.personCode)}</div>
      <div className="su">{open.total != null ? `score ${open.total}/12 · ` : ''}{(open.redFlags ?? []).map((f: string) => (es ? FLAG_LABEL_ES : FLAG_LABEL)[f] ?? f).join(', ') || (es ? 'empeorando' : 'getting worse')} · {open.altM ? `${open.altM.toLocaleString('en')} m · ` : ''}{open.place ?? ''} {when(open.createdAt)}</div></div>
      {viewer.role === 'agency' && d.report?.status === 'draft' && <a className="btn sm" style={{ background: '#fff', color: 'var(--r)' }} href="#report" onClick={e => { e.preventDefault(); document.getElementById('report')?.scrollIntoView({ behavior: 'smooth' }); }}><Ic n="file" s={14} /> Review draft report</a>}
      {viewer.role === 'agency' && d.report?.status === 'approved' && <span className="chipx" style={{ background: '#00000030', color: '#fff' }}><Ic n="ok" s={12} w={3} /> report approved</span>}</div>}
    {since != null && since > overdueH ? <div className="banner over"><Tile n="clock" c="" /><div><div className="ti">{t.over(Math.round(since))}</div><div className="su">{t.overSub}{exp ? ` ${es ? 'Plan de hoy' : "Today's plan"}: ${exp.place}.` : ''}</div></div></div>
    : !open && <div className={`banner ${since == null || since > 6 ? 'quiet' : 'ok'}`}><Tile n={since == null || since > 6 ? 'moon' : 'ok'} c="" /><div><div className="ti">{since == null ? (es ? 'Esperando la primera actualización' : 'Waiting for the first update') : since > 6 ? t.quiet : t.fine}</div>
      <div className="su">{last?.at ? <>{t.last} <b>{hm((app.now() - last.at) / 60_000)}</b> {es ? 'atrás' : 'ago'}{last.place ? ` · ${last.place}` : ''}{typeof last.lowC === 'number' ? ` · ${es ? 'esta noche' : 'tonight'} ${last.lowC} °C` : ''}. </> : ''}{t.alert(overdueH)}</div></div></div>}</>;
  const codes = [...new Set([...people.map(p => p.code), ...latestBy.keys()])];
  return <>
    <div className="row" style={{ marginBottom: 10 }}><Tile n="mountain" c="t-plan" /><div><h2 style={{ margin: 0 }}>{d.trip?.routeName === 'Own plan' && es ? 'Plan propio' : d.trip?.routeName ?? (es ? 'Viaje' : 'Trip')}{d.trip?.groupCode ? ` · ${d.trip.groupCode}` : ''}</h2>
      <div className="mut">{d.trip?.startDate ? `${es ? 'desde' : 'from'} ${d.trip.startDate}` : ''} · {es ? 'actualizado' : 'refreshed'} {d.at ? when(d.at) : '…'}</div></div></div>
    {d.err && <div className="warn">{d.err}</div>}
    {banner}
    <div className="grid2">
      <div><div style={{ display: 'grid', gap: 8, marginBottom: 10 }}>{codes.map(code => { const c = latestBy.get(code), e = evacBy.get(code), v = e?.status === 'open' ? 'go_down' : c?.verdict ?? 'none';
        return <div className="pcard" key={code}><span className={`av ${v}`} style={{ width: 40, height: 40, background: '#3b5b86', fontSize: 17 }}>{String(name(code))[0]}</span><div className="grow"><b>{name(code)}</b><div className="mut">{c ? `${when(c.time)} · ${c.altM ? `${c.altM.toLocaleString('en')} m` : ''}${c.by === 'companion' ? (es ? ' · autochequeo' : ' · self-check') : ''}` : (es ? 'sin chequeos todavía' : 'no check received yet')}</div></div>
          {c ? <div className="sc" style={{ color: { go_down: 'var(--r)', no_higher: 'var(--a-ink)', ok: 'var(--g-ink)', none: 'var(--mut)' }[v as 'ok'] }}>{c.lls ? <>{c.lls.total}<small>{es ? 'puntos /12' : 'score /12'}</small></> : <small>{es ? 'señal de alarma' : 'red flag'}</small>}</div> : null}</div>; })}</div>
        <div className="card flat" style={{ fontSize: 12 }}><b>Score</b> = {es ? 'puntuación de mal de altura Lake Louise, 0–12 (3+ con dolor de cabeza = mal de altura).' : 'Lake Louise altitude-sickness score, 0–12 (3+ with a headache = altitude sickness, 10+ severe).'}{codes.some(k => name(k) === k) && <><br />{es ? 'P1, P2… = personas del grupo (el guía no comparte los nombres).' : 'P1, P2… = people in the group (the guide keeps names private).'}</>}<br /><b>{t.never}</b></div></div>
      <div className="card"><Hd n="nav" c="t-gps" title={es ? 'Última posición' : 'Last position'} sub={es ? 'no el recorrido' : 'not the trail'} />
        {last?.lat != null ? <TrackMap trail={[{ lat: last.lat, lng: last.lng, alt: last.altM ?? null, t: last.at }]} help={app.help()} lastOnly label={() => last.place ?? null} /> : <div className="mut">{es ? 'Sin posición todavía.' : 'No position yet.'}</div>}
        <div className="legend">{es ? 'Solo el último punto. El recorrido se queda en el teléfono.' : 'Followers get the last point only. The trail stays on the phone.'}</div>
        {d.trip?.oxygen?.inUse && <div className="mut" style={{ marginTop: 6 }}><Ic n="oxy" s={13} /> {es ? 'Oxígeno en uso' : 'Oxygen in use'}: ~{hm(d.trip.oxygen.minutesLeft)} {es ? 'restantes (estimado)' : 'left (estimate)'}</div>}
        {d.trip?.descent && <div className="mut" style={{ marginTop: 4 }}><Ic n="down" s={13} /> {es ? 'Bajando hacia' : 'Descending toward'} {d.trip.descent.targetName ?? `${d.trip.descent.targetAltM} m`} {es ? 'desde' : 'since'} {when(d.trip.descent.startedAt)}</div>}
      </div>
    </div>
    {d.summary && <div className="card"><Hd n="cloud" c="t-cloud" title={t.summary} sub={es ? 'en español, escrito por IA en la nube' : 'written by cloud AI'} right={<Badge source="cloud" />} /><div style={{ fontSize: 14 }}>{d.summary.text}</div><div className="mut" style={{ marginTop: 4 }}>{when(d.summary.at)}</div></div>}
    {d.reviews.map(r => <div className="card" key={r.id}><Hd n="clock" c="t-cloud" title={`${es ? 'Resumen del viaje' : 'Trip review'} · ${name(String(r.id))}`} sub={es ? 'lee todos los chequeos · solo información' : 'reads every check · insight only'} right={<Badge source="cloud" />} />
      {Array.isArray(r.scores) && <div className="hist">{r.scores.map((x: Doc, i: number) => <div key={i}><b style={{ color: 'var(--ink)', fontSize: 13 }}>{x.total}</b><i style={{ height: 6 + x.total * 4.5, background: x.total >= 10 ? 'var(--r)' : x.total >= 3 ? 'var(--a)' : 'var(--g)' }} />{when(x.at)}</div>)}</div>}
      <div style={{ fontSize: 13 }}>{r.text}</div><div className="mut">{es ? 'Las reglas fijas tomaron cada decisión.' : 'The fixed rules made every decision.'}</div></div>)}
    {d.events.length > 0 && <div className="card"><Hd n="mic" c="t-log" title={es ? 'Cronología del incidente' : 'Incident timeline'} sub={es ? 'los medicamentos se quedan en el teléfono' : 'medicine entries stay on the phone'} />
      {d.events.map(e => <div className="ev" key={e.id}><b>{when(e.at)}</b><span>{e.type} · {e.detail}</span></div>)}</div>}
    {viewer.role === 'agency' && d.report && <div className="card" id="report"><Hd n="file" c="t-down" title="Incident record" sub={d.report.status === 'draft' ? 'drafted automatically when the evacuation arrived · facts from the phone records' : `approved by the agency at ${when(d.report.approvedAt)}`} right={d.report.status === 'draft' ? <Badge source={d.report.source === 'cloud' ? 'cloud' : 'code'} /> : <span className="badge code">approved</span>} />
      <div style={{ fontSize: 13 }}><b>{d.report.summary}</b></div>
      <div style={{ fontSize: 12.5, marginTop: 6 }}>{(d.report.lines ?? []).map((l: string, i: number) => <div key={i} className="ev"><span>{l}</span></div>)}</div>
      <div className="mut" style={{ marginTop: 6 }}>For the clinic, insurer and Nepal's rescue-documentation rules. An honest record, not a fraud-proof one.</div>
      {d.report.status === 'draft' && <div style={{ marginTop: 8 }}><button className="btn sm g" onClick={async () => { await app.adapters.sync.put(`trips/${tripId}/report/current`, { status: 'approved', approvedAt: app.now() }); setD(x => ({ ...x, report: { ...x.report, status: 'approved', approvedAt: app.now() } })); }}><Ic n="ok" s={14} w={3} /> Approve &amp; share with clinic / insurer</button>
        <div className="mut" style={{ marginTop: 4 }}>Nothing is shared until a person at the agency approves it.</div></div>}</div>}
    <div className="disc">{es ? 'Solo lectura. Los datos llegan cuando el teléfono encuentra señal.' : 'Followers read only. Data arrives only when the phone finds signal.'}</div>
  </>;
}
