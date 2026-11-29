// Routing policy (PRODUCT.md §6.3): our own rules on top of the SDK, which only switches on availability.
// Reused from Nobody Missing; "ask staff" became "no_device": a sensitive task with no on-device model
// is NOT sent to the cloud, the app falls back to the tap form instead.
export type Mode = 'only_on_device' | 'prefer_on_device' | 'prefer_in_cloud' | 'only_in_cloud';
export type Action = 'device' | 'device_draft' | 'cloud' | 'no_device' | 'queue' | 'block';
export type Decision = { action: Action; mode: Mode | null };
export type RouterCtx = { onDeviceAvailable: boolean; online: boolean };
export type TaskPolicy = { sensitive: boolean; cloudOnly: boolean; schema: string; model: string; deviceAccuracy?: number | null; cloudAccuracy?: number | null; grounding?: string; deviceMs?: number };

const d = (action: Action, mode: Mode | null = null): Decision => ({ action, mode });

export function decide(task: string, ctx: RouterCtx, policy: Record<string, TaskPolicy>, barPoints: number): Decision {
  const p = policy[task];
  if (!p) return d('block');
  const { onDeviceAvailable: dev, online } = ctx;
  if (p.cloudOnly) return online ? d('cloud', 'only_in_cloud') : d('queue');
  // Health words: on the device only. Never sent silently (guards firebase-js-sdk#10635).
  if (p.sensitive) return dev ? d('device', 'only_on_device') : d('no_device');
  // No health data (PRODUCT.md §6.18): cloud when there is signal (PREFER_IN_CLOUD), Nano when there isn't.
  // PREFER_ON_DEVICE is never used: its silent cloud fallback is exactly what health text must never get.
  if (online) return d('cloud', 'prefer_in_cloud');
  const deviceWeak = p.deviceAccuracy != null && p.cloudAccuracy != null && p.cloudAccuracy - p.deviceAccuracy > barPoints;
  return dev ? d(deviceWeak ? 'device_draft' : 'device', 'only_on_device') : d('queue');
}

/** Privacy guard: on-device only when the browser API exists AND the model is ready. */
export const isOnDeviceReady = (apiPresent: boolean, availability: string) => apiPresent && availability === 'available';
