// ① PLAN (optional, never blocks Today; PRODUCT.md §6.9 F1/F3): pick a route (1 tap), type days by hand (no AI),
// or "Fill from text" (cloud with signal, Nano offline). The chart flags days that break the ascent rules.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { KINDS, lookupPlace, planWarnings, type Kind } from '../domain/plan';
import type { Lang } from '../domain/templates';
import { encodePlan } from '../features/pairing';
import { MapGuard, PlanChart } from './charts';
import type { GeoHit } from '../ports';
import { haversineM } from '../domain/engine';
import { lastForecastDate } from '../features/weather';
import { Av, Badge, go, Hd, Ic, Qr, sheet, toast, useApp, useGps, useSpeech } from './kit';
import { mapSource } from '../features/maps';
import { usePlanMap } from './MapSave';


export function Plan({ wide, focus }: { wide?: boolean; focus?: string }) {
  const [app, s] = useApp();
  const [sel, setSel] = useState<Kind | null>(null);
  const p = s.plan, kind: Kind = sel ?? p?.kind ?? 'A';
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
    if (!r.ok) toast(r.why === 'queued' || r.why === 'no_device' ? (app.isOnline() ? 'The cloud AI is not answering right now, and there is no on-device AI here: search the places or type the days.' : 'No signal and no on-device AI here: pick a route or type the days.') : 'Could not read that. Type the days instead.');
    else toast(`${r.source === 'cloud' ? 'Cloud AI' : 'On-device AI'} filled the days. ${r.unknown ? `${r.unknown} place(s) without a known altitude: type it in.` : 'Altitudes from the offline list.'}${r.source === 'device' ? ' With signal, the cloud re-checks the plan by itself.' : ''}`);
  }
  async function fillPhoto(f: File) {
    setBusy(true);
    const img = await shrink(f).catch(() => null);
    const r = img ? await app.fillPlan('', img) : { ok: false, why: 'image', unknown: 0 };
    setBusy(false);
    if (!r.ok) toast(r.why === 'queued' ? 'Reading a photo needs signal. Type or say the days instead.' : r.why === 'empty' ? 'No itinerary found in that photo. Try a sharper one, or type the days.' : 'Could not read that photo. Type the days instead.');
    else toast(`Cloud AI read the photo: ${r.n ?? 'the'} days filled. Check them: ${r.unknown ? `${r.unknown} place(s) need an altitude.` : 'altitudes from the offline list.'}`);
  }
  const src = (d: { src: string }) => d.src === 'ai_device' ? <Badge source="device" short={!wide} /> : d.src === 'ai_cloud' ? <Badge source="cloud" short={!wide} /> : <Badge source={['route', 'lookup', 'map', 'gps'].includes(d.src) ? d.src : 'manual'} />;
  const editor = <>
    <div className="seg">{(Object.keys(KINDS) as Kind[]).map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setSel(k)}><span className="e"><Ic n={KINDS[k].icon} s={20} /></span>{KINDS[k].label}</button>)}</div>
    <div className="mut" style={{ fontSize: 12, margin: '2px 2px 6px' }}>{KINDS[kind].hint}</div>
    <div className="chips">{KINDS[kind].routes.map(n => <button key={n} className={p?.route === n ? 'on' : ''} onClick={() => app.pickRoute(n)}>{n}</button>)}</div>
    {p && <div className="card" style={{ padding: '10px 10px 8px' }}><PlanChart start={p.start.altM} days={p.days} w={w} wide={wide} />
      <div className="grid-2" style={{ marginTop: 6 }}>
        <div><label className="fl">Start place (the night before day 1)</label><PlaceField className="f" value={p.start.place} placeholder="e.g. Lukla" near={() => app.nearFor('start')} onText={v => { const g = lookupPlace(v); app.setStart({ place: v, altM: g?.altM ?? p.start.altM }); }} onPick={h => app.pickPlace('start', h)} aria="Start place" />
          {p.start.place.trim() && !lookupPlace(p.start.place) && <div className="wtxt a" style={{ fontSize: 11, marginTop: 3 }}>Unknown here: {online ? 'pick a match from the list, or ' : ''}check the start altitude yourself.</div>}</div>
        <div><label className="fl">Start altitude (m)</label><input className="f" type="number" value={p.start.altM} onChange={e => app.setStart({ ...p.start, altM: parseInt(e.target.value) || 0 })} /></div>
        <div><label className="fl">First night (start date)</label><input className="f" type="date" value={p.startDate ?? ''} onChange={e => app.setStartDate(e.target.value || null)} /></div>
        <div className="mut" style={{ fontSize: 11, alignSelf: 'end', paddingBottom: 8 }}>Known places fill their altitude by themselves.</div>
      </div>
      <div className="mut" style={{ fontSize: 11, marginTop: 4 }}>The start date tells followers where you should be each night ("overdue" after {app.rules.followers.overdueHours} h of silence).</div>
    </div>}
    <div className="card" style={{ padding: '6px 8px 8px' }}><table className="pe"><tbody>{(p?.days ?? []).map((d, i) => <FragmentRow key={i}>
      <tr><td className="mut">D{i + 1}</td>
        <td><PlaceField value={d.place} near={() => app.nearFor(i)} onText={v => app.editDay(i, { place: v })} onPick={h => app.pickPlace(i, h)} aria={`Day ${i + 1} place`} /></td>
        <td><input className={`alt ${d.altM ? '' : 'need'}`} value={d.altM ?? ''} placeholder="m?" inputMode="numeric" onChange={e => app.editDay(i, { altM: parseInt(e.target.value) || null })} aria-label={`Day ${i + 1} sleeping altitude`} /></td>
        <td><DayWx i={i} /><button className="pinb" title={d.lat != null ? 'Has a map position: arrival and weather work for this place. Tap to change it.' : 'No map position: arrival is detected by time only, no weather. Tap to pick it on the map.'} style={{ color: d.lat != null ? 'var(--g-ink)' : '#8a93a6' }} onClick={() => pickOnMap(app, i)}><Ic n="pin" s={13} w={2.4} />{d.lat == null && <span>pick</span>}</button>{src(d)}</td>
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
      <label className={`btn sm ghost ${!online || busy ? 'dis' : ''}`} title={online ? 'A photo of a printed or handwritten itinerary' : 'Reading a photo needs signal (cloud AI)'}>
        <Ic n="camera" s={14} /> Photo<input type="file" accept="image/*" capture="environment" hidden disabled={!online || busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void fillPhoto(f); }} /></label>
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
  const [name, setName] = useState(''), [age, setAge] = useState(''), [lang, setLang] = useState<Lang>('en'), [meds, setMeds] = useState(''), [device, setDevice] = useState<'none' | 'companion' | 'this'>(s.people.some(p => p.device === 'this') ? 'none' : 'this'); // the first person is usually the one holding this phone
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
  const st = s.deviceStatus, gps = useGps(app);
  const m = usePlanMap(), online = app.isOnline(), busyMap = m.parts.some(x => x.pct != null);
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
      {!m.none ? <span className={`chipx ${m.allSaved ? 'g' : 'a'}`}><Ic n="map" s={12} /> Map: {m.allSaved ? 'saved on this phone' : busyMap ? 'downloading' : m.parts.some(x => x.saved) ? 'partly saved' : 'not saved'}</span>
        : s.plan && <span className="chipx"><Ic n="map" s={12} /> Map: give the places a position first</span>}
      <span className={`chipx ${gps.perm === 'granted' ? 'g' : gps.perm === 'denied' ? 'r' : 'a'}`}><Ic n="pin" s={12} /> GPS: {gps.perm === 'granted' ? (s.pos ? (s.pos.alt != null ? 'on · altitude measured' : 'on · no altitude here, uses the plan') : 'allowed') : gps.perm === 'denied' ? 'blocked' : gps.perm === 'none' ? 'not on this device' : 'not allowed yet'}</span>
    </div>
    {m.parts.map(x => <div className="row" key={x.id} style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
      <span className="grow mut" style={{ fontSize: 12 }}><b style={{ color: 'var(--ink)' }}>{x.label}</b> · {x.size}{m.source === 'ofm' ? ' · OpenFreeMap' : ''}{x.saved ? ' · saved' : ''}</span>
      {x.saved ? <button className="btn sm ghost" style={{ margin: 0 }} onClick={x.remove}><Ic n="trash" s={14} /> Remove</button>
        : <button className="btn sm" style={{ margin: 0 }} disabled={!online || busyMap} onClick={x.save}>{x.pct != null ? <><span className="spin" /> {x.pct}%</> : <><Ic n="map" s={14} /> Download map</>}</button>}</div>)}
    {gps.perm === 'prompt' && <button className="btn sm" onClick={gps.ask}><Ic n="pin" s={14} /> Allow location</button>}
    {gps.perm === 'denied' && <div className="mut" style={{ marginTop: 4 }}>Location is blocked: allow it in the browser's site settings. The app still works from the plan.</div>}
    {!ok && st !== 'no_api' && st !== 'unavailable' && app.adapters.prepareDevice && <button className="btn sm" disabled={busy} onClick={prepare}>{busy ? <span className="spin" /> : <Ic n="chip" s={14} />} Download Gemini Nano</button>}
    {(st === 'no_api' || st === 'unavailable') && <div className="mut" style={{ marginTop: 4 }}>No on-device model here (Chrome desktop with Gemini Nano, or a Pixel 10/11 / Galaxy S26+). Checks use the 4-question tap form: same score, no AI, never a silent cloud call.</div>}
  </div>;
}

function Erase() {
  const [app] = useApp();
  return <button className="btn sm ghost" onClick={() => { app.reset(); toast('Everything on this device was erased.'); go('#/today'); }}><Ic n="reset" s={14} /> Erase this device</button>;
}

/** Pick a plan day's position on the real map (needs signal, or the area saved). Tap = set; arrival and weather then work there. */
function pickOnMap(app: ReturnType<typeof useApp>[0], i: number) {
  const p = app.get().plan!, d = p.days[i];
  const near = [...p.days.slice(0, i).reverse(), ...p.days.slice(i + 1)].find(x => x.lat != null && x.lng != null);
  const center = d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : near ? { lat: near.lat!, lng: near.lng! } : app.usablePos() ?? { lat: 28, lng: 86 };
  // With signal: OpenStreetMap's own map, which has place names to find the spot by; offline: the saved area (no names).
  const src = app.isOnline() ? { kind: 'osm' as const } : mapSource(center, false);
  let at: { lat: number; lng: number } | null = d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : null;
  sheet(<div><Hd n="pin" c="t-plan" title={`Where is ${d.place || `day ${i + 1}`}?`} sub="tap the map where you sleep · © OpenStreetMap" />
    {src ? <MapGuard fallback={<div className="mut">This browser can't show the map.</div>}><Suspense fallback={<div className="mut">Loading the map…</div>}>
      <RealMapLazy source={src} trail={[]} height={320} pick={{ at, center, onPick: q => { at = q; } }} /></Suspense></MapGuard>
      : <div className="mut">The map needs signal (or this area saved). You can still type the altitude; the position can wait.</div>}
    <div className="row" style={{ gap: 6, marginTop: 8 }}>
      <button className="btn sm" disabled={!src} onClick={() => { if (at) { const q = at; void app.setDayPosition(i, q.lat, q.lng).then(alt => toast(alt != null ? `Position set. Altitude from the map: ${alt.toLocaleString('en')} m. Check it.` : `Position set for ${d.place || `day ${i + 1}`}.`)); } sheet(null); }}><Ic n="ok" s={14} /> Use this spot</button>
      {d.lat != null && <button className="btn sm ghost" onClick={() => { app.editDay(i, { lat: null, lng: null }); sheet(null); }}>Clear position</button>}
      <button className="btn sm ghost" onClick={() => sheet(null)}>Cancel</button></div></div>);
}
const RealMapLazy = lazy(() => import('./RealMap'));

/** A photo, made smaller on the phone first (max 1600 px, JPEG): fast to send, still readable. */
async function shrink(f: File): Promise<{ mime: string; data: string }> {
  const bmp = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return { mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] };
}

/** A place name with live matches (with signal): "Huaraz · Ancash, Peru · 3,051 m". Picking one fills name, position and
 *  altitude together; typing freely still works, and names this phone already knows fill offline. */
function PlaceField({ value, onText, onPick, near, aria, className, placeholder }: {
  value: string; onText: (v: string) => void; onPick: (h: GeoHit) => void; near: () => { lat: number; lng: number } | null; aria: string; className?: string; placeholder?: string;
}) {
  const [app] = useApp();
  const [hits, setHits] = useState<GeoHit[]>([]), [busy, setBusy] = useState(false), [open, setOpen] = useState(false), [from, setFrom] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    const q = value.replace(/\s*\(.*\)/, '').trim();
    if (!open || q.length < 3 || !app.isOnline()) { setHits([]); return; }
    let gone = false;
    const t = setTimeout(async () => { setBusy(true); const n = near(); const r = await app.findPlaces(q, n); if (!gone) { setFrom(n); setHits(r.slice(0, 6)); setBusy(false); } }, 450);
    return () => { gone = true; clearTimeout(t); };
  }, [value, open]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="plf">
    <input className={className} value={value} placeholder={placeholder} aria-label={aria} autoComplete="off" onChange={e => { onText(e.target.value); setOpen(true); }}
      onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }} />
    {open && (hits.length > 0 || busy) && <div className="plf-list" role="listbox">
      {busy && !hits.length ? <div className="mut" style={{ padding: '6px 8px' }}>Searching places…</div>
        : hits.map(h => <button key={`${h.lat},${h.lng}`} role="option" onMouseDown={e => { e.preventDefault(); onPick(h); setOpen(false); setHits([]); }}>
          <b>{h.name}</b>{h.altM != null ? ` · ${h.altM.toLocaleString('en')} m` : ''}<div className="mut" style={{ fontSize: 11.5 }}>{h.region}{from ? ` · ${Math.round(haversineM(h, from) / 1000).toLocaleString('en')} km from the trip` : ''}</div></button>)}
      <div className="plf-src">Places: GeoNames via Open-Meteo · altitude from the elevation grid</div></div>}
  </span>;
}

/** A planned night's forecast low (Open-Meteo, 16 days ahead), its change since the earlier forecast, or when it will come. */
function DayWx({ i }: { i: number }) {
  const [app, s] = useApp();
  const p = s.plan; if (!p?.startDate || !p.days[i] || p.days[i].lat == null) return null;
  const n = app.dayWx(i);
  if (n) return <span className={`dwx ${n.prevC != null ? (n.lowC < n.prevC ? 'cold' : 'warm') : ''}`} title={n.prevC != null ? `earlier forecast ${n.prevC} °C` : 'night low, forecast'}>{n.lowC}°{n.prevC != null && (n.lowC < n.prevC ? '↓' : '↑')}</span>;
  const d = new Date(p.startDate + 'T12:00:00'); d.setDate(d.getDate() + i);
  const last = lastForecastDate(s.weather), date = d.toLocaleDateString('en-CA');
  if (!last || date <= last || date < new Date(app.now()).toLocaleDateString('en-CA')) return null;
  const from = new Date(d); from.setDate(from.getDate() - 15);
  return <span className="dwx later" title="night low forecast comes 16 days ahead">from {from.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>;
}
