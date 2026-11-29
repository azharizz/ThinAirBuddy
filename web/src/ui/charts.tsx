// Altitude as a shape (PRODUCT.md §6.19): plan chart with the 3,000 m zone, 3-night mini chart, score history,
// and the track map: the real map (OpenStreetMap, ./RealMap) when available, else drawn from the GPS trail alone (the
// trail, signal spots and aid posts are enough to answer "how far down, and where is help" - focus rule §6.11).
import type { Place } from '../domain/engine';
import { isRest, type PlanDay, type Warn } from '../domain/plan';
import { signalSpots, type Night, type TrackPt } from '../domain/track';
import type { CheckRec } from '../features/app';
import { hhmm, scoreCol, useApp } from './kit';
import { areaAt, mapSource, onMapsChange } from '../features/maps';
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';

const localDay = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function PlanChart({ start, days, w, wide }: { start: number; days: PlanDay[]; w: (Warn | null)[]; wide?: boolean }) {
  const W = wide ? 400 : 300, Hh = wide ? 150 : 140, l = 26, r = 12, t = 18, b = 20, f = 8.8;
  const pts = [{ place: 'start', altM: start, start: true, visit: false } as PlanDay & { start?: boolean }, ...days];
  const known = pts.filter(p => p.altM).map(p => p.altM!);
  if (!known.length) return null;
  const lo = Math.max(0, Math.floor(Math.min(...known) / 1000) * 1000), hi = Math.ceil((Math.max(...known) + 500) / 1000) * 1000;
  const X = (i: number) => l + i * (W - l - r) / Math.max(pts.length - 1, 1), Y = (a: number) => t + (Hh - t - b) * (1 - (a - lo) / (hi - lo));
  const col = (d: PlanDay & { start?: boolean }, i: number) => d.start ? '#8a93a8' : d.visit ? '#8b6cf0' : w[i - 1]?.lvl === 'r' ? '#d23c2f' : w[i - 1]?.lvl === 'a' ? '#e8900c' : isRest(d) ? '#2f6fd6' : '#1f9d61';
  const seq = pts.map((p, i) => ({ p, i })).filter(o => o.p.altM && !o.p.visit);
  const line = seq.map((o, k) => `${k ? 'L' : 'M'}${X(o.i).toFixed(1)},${Y(o.p.altM!).toFixed(1)}`).join('');
  const grid = []; for (let a = lo; a <= hi; a += 1000) grid.push(a);
  return <>
    <svg viewBox={`0 0 ${W} ${Hh}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {hi > 3000 && <rect x={l} y={t - 6} width={W - l - r} height={Y(Math.max(3000, lo)) - t + 6} fill="#fff6e6" />}
      {3000 > lo && 3000 < hi && <line x1={l} x2={W - r} y1={Y(3000)} y2={Y(3000)} stroke="#f0c37a" strokeDasharray="4 3" />}
      {grid.map(a => <g key={a}><line x1={l} x2={W - r} y1={Y(a)} y2={Y(a)} stroke="#e8edf3" /><text x={l - 4} y={Y(a) + 3} fontSize={f - 1} textAnchor="end" fill="#8a93a8">{a / 1000}k</text></g>)}
      {seq.length > 0 && <><path d={`${line} L${X(seq[seq.length - 1].i)},${Hh - b} L${X(seq[0].i)},${Hh - b}Z`} fill="#27375a" opacity=".07" /><path d={line} fill="none" stroke="#27375a" strokeWidth="2.2" strokeLinejoin="round" /></>}
      {pts.map((d, i) => {
        const x = X(i), y = d.altM ? Y(d.altM) : Hh - b, c = col(d, i), bad = i > 0 && w[i - 1] && w[i - 1]!.lvl !== 'i';
        return <g key={i}>
          {d.visit && <line x1={x} x2={x} y1={y} y2={Hh - b} stroke="#8b6cf0" strokeDasharray="2 2" />}
          <circle cx={x} cy={y} r={bad ? 5.5 : 4.2} fill={d.altM ? c : '#fff'} stroke={d.altM ? '#fff' : '#d23c2f'} strokeWidth={d.altM ? 1.6 : 1.8} />
          <text x={i ? x : x + 5} y={y - 8} fontSize={f} fontWeight="800" textAnchor={i ? 'middle' : 'start'} fill={bad ? c : '#27375a'}>{d.altM ? (d.altM / 1000).toFixed(1) : '?'}</text>
          <text x={x} y={Hh - 7} fontSize={f - .8} textAnchor="middle" fill="#8a93a8">{i ? `D${i}` : 'start'}</text>
        </g>;
      })}
    </svg>
    <div className="cleg"><span><i style={{ background: '#1f9d61' }} />OK</span><span><i style={{ background: '#e8900c' }} />watch</span><span><i style={{ background: '#d23c2f' }} />breaks a rule</span><span><i style={{ background: '#2f6fd6' }} />rest day</span>{days.some(d => d.visit) && <span><i style={{ background: '#8b6cf0' }} />day visit</span>}</div>
    <div className="mut" style={{ fontSize: 10.5, marginTop: 2 }}><span style={{ display: 'inline-block', width: 10, height: 10, background: '#fff1dc', border: '1px solid #f0c37a', borderRadius: 3, verticalAlign: -1 }} /> above 3,000 m: sleep max +500 m higher per night · numbers = km where you sleep</div>
  </>;
}

/** Last nights' sleeping altitude (from the track) + tonight. */
export function NightsMini({ nights, tonight }: { nights: Night[]; tonight: number | null }) {
  const n = [...nights.slice(-2).map(x => ({ a: x.sleepAltM, l: x.date.slice(5).replace('-', '/') })), ...(tonight != null ? [{ a: tonight, l: 'tonight' }] : [])];
  if (!n.length) return null;
  const mx = Math.max(...n.map(x => x.a)) + 200, mn = Math.min(...n.map(x => x.a)) - 600;
  return <svg viewBox="0 -4 96 78" width="96" height="78">{n.map((x, i) => {
    const h = 8 + 40 * (x.a - mn) / (mx - mn), X = 6 + i * 31, last = i === n.length - 1, big = last && i > 0 && x.a - n[i - 1].a > 500;
    return <g key={i}><rect x={X} y={62 - h} width="22" height={h} rx="6" fill={big ? '#ffcf4a' : last ? '#ffffffd0' : '#ffffff55'} />
      <text x={X + 11} y={58 - h} fontSize="8.5" fontWeight="800" textAnchor="middle" fill="#fff">{(x.a / 1000).toFixed(1)}</text>
      <text x={X + 11} y="72" fontSize="7.5" textAnchor="middle" fill="#cfdaef">{x.l}</text></g>;
  })}</svg>;
}

export function HistChart({ checks }: { checks: CheckRec[] }) {
  const L = [...checks].sort((a, b) => a.at - b.at).slice(-8);
  if (!L.length) return null;
  return <div className="hist">{L.map(c => <div key={c.id}><b style={{ color: c.unscored ? 'var(--r-ink)' : 'var(--ink)', fontSize: 13 }}>{c.unscored ? '!' : c.total}</b><i style={{ height: c.unscored ? 60 : 6 + c.total * 4.5, background: c.unscored ? 'var(--r)' : scoreCol(c.total) }} title={c.unscored ? 'red flag: not scored' : undefined} />{hhmm(c.at)}<br />{c.altM ? `${c.altM.toLocaleString('en')} m` : ''}</div>)}</div>;
}

type MapOpts = { trail: TrackPt[]; help?: Place[]; plan?: { lat: number; lng: number; name: string }[]; down?: { target: { lat: number; lng: number; name: string | null } | null }; label?: (p: { lat: number; lng: number }) => string | null; lastOnly?: boolean };
/** Track map: your track (solid), the planned route (dashed), the way down (red, your track reversed), data-worked spots, aid posts. */
/** Track map: the real map (OpenStreetMap) when this area is saved on the phone or there is signal, else the drawn map. */
export function TrackMap(o: MapOpts) {
  const [app] = useApp();
  const [, tick] = useState(0);
  useEffect(() => onMapsChange(() => tick(x => x + 1)), []);
  const cur = o.trail[o.trail.length - 1], src = cur ? mapSource(cur, app.isOnline()) : null;
  const drawn = <DrawnMap {...o} />;
  if (!src) return <>{drawn}{cur && !o.lastOnly && <div className="mut" style={{ fontSize: 11, marginTop: 4 }}>Drawn map: no signal and no map saved for this area (save it on Wi-Fi: Plan → Ready for offline → Download map).</div>}</>;
  return <MapGuard fallback={drawn}><Suspense fallback={drawn}><RealMap {...o} source={src} /></Suspense>
    {!o.lastOnly && <div className="mut" style={{ fontSize: 11, marginTop: 4 }}>{src.kind === 'offline' || src.kind === 'ofm-offline' ? 'Map saved on this phone: works with no signal.' : 'Map from the internet: save it for no signal in Plan → Ready for offline.'}</div>}</MapGuard>;
}
const RealMap = lazy(() => import('./RealMap'));
/** No WebGL or a broken map file: show the drawn map instead (never a blank card). */
export class MapGuard extends Component<{ fallback: ReactNode; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() { return this.state.bad ? this.props.fallback : this.props.children; }
}

/** The app's own drawn map (no map data needed): works anywhere, with no signal. */
function DrawnMap({ trail, help = [], plan = [], down, label, lastOnly }: MapOpts) {
  const pts = trail.filter((_, i) => i % Math.max(1, Math.floor(trail.length / 400)) === 0 || i === trail.length - 1);
  const cur = trail[trail.length - 1];
  if (!cur) return <div className="mut" style={{ padding: 12, textAlign: 'center' }}>No GPS track yet. It records by itself on the way, no internet needed.</div>;
  const near = (p: { lat: number; lng: number }) => Math.abs(p.lat - cur.lat) < 0.15 && Math.abs(p.lng - cur.lng) < 0.15;
  const helpN = help.filter(near), planN = plan.filter(near), sig = signalSpots(trail).filter(near);
  const all = [...(lastOnly ? [cur] : pts.filter(near)), ...helpN, ...planN.slice(0, 3)];
  const la = all.map(p => p.lat), lo = all.map(p => p.lng);
  let [minLa, maxLa, minLo, maxLo] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
  const k = Math.cos(cur.lat * Math.PI / 180), padDeg = 0.006;
  let w = (maxLo - minLo) * k + padDeg * 2, h = maxLa - minLa + padDeg * 2;
  if (w < h * 1.5) w = h * 1.5; else h = w / 1.5;
  const cx = (minLo + maxLo) / 2, cy = (minLa + maxLa) / 2;
  const X = (p: { lng: number }) => 150 + ((p.lng - cx) * k / w) * 300, Y = (p: { lat: number }) => 100 - ((p.lat - cy) / h) * 200;
  const line = (a: { lat: number; lng: number }[]) => a.map(p => `${X(p).toFixed(1)},${Y(p).toFixed(1)}`).join(' ');
  let downPath: TrackPt[] = [];
  if (down?.target) { const j = [...trail].reverse().findIndex(p => Math.abs(p.lat - down.target!.lat) < 1e-4 && Math.abs(p.lng - down.target!.lng) < 1e-4); if (j >= 0) downPath = trail.slice(trail.length - 1 - j); }
  const labels: { x: number; y: number; t: string; kind: string }[] = [];
  const lab = (p: { lat: number; lng: number }, t: string | null, kind: string) => { if (!t) return; const x = X(p), y = Y(p) - 12; if (labels.some(q => Math.abs(q.x - x) < 62 && Math.abs(q.y - y) < 16)) return; labels.push({ x, y, t, kind }); };
  lab(cur, `${label?.(cur) ?? 'Here'}${cur.alt ? ` · ${Math.round(cur.alt).toLocaleString('en')} m` : ''}`, down ? 'down' : 'cur');
  if (down?.target) lab(down.target, `${down.target.name ?? 'Target'} · target altitude`, 'sig');
  if (!lastOnly) { sig.forEach(p => lab(p, `${label?.(p) ?? 'data'} · signal`, 'sig')); planN.slice(0, 2).forEach(p => lab(p, p.name, '')); }
  helpN.forEach(p => lab(p, p.type === 'clinic' ? p.name.replace(/ HRA aid post/, ' aid post') : p.name, 'aid'));
  const pill = (l: typeof labels[0]) => { const tw = l.t.length * 4.7 + 12, left = l.x + 7 + tw > 296, x0 = left ? l.x - tw - 7 : l.x + 7;
    const bg = ({ cur: '#27375a', sig: '#1f9d61', aid: '#d23c2f', down: '#d23c2f' } as Record<string, string>)[l.kind] ?? '#ffffff', fg = bg === '#ffffff' ? '#1d2742' : '#fff';
    return <g key={l.t + l.x}><rect x={x0} y={l.y - 7.5} width={tw} height="15" rx="7.5" fill={bg} stroke={bg === '#ffffff' ? '#d6dee8' : 'none'} strokeWidth=".7" /><text x={x0 + 6} y={l.y + 3} fontSize="8.6" fontWeight="800" fill={fg}>{l.t}</text></g>; };
  return <>
    <svg viewBox="0 0 300 200" style={{ width: '100%', borderRadius: 14, display: 'block' }}>
      <defs><linearGradient id="ter" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#f1f5ec" /><stop offset="1" stopColor="#dbe7d3" /></linearGradient></defs>
      <rect width="300" height="200" fill="url(#ter)" />
      {[1, 2, 3, 4, 5, 6].map(i => <ellipse key={i} cx="305" cy="-10" rx={i * 48} ry={i * 34} fill="none" stroke="#cbdac3" strokeWidth=".8" />)}
      <g transform="translate(16,18)"><circle r="9" fill="#ffffffcc" /><path d="M0,-6 L3.5,4 L0,2 L-3.5,4Z" fill="#27375a" /></g>
      {!lastOnly && planN.length > 0 && !down && <polyline points={line([cur, ...planN.slice(0, 2)])} fill="none" stroke="#8a97ab" strokeWidth="2.4" strokeDasharray="4 4" strokeLinecap="round" />}
      {!lastOnly && <><polyline points={line(pts.filter(near))} fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <polyline points={line(pts.filter(near))} fill="none" stroke="#27375a" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /></>}
      {downPath.length > 1 && <polyline points={line(downPath)} fill="none" stroke="#d23c2f" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 7" />}
      {!lastOnly && sig.map((p, i) => <g key={i} transform={`translate(${X(p)},${Y(p)})`}><circle r="6.5" fill="#1f9d61" stroke="#fff" strokeWidth="1.6" /><path d="M-2.6,2.4v-1.2M0,2.4v-3M2.6,2.4v-5" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" /></g>)}
      {helpN.map((p, i) => <g key={i} transform={`translate(${X(p)},${Y(p)})`}><rect x="-6.5" y="-6.5" width="13" height="13" rx="4" fill="#d23c2f" stroke="#fff" strokeWidth="1.5" /><path d="M0,-3.5v7M-3.5,0h7" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" /></g>)}
      <g transform={`translate(${X(cur)},${Y(cur)})`}><circle r="6" fill={down ? '#d23c2f' : '#2f6fd6'} opacity=".35"><animate attributeName="r" values="6;15" dur="1.8s" repeatCount="indefinite" /><animate attributeName="opacity" values=".45;0" dur="1.8s" repeatCount="indefinite" /></circle><circle r="6" fill={down ? '#d23c2f' : '#2f6fd6'} stroke="#fff" strokeWidth="2.2" /></g>
      {labels.map(pill)}
    </svg>
    {!lastOnly && <div className="mleg"><span><i style={{ background: '#27375a' }} />your track</span>{planN.length > 0 && !down && <span><i className="dash" />planned</span>}{down && <span><i style={{ background: '#d23c2f' }} />way down = way up, reversed</span>}<span><i className="sg" />data worked here</span><span><i className="ad" />aid post</span></div>}
  </>;
}

/** Altitude profile of the trail: the climb as a shape, nights marked, today's gain as a bracket, the descent target line. */
export function AltProfile({ trail, nights, gainToday, target }: { trail: TrackPt[]; nights: Night[]; gainToday: number | null; target?: number | null }) {
  const pts = trail.filter(p => p.alt != null);
  if (pts.length < 2) return null;
  const step = Math.max(1, Math.floor(pts.length / 80)), s = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  const W = 300, H = 104, l = 34, r = 24, t = 16, b = 20;
  const alts = s.map(p => p.alt!).concat(target != null ? [target] : []);
  const lo = Math.floor((Math.min(...alts) - 150) / 500) * 500, hi = Math.ceil((Math.max(...alts) + 150) / 500) * 500;
  const t0 = s[0].t, t1 = s[s.length - 1].t, X = (tt: number) => l + (tt - t0) / Math.max(1, t1 - t0) * (W - l - r), Y = (a: number) => t + (H - t - b) * (1 - (a - lo) / (hi - lo));
  const path = s.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.alt!).toFixed(1)}`).join('');
  const grid = []; for (let a = lo; a <= hi; a += 500) grid.push(a);
  const last = s[s.length - 1], lastNight = nights[nights.length - 1];
  return <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }}>
    <defs><linearGradient id="ar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2f6fd6" stopOpacity=".28" /><stop offset="1" stopColor="#2f6fd6" stopOpacity="0" /></linearGradient></defs>
    {grid.map(a => <g key={a}><line x1={l} x2={W - r} y1={Y(a)} y2={Y(a)} stroke="#e8edf3" /><text x={l - 5} y={Y(a) + 3} fontSize="8" textAnchor="end" fill="#8a93a8">{(a / 1000).toFixed(1)}k</text></g>)}
    <path d={`${path} L${X(last.t)},${H - b} L${X(s[0].t)},${H - b}Z`} fill="url(#ar)" />
    <path d={path} fill="none" stroke="#27375a" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
    {nights.slice(-3).map(n => { const p = s.find(q => localDay(q.t) === n.date && new Date(q.t).getHours() >= 22) ?? s.find(q => localDay(q.t) > n.date) ?? null; if (!p) return null;
      return <g key={n.date}><circle cx={X(p.t)} cy={Y(n.sleepAltM)} r="4.5" fill="#fff" stroke="#27375a" strokeWidth="2" /><text x={X(p.t)} y={Y(n.sleepAltM) - 8} fontSize="8.4" fontWeight="800" textAnchor="middle" fill="#27375a">{n.sleepAltM.toLocaleString('en')}</text><text x={X(p.t)} y={H - 6} fontSize="7.6" textAnchor="middle" fill="#8a93a8">{n.date.slice(5).replace('-', '/')}</text></g>; })}
    {gainToday != null && gainToday > 0 && lastNight && target == null && <g><path d={`M${W - r + 5},${Y(lastNight.sleepAltM)} h4 V${Y(last.alt!)} h-4`} fill="none" stroke="#e8900c" strokeWidth="1.6" /><rect x={W - r - 66} y={(Y(lastNight.sleepAltM) + Y(last.alt!)) / 2 - 7.5} width="58" height="15" rx="7.5" fill="#fff1dc" /><text x={W - r - 37} y={(Y(lastNight.sleepAltM) + Y(last.alt!)) / 2 + 3} fontSize="8.6" fontWeight="800" textAnchor="middle" fill="#9a5a00">+{gainToday} m</text></g>}
    {target != null && <><line x1={l} x2={W - r} y1={Y(target)} y2={Y(target)} stroke="#1f9d61" strokeWidth="1.4" strokeDasharray="4 3" /><text x={W - r} y={Y(target) + 12} fontSize="8" fontWeight="800" textAnchor="end" fill="#1f9d61">target · {target.toLocaleString('en')} m</text><circle cx={X(last.t)} cy={Y(last.alt!)} r="6" fill="#d23c2f" stroke="#fff" strokeWidth="2" /></>}
  </svg>;
}
