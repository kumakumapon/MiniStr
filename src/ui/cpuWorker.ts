import { runCpuPlan } from './cpuFallback';

// Only the deterministic CPU decision runs here. Persistence, audio and DOM stay on the UI thread.
self.onmessage = (event: MessageEvent<Parameters<typeof runCpuPlan>[0]>) => {
  self.postMessage(runCpuPlan(event.data));
};
