// Today = the day as a timeline with one NOW step and one "Next" button (PRODUCT.md §6.15, §6.18). Code only.
// Next priority: going down -> night re-check due -> check due (evening/morning/companion) -> plan change -> medicine answer.
import type { App, Person } from './app';

export type Due = { key: string; kind: 'descent' | 'night' | 'evening' | 'morning' | 'in_person'; person: Person | null; why: string };
const MIN = 60_000, H = 60 * MIN;
const startOfDay = (t: number, h = 0) => { const d = new Date(t); d.setHours(h, 0, 0, 0); return d.getTime(); };

/** Everything that is due now (reminders). Also drives the local notifications. */
export function dueNow(app: App): Due[] {
  const s = app.get(), now = app.now(), f = app.facts(), out: Due[] = [];
  const snoozed = (k: string) => (s.snoozed[k] ?? 0) > now;
  if (s.descent && s.descent.nextAt <= now) out.push({ key: `descent:${s.descent.nextAt}`, kind: 'descent', person: s.people.find(p => p.id === s.descent!.personId) ?? null, why: '30-min re-check while going down.' });
  for (const p of s.people) {
    if (p.nextCheckAt && p.nextCheckAt <= now && !s.descent) out.push({ key: `night:${p.id}:${p.nextCheckAt}`, kind: 'night', person: p,
      why: 'They were amber. Oxygen is lowest during sleep, so it often gets worse at night.' });
  }
  for (const p of s.people) {
    if (s.companion || out.some(d => d.person?.id === p.id)) continue;
    const last = app.latest(p.id);
    if (last?.by === 'companion' && last.verdict !== 'ok') { out.push({ key: `inperson:${last.id}`, kind: 'in_person', person: p, why: `Self-check ${last.total}/12 on their own phone. The sick person can't judge themselves: check in person, the walk test matters.` }); continue; }
    if (f.arrivedAt && now - f.arrivedAt >= app.rules.reminders.eveningAfterArrivalMin * MIN && (!last || last.at < f.arrivedAt))
      out.push({ key: `evening:${p.id}:${f.arrivedAt}`, kind: 'evening', person: p, why: 'Altitude sickness usually starts 2–12 h after arriving higher (CDC).' });
    else if (!f.arrivedAt && new Date(now).getHours() >= app.rules.reminders.morningHour && new Date(now).getHours() < 12 && (!last || last.at < startOfDay(now, 4)) && s.checks.length)
      out.push({ key: `morning:${p.id}:${startOfDay(now)}`, kind: 'morning', person: p, why: 'Morning check before you walk higher.' });
  }
  return out.filter(d => !snoozed(d.key) && !snoozed(d.kind));
}

export type Next = { label: string; to: string; kind: string } | null;
export function nextAction(app: App): Next {
  const s = app.get(), due = dueNow(app);
  const first = (n: string) => n.split(' ')[0];
  if (s.descent) return { label: 'Back to going down', to: '#/down', kind: 'descent' };
  // A "go down" result that nobody has acted on yet: the most important button, until the descent starts.
  const gd = s.people.map(p => ({ p, c: app.latest(p.id) })).find(x => x.c?.verdict === 'go_down' && x.c.at > (s.descentEndedAt ?? 0) && !s.companion);
  if (gd) return { label: `Start going down with ${first(gd.p.name)}`, to: `#/result/${gd.c!.id}`, kind: 'descent' };
  const night = due.find(d => d.kind === 'night');
  if (night) return { label: `Re-check ${first(night.person!.name)} now`, to: `#/check/${night.person!.id}`, kind: 'night' };
  const chk = due.find(d => d.kind === 'in_person') ?? due.find(d => d.kind === 'evening' || d.kind === 'morning');
  if (chk) return { label: chk.kind === 'in_person' ? `Check ${first(chk.person!.name)} in person` : `Check ${first(chk.person!.name)}`, to: `#/check/${chk.person!.id}`, kind: chk.kind };
  if (s.suggestion?.items.length) return { label: 'Review plan change (cloud)', to: '#/today/plan-change', kind: 'plan' };
  const ans = s.answers.find(a => !a.read);
  if (ans) return { label: 'Read medicine answer', to: `#/answer/${ans.id}`, kind: 'answer' };
  if (!s.people.length) return { label: 'Add the people with you', to: '#/plan/people', kind: 'people' };
  return null;
}

export type StepState = 'done' | 'now' | 'next' | 'skip';
export type Step = { id: 'morning' | 'walk' | 'evening' | 'night' | 'tomorrow'; state: StepState; title: string; sub: string };
const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The day's story from code only: checks, track, timers, plan. Each step says why in one line. */
export function timeline(app: App): Step[] {
  const s = app.get(), now = app.now(), f = app.facts(), due = dueNow(app), today0 = startOfDay(now, 4);
  const todays = s.checks.filter(c => c.at >= today0);
  // ponytail: "morning" = before noon; a second arrival the same day (after going down) must not turn evening checks into morning ones.
  const morning = todays.filter(c => new Date(c.at).getHours() < 12 && (!f.arrivedAt || c.at < f.arrivedAt));
  const steps: Step[] = [];
  steps.push(morning.length
    ? { id: 'morning', state: 'done', title: `Morning check · ${hhmm(Math.min(...morning.map(c => c.at)))}`, sub: morning.every(c => c.verdict === 'ok') ? `${morning.length === s.people.length ? 'Everyone' : `${morning.length} of ${s.people.length}`} OK${morning[0].altM ? ` at ${morning[0].altM.toLocaleString('en')} m` : ''}.` : 'Someone was not OK: see the people below.' }
    : !s.checks.some(c => c.at < today0) ? { id: 'morning', state: 'skip', title: 'Morning check', sub: 'Starts tomorrow. The first check is this evening, after you arrive.' }
    : { id: 'morning', state: due.some(d => d.kind === 'morning') ? 'now' : f.arrivedAt ? 'skip' : 'next', title: `Morning check · ${String(app.rules.reminders.morningHour).padStart(2, '0')}:00`, sub: 'A reminder rings by itself. Check everyone before walking higher.' });
  const walkedToday = f.arrivedAt != null;
  const tomorrowPlan = app.planToday();
  steps.push(walkedToday
    ? { id: 'walk', state: 'done', title: `Arrived at ${app.placeHere() ?? 'here'}`, sub: [f.gainTodayM != null ? `${f.gainTodayM >= 0 ? '+' : ''}${f.gainTodayM} m` : null, f.signal && f.signal.at > today0 ? `data worked at ${f.signal.name ?? 'a spot'}` : null].filter(Boolean).join(' · ') || 'Recorded by GPS, no internet needed.' }
    : { id: 'walk', state: 'next', title: tomorrowPlan ? `Walk to ${tomorrowPlan.place.replace(/\s*\(.*\)/, '')}` : "Today's walk", sub: 'GPS records the way, no internet needed.' });
  const eveDue = due.filter(d => d.kind === 'evening' || d.kind === 'in_person');
  const checkedSince = walkedToday ? s.people.filter(p => (app.latest(p.id)?.at ?? 0) >= f.arrivedAt!).length : 0;
  steps.push({ id: 'evening', state: !walkedToday ? 'next' : eveDue.length ? 'now' : 'done', title: `Evening check${walkedToday ? ` · ${checkedSince}/${s.people.length}` : ''}`,
    sub: walkedToday ? 'The reminder rang on arrival. Altitude sickness usually starts 2–12 h after arriving higher (CDC).' : 'A reminder rings by itself when you arrive. Altitude sickness usually starts 2–12 h after arriving higher (CDC).' });
  const timers = s.people.filter(p => p.nextCheckAt);
  const nightDue = due.some(d => d.kind === 'night');
  steps.push({ id: 'night', state: s.descent ? 'done' : nightDue ? 'now' : timers.length ? 'next' : walkedToday && !eveDue.length ? 'skip' : 'next',
    title: `Night re-check${timers.length ? ` · ${hhmm(Math.min(...timers.map(p => p.nextCheckAt!)))}` : ''}`,
    sub: timers.length ? `Only ${timers.map(p => p.name.split(' ')[0]).join(', ')}: amber this evening. Oxygen is lowest during sleep, so it often gets worse at night.` : walkedToday && !eveDue.length ? 'Not needed tonight: nobody is amber.' : 'Only for anyone amber in the evening check.' });
  steps.push({ id: 'tomorrow', state: 'next', title: 'Tomorrow', sub: '' });
  return steps;
}

/** Tomorrow's plan line + rule warnings (F3): plan vs rules, the real sleeping altitude, anyone not OK today. */
export function tomorrow(app: App): { place: string | null; altM: number | null; gainM: number | null; warn: string[]; notOk: Person[] } {
  const s = app.get(), i = app.planTodayIndex(), f = app.facts();
  const next = s.plan && i != null ? s.plan.days[i + 1] ?? null : s.plan?.days[0] ?? null;
  // Tonight's sleeping altitude: GPS once you've arrived; before that, tonight's place in the plan (you are still on the way).
  const sleepTonight = (f.arrivedAt ? f.curAltM : null) ?? (i != null ? s.plan!.days[i].altM : null) ?? f.curAltM;
  const notOk = s.people.filter(p => { const c = app.latest(p.id); return c && c.verdict !== 'ok' && c.at > app.now() - 24 * H; });
  const warn: string[] = [];
  const gain = next?.altM != null && sleepTonight != null ? next.altM - sleepTonight : null;
  if (gain != null && next!.altM! > app.rules.plan.ruleAboveM && gain > app.rules.plan.maxSleepGainM) warn.push(`+${gain} m tomorrow (rule: max ${app.rules.plan.maxSleepGainM} m above 3,000 m).`);
  if (gain != null && gain > 0 && notOk.length) warn.push(`${notOk.map(p => p.name.split(' ')[0]).join(', ')}: don't go higher tomorrow (WMS).`);
  return { place: next?.place ?? null, altM: next?.altM ?? null, gainM: gain, warn, notOk };
}
