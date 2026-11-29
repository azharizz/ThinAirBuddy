// Oxygen planner (F12, PRODUCT.md §6.13): arithmetic only. Never suggests a flow or a dose; the guide/doctor types the flow.
// usable L = (gauge bar - reserve) x water litres x 0.9 ; minutes = usable / flow.
// With >= 2 gauge readings of the cylinder in use, the MEASURED flow is used (cold-corrected to 15 °C).
export type Cylinder = { litres: number; startBar: number };
export type GaugeRead = { cyl: number; at: number; gaugeBar: number; tempC: number };
export type Oxygen = { cylinders: Cylinder[]; inUse: number | null; since: number | null; flowLpm: number | null; reads: GaugeRead[] };
export type OxyOpts = { reserveBar: number; margin: number; leakFactor: number };
export const OXY_DEFAULTS: OxyOpts = { reserveBar: 20, margin: 0.9, leakFactor: 1.15 };

/** Gauge pressure scales with absolute temperature: compare readings at 15 °C. */
export const to15 = (bar: number, tempC: number) => bar * 288 / (273 + tempC);

/** L/min from this person's own readings of the cylinder in use, or null with fewer than 2. */
export function measuredFlow(o: Oxygen): { lpm: number; n: number } | null {
  if (o.inUse == null) return null;
  const r = o.reads.filter(x => x.cyl === o.inUse).sort((a, b) => a.at - b.at);
  if (r.length < 2) return null;
  const a = r[0], b = r[r.length - 1], min = (b.at - a.at) / 60_000;
  if (min < 5) return null; // too close together to mean anything
  const lpm = (to15(a.gaugeBar, a.tempC) - to15(b.gaugeBar, b.tempC)) * o.cylinders[o.inUse].litres / min;
  return lpm > 0 ? { lpm, n: r.length } : null;
}

export type OxyPlan = {
  per: { bar: number; minutes: number; estimated: boolean }[]; totalMin: number; flowLpm: number; setLpm: number;
  measured: { lpm: number; n: number } | null; leak: boolean; lastCylinder: boolean;
};

export function oxygenPlan(o: Oxygen, now: number, opt: OxyOpts = OXY_DEFAULTS): OxyPlan | null {
  const set = o.flowLpm ?? 0;
  if (!(set > 0)) return null;
  const m = measuredFlow(o), flow = m?.lpm ?? set;
  const per = o.cylinders.map((c, i) => {
    let bar = c.startBar, estimated = false;
    if (i === o.inUse) {
      const last = o.reads.filter(x => x.cyl === i).sort((a, b) => b.at - a.at)[0];
      const from = last ? { bar: to15(last.gaugeBar, last.tempC), at: last.at } : { bar: c.startBar, at: o.since ?? now };
      bar = from.bar - flow * ((now - from.at) / 60_000) / c.litres;
      estimated = now - from.at > 60_000; // the time since the last reading is extrapolated: "check the gauge"
    }
    bar = Math.max(0, bar);
    return { bar: Math.round(bar), minutes: Math.max(0, (bar - opt.reserveBar) * c.litres * opt.margin / flow), estimated };
  });
  const usedUp = per.filter((p, i) => i !== o.inUse && p.minutes > 0).length === 0;
  return {
    per, totalMin: per.reduce((s, p) => s + p.minutes, 0), flowLpm: flow, setLpm: set, measured: m,
    leak: !!m && m.lpm > set * opt.leakFactor, lastCylinder: o.inUse != null && usedUp,
  };
}

/** Preventive warnings (never orders): vs the descent ETA from the track and the hours until first light. */
export function oxygenWarnings(p: OxyPlan, descentMin: number | null, minToFirstLight: number | null): ('short_descent' | 'short_night' | 'last_cylinder' | 'leak')[] {
  const w: ('short_descent' | 'short_night' | 'last_cylinder' | 'leak')[] = [];
  if (descentMin != null && p.totalMin < descentMin * 1.5) w.push('short_descent');
  if (minToFirstLight != null && p.totalMin < minToFirstLight) w.push('short_night');
  if (p.lastCylinder) w.push('last_cylinder');
  if (p.leak) w.push('leak');
  return w;
}

/** Minutes until 06:00 local (first light, approximate), when it is night (18:00–06:00); else null. */
export function minutesToFirstLight(now: number): number | null {
  const d = new Date(now), h = d.getHours();
  if (h >= 6 && h < 18) return null;
  const fl = new Date(d); fl.setHours(6, 0, 0, 0);
  if (h >= 18) fl.setDate(fl.getDate() + 1);
  return Math.round((fl.getTime() - now) / 60_000);
}
