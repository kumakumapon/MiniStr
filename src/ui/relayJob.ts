import { createRelay, playRelay, readRelay, type Relay } from '../game/asyncMulti';
export type RelayJob = { kind: 'read'; content: string; previous?: Relay } | { kind: 'create'; args: Parameters<typeof createRelay> } | { kind: 'end'; match: Relay };
export function runRelayJob(job: RelayJob) {
  switch (job.kind) {
    case 'read':
      return readRelay(job.content, job.previous);
    case 'create':
      return createRelay(...job.args);
    case 'end':
      return playRelay(job.match, { type: 'endTurn', actor: job.match.side });
  }
}
