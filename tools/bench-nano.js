// Gemini Nano benchmark (PRODUCT.md §2.2). Paste into the DevTools console of any https page in Chrome
// with the Prompt API (e.g. the hosted app). Measures latency vs prompt size, the "needle" accuracy and clone() speed-up.
// Results land in window.__bench (copy with: copy(JSON.stringify(window.__bench, null, 2))).
window.__bench = { lat: [], clone: [], done: false };
(async () => {
  const meds = ['Metformin 500mg', 'Atorvastatin 20mg', 'Omeprazole 20mg', 'Levothyroxine 50mcg', 'Aspirin 81mg', 'Vitamin D 1000IU', 'Losartan 50mg', 'Furosemide 20mg', 'Sertraline 50mg', 'Gabapentin 300mg'];
  const line = i => `Fact ${i}: On visit ${1 + i % 9} Nov, doctor noted ${meds[i % 10]} taken ${['morning', 'evening', 'with food', 'at night'][i % 4]}; follow up in ${2 + i % 6} weeks.`;
  const needle = 'Fact X: Amlodipine 5mg replaces Lisinopril; avoid grapefruit juice with Amlodipine.';
  const build = words => { const out = []; let w = 0, i = 0; while (w < words) { const l = line(i++); out.push(l); w += l.split(' ').length; } out.splice(out.length >> 1, 0, needle); return out.join('\n'); };
  const q = '\n\nQuestion: Which medicine must the patient not take with grapefruit? Answer with the medicine name only.';
  for (const words of [100, 300, 600, 1000, 1500, 2500]) for (let r = 0; r < 3; r++) {
    const s = await LanguageModel.create(); const t0 = performance.now(); let first = null, txt = '';
    for await (const ch of s.promptStreaming('Patient facts:\n' + build(words) + q)) { first ??= performance.now(); txt += ch; }
    window.__bench.lat.push({ words, ttft: Math.round(first - t0), total: Math.round(performance.now() - t0), tokens: s.inputUsage ?? s.contextUsage, quota: s.inputQuota ?? s.contextWindow, ok: /amlodipine/i.test(txt) });
    s.destroy();
  }
  const sys = 'You are a careful assistant. Only use facts given; answer in under 20 words. '.repeat(12);
  const base = await LanguageModel.create({ initialPrompts: [{ role: 'system', content: sys }] });
  for (let r = 0; r < 3; r++) {
    let t = performance.now(); const c = await base.clone(); await c.prompt('Can I drink grapefruit juice?'); const cl = performance.now() - t; c.destroy();
    t = performance.now(); const f = await LanguageModel.create({ initialPrompts: [{ role: 'system', content: sys }] }); await f.prompt('Can I drink grapefruit juice?'); const fr = performance.now() - t; f.destroy();
    window.__bench.clone.push({ clone: Math.round(cl), fresh: Math.round(fr) });
  }
  window.__bench.done = true; console.table(window.__bench.lat); console.table(window.__bench.clone);
})();
