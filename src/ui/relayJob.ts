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

// Retain only the last successfully verified CPU record in this page. Never
// accept a packet, an external checkpoint or a changed JSON string as a hit.
export function relayRestoreCache() {
  let saved: { raw: string; match: Relay } | undefined;
  return {
    get(raw: string) {
      return saved?.raw === raw ? structuredClone(saved.match) : undefined;
    },
    remember(raw: string, match: Relay) {
      if (match.packet.cpu && match.packet.commands.length >= 64) saved = { raw, match: structuredClone(match) };
    },
    forget(raw: string | null) {
      if (saved?.raw === raw) saved = undefined;
    },
  };
}
