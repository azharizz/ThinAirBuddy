// ④ RESULT (PRODUCT.md §6.9): OK to continue / Don't go higher / Go down now. Always: the mascot moving with the verdict,
// what happens next (alarm set / request queued or sent), the rule that fired, the history chart, plain words + read aloud.
import { template } from '../domain/templates';
import { HistChart } from './charts';
import { Badge, go, Hd, hhmm, Ic, scoreText, speak, Tile, useApp, VERDICT } from './kit';
import { Mascot } from './Mascot';

export function Result({ checkId }: { checkId: string }) {
  const [app, s] = useApp();
  const c = s.checks.find(x => x.id === checkId);
  if (!c) { go('#/today'); return null; }
  const p = s.people.find(x => x.id === c.personId)!;
  const n = p.name.split(' ')[0], es = p.lang === 'es';
  const evac = s.jobs.find(j => j.id === 'e' + c.id), sent = evac?.state === 'sent' || (!evac && c.verdict === 'go_down' && !s.companion);
  const arr = app.facts().arrivedAt, nextWhen = arr != null && c.at >= arr ? 'tomorrow morning, before walking higher' : 'this evening, after you arrive';
  const sub = { ok: `Keep drinking. Check again ${nextWhen}, or any time someone feels worse.`, no_higher: 'Rest here, drink, no alcohol. Re-check in 4 h: alarm set, even at night.', go_down: `Don't wait for morning. Don't let ${n} go alone.` }[c.verdict];
  const ruleText = app.rules.ruleText as Record<string, string>;
  const review = s.reviews[p.id];
  const enT = template(c.verdict, 'en');
  return <>
    <div className={`verdict ${c.verdict}`}><Mascot mood={c.verdict === 'ok' ? 'happy' : c.verdict === 'no_higher' ? 'worried' : 'alarm'} size={84} radius={24} className="mascot" /><div className="big">{VERDICT[c.verdict]}</div><div>{sub}</div>
      <div style={{ marginTop: 8 }}><span className="chipx" style={{ background: '#00000030', color: '#fff' }}>{n} · {scoreText(c)}</span></div></div>
    {c.verdict === 'go_down' && !s.companion && <button className="btn r" onClick={() => { if (!s.descent) app.startDescent(p.id); go('#/down'); }}><Ic n="down" s={20} /> {s.descent ? 'Back to going down' : 'Start going down'}</button>}
    <div className="nextrow">{c.verdict === 'no_higher' ? <><Tile n="bell" c="t-night" sm /><div><b>Alarm set · re-check {p.nextCheckAt ? hhmm(p.nextCheckAt) : 'in 4 h'}</b><div className="mut">rings even if nobody remembers</div></div></>
      : c.verdict === 'go_down' ? <><Tile n="send" c="t-down" sm /><div><b>Evacuation request {s.companion ? 'goes to your guide by QR' : sent ? 'sent' : app.isOnline() ? 'sending…' : 'queued'}</b><div className="mut">{s.companion ? 'show your result to the group phone' : sent ? 'agency and family see it now' : app.isOnline() ? 'first in line, a few seconds' : 'sends by itself at the first signal, before anything else'}</div></div></>
      : <><Tile n="clock" c="t-done" sm /><div><b>Next check: {nextWhen}</b><div className="mut">or any time someone feels worse</div></div></>}</div>
    <div className="card"><Hd n="code" c="t-code" title="Why" sub="fixed medical rules, not AI" />
      {c.ruleIds.map(id => <div className="rule" key={id}>{ruleText[id] ?? id}</div>)}
      {c.tests?.gait && <div className="rule">Heel-to-toe walk: {c.tests.gait === 'ok' ? 'steady' : c.tests.gait}.{c.tests.breathsPerMin != null && ` Breathing ${c.tests.breathsPerMin}/min at rest.`}{c.tests.spo2 != null && ` SpO₂ ${c.tests.spo2}% (trend only, never decides).`}</div>}
      {c.by === 'companion' && c.verdict !== 'ok' && <div className="rule">{ruleText['R-COMPANION']}</div>}
    </div>
    <div className="card"><Hd n="clock" c="t-gps" title="History" sub="score at each check · altitude" right={<Badge source="code" />} />
      <HistChart checks={app.checksOf(p.id)} />
      {review ? <div className="info" style={{ margin: '8px 0 0', fontSize: 12 }}><Badge source="cloud" /> {review.text} <i>Insight only: the rules decide.</i></div>
        : app.checksOf(p.id).length >= 3 && <div className="mut" style={{ marginTop: 6 }}><Ic n="cloud" s={13} /> With signal, cloud AI reads the whole history and writes a trip review (insight only).</div>}
    </div>
    <div className="card"><Hd n="chip" c={c.explain.source === 'device' ? 't-dev' : 't-code'} title="In plain words" sub={`for ${n}${es ? ', in Spanish' : ''}`} right={<Badge source={c.explain.source} />} />
      <div style={{ fontSize: 15 }}><b>{c.explain.title.replace(/\.+$/, '')}.</b> {c.explain.body}</div>
      <button className="btn sm ghost" onClick={() => speak(`${c.explain.title.replace(/\.+$/, '')}. ${c.explain.body}`, p.lang)}><Ic n="speaker" s={14} /> Read aloud</button>
      {es && <div className="mut" style={{ marginTop: 7 }}>For the guide, in English: {enT.title}. {enT.body}</div>}
    </div>
    {!(c.verdict === 'go_down' && !s.companion) && <button className="btn" onClick={() => go(s.companion ? '#/me' : '#/today')}><Ic n="ok" s={18} /> Done, back to {s.companion ? 'my phone' : 'Today'}</button>}
    <div className="disc">Decision support from published guidelines (Lake Louise 2018, WMS 2024). A doctor or guide decides.</div>
  </>;
}
