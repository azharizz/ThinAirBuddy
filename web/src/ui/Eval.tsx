// Evaluation page (PRODUCT.md §7): runs set A (extraction) and set B (red flags) through Gemini Nano and/or cloud
// Gemini via Firebase AI Logic, plus set E routing, and reports accuracy + latency. Synthetic data only.
// Cloud runs here send the SYNTHETIC test sentences to the cloud on purpose (to compare); the app itself never does.
import { useState } from 'react';
import A from '../../../shared/fixtures/setA_symptoms.json';
import B from '../../../shared/fixtures/setB_redflags.json';
import E from '../../../shared/fixtures/setE_questions.json';
import pack from '../../../shared/prompts/pack.json';
import { isMedicineQuestion, lls, scanHints, scanRedFlags, type Scores } from '../domain/engine';
import { parseAndValidate, SCHEMAS } from '../domain/validate';
import { useApp } from './kit';

type Row = { id: string; ok: boolean; ms: number; detail: string };
type Report = { target: 'device' | 'cloud'; setA: { items: number; exact: number; within1: number; amsAgree: number; perSymptom: Record<string, number> }; setB: { recall: number; falseAlarm: number }; p50: number; p95: number; rows: Row[] };
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; };

export function Eval() {
  const [app] = useApp();
  const [busy, setBusy] = useState(''), [reports, setReports] = useState<Report[]>([]);
  const e = E.items.map(i => ({ ...i, got: isMedicineQuestion(i.text, app.rules) ? 'medq' : 'ask' }));

  async function run(target: 'device' | 'cloud') {
    const mode = target === 'device' ? 'only_on_device' : 'only_in_cloud';
    let last = 0;
    const gen = (text: string) => app.adapters.inference.generate({ task: 'extract', prompt: pack.tasks.extract.replace('{context}', 'no earlier check'), text, schema: SCHEMAS.symptoms, mode, model: app.rules.models.cloudLite });
    const call = async (text: string) => {
      // ponytail: the free cloud plan allows 15 requests a minute: space cloud calls 4.2 s apart and wait out one 429.
      if (target === 'cloud') { const w = last + 4200 - Date.now(); if (w > 0) await new Promise(res => setTimeout(res, w)); last = Date.now(); }
      const t0 = performance.now();
      let r;
      try { r = await gen(text); }
      catch (err) {
        if (target !== 'cloud' || !String(err).includes('429')) throw err;
        setBusy(b => `${b} · rate limit, waiting 60 s`); await new Promise(res => setTimeout(res, 60_000));
        r = await gen(text);
      }
      const v = parseAndValidate<Scores & { hints: string[] }>(r.raw, SCHEMAS.symptoms);
      return { v, ms: performance.now() - t0, source: r.source };
    };
    const rows: Row[] = [], ms: number[] = [];
    const keys = ['headache', 'gi', 'fatigue', 'dizziness'] as const;
    const per: Record<string, number> = { headache: 0, gi: 0, fatigue: 0, dizziness: 0 };
    let exact = 0, within1 = 0, amsAgree = 0;
    for (const [i, it] of A.items.entries()) {
      setBusy(`${target}: set A ${i + 1}/${A.items.length}`);
      try {
        const { v, ms: t, source } = await call(it.text);
        ms.push(t);
        if (source !== (target === 'device' ? 'device' : 'cloud') || !v.valid) { rows.push({ id: it.id, ok: false, ms: t, detail: v.valid ? `answered by ${source}` : v.errors.join(',') }); continue; }
        const g = v.value!, x = it.expect as Scores;
        keys.forEach(k => { if (g[k] === x[k]) per[k]++; });
        const same = keys.every(k => g[k] === x[k]);
        const gt = lls(g, app.rules), xt = lls(x, app.rules);
        exact += +same; within1 += +(Math.abs(gt.total - xt.total) <= 1); amsAgree += +(gt.ams === xt.ams);
        rows.push({ id: it.id, ok: same, ms: t, detail: `got ${keys.map(k => g[k]).join('')} want ${keys.map(k => x[k]).join('')}` });
      } catch (err) { rows.push({ id: it.id, ok: false, ms: 0, detail: String(err) }); }
    }
    let hit = 0, need = 0, alarms = 0;
    const decoys = B.items.filter(i => !i.expect.length);
    for (const [i, it] of B.items.entries()) {
      setBusy(`${target}: set B ${i + 1}/${B.items.length}`);
      const code = scanRedFlags(it.text, app.rules);
      let hints: string[] = [];
      try { const { v } = await call(it.text); hints = v.valid ? v.value!.hints : []; } catch { /* counted as no hint */ }
      const found = new Set([...code, ...scanHints(it.text, app.rules), ...hints]);
      if (it.expect.length) { need++; if (it.expect.every(f => found.has(f))) hit++; }
      else if (code.length || hints.length || scanHints(it.text, app.rules).length) alarms++; // a decoy hint only triggers the guided tests, never "go down"
    }
    setReports(r => [...r, { target, setA: { items: A.items.length, exact: pct(exact, A.items.length), within1: pct(within1, A.items.length), amsAgree: pct(amsAgree, A.items.length), perSymptom: Object.fromEntries(keys.map(k => [k, pct(per[k], A.items.length)])) }, setB: { recall: pct(hit, need), falseAlarm: pct(alarms, decoys.length) }, p50: Math.round(q(ms, 0.5)), p95: Math.round(q(ms, 0.95)), rows }]);
    setBusy('');
  }
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ at: new Date().toISOString(), reports, setE: e }, null, 2)], { type: 'application/json' })); a.download = 'atg-eval.json'; a.click(); };

  return (
    <div>
      <div className="card"><h2>Evaluation</h2>
        <p className="muted">Set A: 60 symptom descriptions (EN/ES) → Lake Louise items. Set B: 30 danger-sign descriptions + 30 decoys (code keywords + Nano hints). Set E: 30 questions routed by code. All synthetic. Code-only sets C/D run in the unit tests.</p>
        <div className="row"><button className="btn" disabled={!!busy} onClick={() => run('device')}>Run on this device (Nano)</button><button className="btn ghost" disabled={!!busy} onClick={() => run('cloud')}>Run in the cloud (compare)</button>{reports.length > 0 && <button className="btn small ghost" onClick={download}>Download JSON</button>}</div>
        {busy && <p>{busy}</p>}
      </div>
      {reports.map((r, i) => <div className="card" key={i}><h3>{r.target === 'device' ? 'Gemini Nano (on device)' : 'Gemini (cloud)'}</h3>
        <div className="kv"><b>Set A all 4 items exact</b><span>{r.setA.exact}%</span><b>Set A total within ±1</b><span>{r.setA.within1}%</span><b>Set A AMS yes/no agrees</b><span>{r.setA.amsAgree}%</span>
          <b>Per symptom</b><span>{Object.entries(r.setA.perSymptom).map(([k, v]) => `${k} ${v}%`).join(' · ')}</span>
          <b>Set B recall (code + AI)</b><span>{r.setB.recall}% (target 100%)</span><b>Set B decoys → tests</b><span>{r.setB.falseAlarm}% (never "go down" by itself)</span>
          <b>Latency per call</b><span>p50 {r.p50} ms · p95 {r.p95} ms</span></div>
        <details><summary>Rows</summary><table><tbody>{r.rows.map(x => <tr key={x.id}><td>{x.id}</td><td>{x.ok ? '✓' : '✗'}</td><td>{Math.round(x.ms)} ms</td><td>{x.detail}</td></tr>)}</tbody></table></details>
      </div>)}
      <div className="card"><h3>Set E: medicine questions never on the device</h3>
        <p>{e.filter(x => x.got === x.expect).length}/{e.length} routed correctly · medicine questions answered on device: <b>{e.filter(x => x.expect === 'medq' && x.got !== 'medq').length}</b> (target 0)</p></div>
    </div>
  );
}
