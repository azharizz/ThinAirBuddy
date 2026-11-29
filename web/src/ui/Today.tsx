// ② TODAY (home, PRODUCT.md §6.9, §6.15): where you are, tonight's sleeping altitude vs the rule, one Next button,
// then the day as a story (done -> NOW -> next), each step with a one-line why. Built from code only.
import { useEffect, useRef, useState } from 'react';
import { planWarnings } from '../domain/plan';
import { placeName } from '../domain/track';
import { dueNow, nextAction, timeline, tomorrow } from '../features/today';
import { changeText, nightAt } from '../features/weather';
import { AltProfile, NightsMini, TrackMap } from './charts';
import { ago, Av, Badge, go, hhmm, hm, Hd, Ic, km, scoreText, Spark, Tile, toast, totals, useApp, useGps } from './kit';
import { Mascot } from './Mascot';
import { areaFor, downloadArea, isSaved, onMapsChange } from '../features/maps';
import { lookupPlace } from '../domain/plan';

export function Today({ focus }: { focus?: string }) {
  const [app, s] = useApp();
  const f = app.facts(), nx = nextAction(app), steps = timeline(app), tm = tomorrow(app), due = dueNow(app), ox = app.oxy();
  const place = app.placeHere(), alt = f.curAltM ?? app.altNow(), t = app.tempNow(), wx = app.tonightWx(), wxChange = changeText(wx);
  const tmWx = tm.place && s.plan?.startDate ? nightAt(s.weather, tm.place, new Date(app.now() + 86_400_000).toLocaleDateString('en-CA')) : null;
  const sugRef = useRef<HTMLDivElement>(null), gps = useGps(app);
  useEffect(() => { if (focus === 'plan-change') sugRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [focus]);
  const tile: Record<string, [string, string]> = { morning: ['check', 't-check'], walk: ['nav', 't-gps'], evening: ['users', 't-check'], night: ['moon', 't-night'], tomorrow: ['cal', 't-plan'] };
  const pw = s.plan ? planWarnings(s.plan.days, s.plan.start.altM, app.rules) : [];
  const ti = app.planTodayIndex();
  const nextWarn = ti != null ? pw[ti + 1] : null;
  const person = (p: typeof s.people[0]) => {
    const c = app.latest(p.id), d = due.find(x => x.person?.id === p.id);
    return <div className="person" key={p.id} onClick={() => go(`#/check/${p.id}`)}>
      <Av p={p} v={c?.verdict} s={38} />
      <span className="grow"><b>{p.name}</b> {p.age && <span className="mut">{p.age}</span>} {p.device === 'companion' && p.paired && <span className="dv2 ok"><Ic n="phone" s={10} w={2.6} /> own phone · paired</span>}
        <div className="mut">{d?.kind === 'in_person' ? <span className="a"><b>Self-check {c?.total}/12: check in person</b></span>
          : d ? <><b style={{ color: 'var(--cloud)' }}>Due now</b>{c ? ` · last ${hhmm(c.at)}` : ''}</>
          : c?.verdict === 'go_down' ? <span className="r"><b>Going down</b> · {hhmm(c.at)}</span>
          : c?.verdict === 'no_higher' ? <span className="a"><b>Don't go higher</b>{p.nextCheckAt ? ` · re-check ${hhmm(p.nextCheckAt)}` : ''} · {scoreText(c)}</span>
          : c ? <><span className="gr"><Ic n="ok" s={11} w={3} /></span> OK · checked {hhmm(c.at)} · {scoreText(c)}</> : 'no check yet'}
          <Spark totals={totals(app.checksOf(p.id).reverse())} /></div></span>
      <Ic n="chev" s={18} />
    </div>;
  };
  return <>
    <div className="hero">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="grow"><div className="k"><Ic n="pin" s={12} w={2.6} /> You're at</div><div className="place">{place ?? (s.trail.length ? 'Unknown place' : gps.perm === 'denied' || gps.perm === 'none' ? 'Location off' : 'Waiting for GPS')}</div>
          <div className="alt">{alt != null ? km(alt) : '—'}<span className="u">m</span></div></div>
        {f.nights.length > 0 && <div className="nights"><div className="k" style={{ textAlign: 'right' }}>Sleeping alt. · km</div><NightsMini nights={f.nights} tonight={f.arrivedAt ? f.curAltM : null} /></div>}
      </div>
      <div style={{ color: '#dbe6f5', fontSize: 12, marginTop: 2 }}>
        {f.gainTodayM != null && f.arrivedAt ? <>Tonight you sleep <b style={{ color: '#fff' }}>{f.gainTodayM >= 0 ? `${f.gainTodayM.toLocaleString('en')} m higher` : `${(-f.gainTodayM).toLocaleString('en')} m lower`}</b> than last night{f.gainTodayM > app.rules.plan.maxSleepGainM && (f.curAltM ?? 0) > app.rules.plan.ruleAboveM ? ` (rule: max ${app.rules.plan.maxSleepGainM} m).` : '.'}</>
          : s.trail.length ? 'GPS records your way and the signal along it, with no internet.' : gps.perm === 'denied' ? 'Location is blocked: allow it in the browser\'s site settings. Until then the app uses your plan.' : 'Location is used on this device only. Allow it so the app can learn your sleeping altitude.'}
      </div>
      {!s.trail.length && gps.perm === 'prompt' && <button className="btn sm" style={{ marginTop: 6 }} onClick={gps.ask}><Ic n="pin" s={14} /> Allow location</button>}
      <div className="chips"><span className="chipx"><Ic n="signal" s={12} w={2.6} /> GPS · no internet</span>{wx && <span className={`chipx ${wx.stale ? 'stale' : ''}`} title={wx.sim ? 'simulated' : `forecast from ${ago(wx.savedAt, app.now())}`}><Ic n="thermo" s={12} w={2.6} /> {wx.lowC} °C tonight{!wx.sim && <span style={{ opacity: .75, fontWeight: 600 }}> · {ago(wx.savedAt, app.now())}</span>}</span>}</div>
      {wxChange && <div className="wxchg"><Ic n="alert" s={12} w={2.6} /> {wxChange}</div>}
      {nx ? <button className="nextbtn" onClick={() => go(nx.to)}><span className="k2">Next</span>{nx.label}<Ic n="chev" s={18} w={2.6} /></button>
        : <div className="nextbtn done"><Ic n="ok" s={16} w={3} /> {s.people.some(p => p.nextCheckAt) ? `Night re-check at ${hhmm(Math.min(...s.people.filter(p => p.nextCheckAt).map(p => p.nextCheckAt!)))} · the alarm rings by itself` : 'All done for now'}</div>}
    </div>
    {s.oxygen.inUse != null && ox && <div className="card row" onClick={() => go('#/down')}><Tile n="oxy" c="t-oxy" /><div className="grow"><b>Oxygen</b><div className="mut">time left (fixed maths, approximate)</div></div><div className="big2">{hm(ox.totalMin)}</div></div>}
    {!s.checks.length && s.trail.length < 2 && <GetStarted />}
    {(s.plan || s.people.length > 0 || s.trail.length > 1) && <>
    <h3 style={{ margin: '4px 2px 10px' }}>Today's story</h3>
    <div className="tl">{steps.map(st => {
      const [icon, cls] = tile[st.id];
      return <div className={`st ${st.state}`} key={st.id}>
        <span className={`tile ${st.state === 'done' ? 't-done' : st.state === 'now' ? cls : 't-mute'}`}><Ic n={st.state === 'done' ? 'ok' : icon} s={17} w={2.4} /></span>
        <div className="tt">{st.state === 'now' && <span className="nowtag">NOW</span>} {st.title}</div>
        {st.sub && <div className="mut">{st.sub}</div>}
        {st.id === 'evening' && (st.state !== 'next' || !s.people.length) && <>{s.people.map(person)}
          {!s.people.length && <div className="person" onClick={() => go('#/plan/people')}><span className="tile t-mute"><Ic n="plus" /></span><span className="grow"><b>Add the people with you</b><div className="mut">Names and medicines stay on this phone.</div></span><Ic n="chev" /></div>}</>}
        {st.id === 'night' && t != null && f.arrivedAt && <div className="row" style={{ marginTop: 7, alignItems: 'flex-start' }}>{t <= app.rules.cold.tipBelowC ? <Mascot mood="cold" size={38} title="freezing night" /> : <Tile n="thermo" c="t-wx" sm />}<div className="mut"><b style={{ color: 'var(--ink)' }}>{t} °C tonight</b> · forecast saved {ago(s.weather!.savedAt, app.now())}
          {wxChange && <><br /><b className="a">{wxChange}.</b></>}{wx?.stale && <><br />The forecast is {ago(wx.savedAt, app.now())} old: nights may be colder. It updates by itself at the next signal.</>}
          {t <= app.rules.cold.tipBelowC && <><br />• Keep phones and the oximeter inside a sleeping bag: phones can switch off below 0 °C.<br />• Keep sick people warm: cold raises lung pressure, a HAPE risk (WMS).</>}</div></div>}
        {st.id === 'tomorrow' && <>
          <div className="mut">{s.plan ? (tm.place ? <>{tm.place} ({km(tm.altM)} m, your plan){tm.gainM != null && !(nextWarn && nextWarn.lvl !== 'i') && <> · {tm.gainM >= 0 ? '+' : ''}{tm.gainM} m</>}{tmWx && <> · night {tmWx.lowC} °C{tmWx.prevC != null && <span className="a"> (was {tmWx.prevC})</span>}</>}{nextWarn && nextWarn.lvl !== 'i' && <span className={nextWarn.lvl === 'r' ? 'r' : 'a'}> · {nextWarn.msg}</span>}</> : 'End of your plan.')
            : <><span className="a">No plan yet: the app still works from GPS.</span> <a className="link" onClick={() => go('#/plan')}>Add one</a></>}</div>
          {tm.warn.filter(x => x.includes("don't go higher")).map(w => <div className="warn" key={w} style={{ margin: '7px 0 0' }}><Ic n="alert" s={14} /> <b>{w}</b></div>)}
          {s.suggestion && <div className="info" id="sugg" ref={sugRef} style={{ margin: '7px 0 0' }}><Badge source="cloud" /> <b>Plan check:</b> {s.suggestion.note}
            {s.suggestion.items.map((it, k) => <div key={k} style={{ marginTop: 6 }}>Day {it.day + 1} {s.plan?.days[it.day]?.place}: {it.reason}
              <div><button className="btn sm c" onClick={() => app.applySuggestion(k)}><Ic n="ok" s={14} /> Apply</button></div></div>)}
            <div><button className="btn sm ghost" onClick={() => app.dismissSuggestion()}>Dismiss</button></div></div>}
        </>}
      </div>;
    })}</div>
    <div className="card"><Hd n="map" c="t-gps" title="Your way up" sub="recorded by GPS · no internet" />
      <TrackMap trail={s.trail} help={app.help()} plan={nextPlanPoints(app)} label={p => placeOf(app, p)} />
      {s.trail.length > 1 && <div className="prof"><AltProfile trail={s.trail} nights={f.nights} gainToday={f.arrivedAt ? f.gainTodayM : null} /></div>}
    </div></>}
    <div className="disc"><Ic n="ok" s={11} /> Everything on this screen works in airplane mode.</div>
  </>;
}
/** Name of a point from the plan places + the offline gazetteer (code, no network). */
export const placeOf = (app: ReturnType<typeof useApp>[0], p: { lat: number; lng: number }) => placeName(p, app.named());
function nextPlanPoints(app: ReturnType<typeof useApp>[0]) {
  const s = app.get(), i = app.planTodayIndex();
  if (!s.plan) return [];
  return s.plan.days.slice((i ?? -1) + 1).filter(d => d.lat != null && d.lng != null).map(d => ({ lat: d.lat!, lng: d.lng!, name: d.place.replace(/\s*\(.*\)/, '') }));
}

/** Setup before the trip, as a checklist that ticks itself: plan, people, phones, offline map. Gone once all is done or the trip starts. */
function GetStarted() {
  const [app, s] = useApp();
  const [dl, setDl] = useState<number | null>(null), [, tick] = useState(0);
  useEffect(() => onMapsChange(() => tick(x => x + 1)), []);
  const p = s.plan, start = p ? lookupPlace(p.start.place) : null;
  const pts = p ? [...(start?.lat != null && start.lng != null ? [{ lat: start.lat, lng: start.lng }] : []), ...p.days.filter(d => d.lat != null && d.lng != null).map(d => ({ lat: d.lat!, lng: d.lng! }))] : [];
  const area = areaFor(pts), online = app.isOnline();
  const own = s.people.filter(x => x.device === 'companion');
  const mb = area ? `${(area.bytes / 1e6).toFixed(1)} MB` : '';
  const steps: { n: string; t: string; sub: string; done: boolean; to?: string; act?: React.ReactNode }[] = [
    { n: 'map', t: 'Plan the trip', sub: p ? `${p.route ?? 'Own plan'} · ${p.days.length} days` : 'Pick a route or type the days. Optional: the app also works from GPS.', done: !!p, to: '#/plan' },
    { n: 'users', t: 'Add the people with you', sub: s.people.length ? s.people.map(x => x.name.split(' ')[0]).join(', ') : 'Name, age, language, medicines. Stays on this phone.', done: s.people.length > 0, to: '#/plan/people' },
    { n: 'link', t: 'Pair phones and family', sub: !s.people.length ? 'Own phones send their checks; family follows on the web.' : !own.length ? 'Nobody has an own phone. Family can follow any time from Pair.' : `${own.filter(x => x.paired).length} of ${own.length} own phones paired`, done: s.people.length > 0 && own.every(x => x.paired), to: '#/pair' },
    !p ? { n: 'down', t: 'Offline map', sub: 'Checked after the plan: the map for its area, to keep on this phone.', done: false }
      : !area ? { n: 'down', t: 'Offline map', sub: 'No map file for this area. With no signal the app draws its own map from your GPS track.', done: true }
      : isSaved(area) ? { n: 'down', t: 'Offline map saved', sub: `This area (${mb}) works with no signal.`, done: true }
      : { n: 'down', t: 'Offline map', sub: online ? `This plan's area: ${mb}. Save it now, on Wi-Fi.` : `This plan's area: ${mb}. Needs signal to download.`, done: false,
          act: <button className="btn sm" disabled={!online || dl != null} onClick={async e => { e.stopPropagation(); setDl(0); const ok = await downloadArea(area, setDl); setDl(null); toast(ok ? 'Map saved: it works with no signal now.' : 'Download failed. Try again on Wi-Fi.'); }}>{dl != null ? `${dl}%` : 'Download'}</button> },
  ];
  const left = steps.filter(x => !x.done).length;
  if (!left && s.people.length) return null;
  return <div className="card"><Hd n="map" c="t-plan" title="Get started" sub={left ? `${left} of ${steps.length} left · at home, on Wi-Fi` : 'all set'} />
    {steps.map((st, i) => <div className="person" key={st.t} onClick={() => st.to && go(st.to)}>
      <span className={`tile ${st.done ? 't-done' : 't-mute'}`}>{st.done ? <Ic n="ok" s={17} w={2.6} /> : <b>{i + 1}</b>}</span>
      <span className="grow"><b>{st.t}</b><div className="mut">{st.sub}</div></span>{st.act ?? (st.to && <Ic n="chev" s={18} />)}</div>)}
  </div>;
}
