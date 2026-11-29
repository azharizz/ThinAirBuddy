// Outbox (F8): everything that needs the cloud waits here and is sent automatically when signal returns.
// Priority: evacuation request > checks > medicine questions. Each successful send records a "signal spot".
// Only person CODES, scores, red-flag ids and GPS leave the phone (PRODUCT.md §6.7).
import type { InferenceRouter } from './inferenceRouter';
import type { ConnectivityPort, SyncPort } from '../ports';

export type JobType = 'evac' | 'check' | 'question' | 'trip' | 'event';
export type Job = { id: string; type: JobType; createdAt: number; path?: string; data?: object; question?: { text: string; lang: string }; state: 'waiting' | 'sent' | 'failed'; tries: number; sentAt?: number };
export type Answer = { id: string; question: string; answer: string; caution: string; sources: { title?: string; uri?: string }[]; at: number };

export function orderJobs(jobs: Job[], prio: Record<string, number>): Job[] {
  const p = (t: string) => prio[t] ?? prio.other;
  return [...jobs].filter(j => j.state !== 'sent').sort((a, b) => p(a.type) - p(b.type) || a.createdAt - b.createdAt);
}

/** One pass: returns the updated jobs, new answers and whether the network worked. */
export async function flush(jobs: Job[], deps: { sync: SyncPort; connectivity: ConnectivityPort; router: InferenceRouter; prio: Record<string, number>; now: () => number }):
  Promise<{ jobs: Job[]; answers: Answer[]; online: boolean; sent: number }> {
  const online = await deps.connectivity.check();
  if (!online) return { jobs, answers: [], online, sent: 0 };
  const byId = new Map(jobs.map(j => [j.id, j]));
  const answers: Answer[] = [];
  let sent = 0;
  for (const j of orderJobs(jobs, deps.prio)) {
    try {
      if (j.type === 'question') {
        const r = await deps.router.run<{ answer: string; caution: string }>('medq', { text: j.question!.text, vars: { lang: j.question!.lang === 'es' ? 'Spanish' : 'English' } });
        if (r.status !== 'ok') throw new Error(r.status);
        answers.push({ id: j.id, question: j.question!.text, ...r.data!, sources: r.places ?? [], at: deps.now() });
      } else await deps.sync.put(j.path!, { ...j.data, updatedAt: deps.now() });
      byId.set(j.id, { ...j, state: 'sent', sentAt: deps.now() });
      sent++;
    } catch (e) {
      byId.set(j.id, { ...j, state: 'failed', tries: j.tries + 1 });
      if ((e as Error)?.message === 'timeout') break; // signal too weak right now: the rest waits for the next pass
    }
  }
  return { jobs: [...byId.values()], answers, online, sent };
}
