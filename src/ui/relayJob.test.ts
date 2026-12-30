import { it, expect } from 'vitest';
import { createRelay, relaySave } from '../game/asyncMulti';
import { relayRestoreCache } from './relayJob';

it('reuses only an exact long CPU save and isolates copies from later edits', () => {
  const m = createRelay('b862427e-92cb-4ee7-891d-2e57bd800c2e', 4, false, 'army1', 'skirmish', 1)!;
  const cache = relayRestoreCache();
  cache.remember(relaySave(m), m);
  expect(cache.get(relaySave(m))).toBeUndefined();
  m.packet.commands = Array.from({ length: 64 }, () => ({ actor: 'army1', type: 'endTurn' }));
  const raw = relaySave(m);
  cache.remember(raw, m);
  m.packet.commands.pop();
  expect(cache.get(relaySave(m))).toBeUndefined();
  expect(cache.get(raw + ' ')).toBeUndefined();
  cache.get(raw)!.packet.commands.pop();
  expect(cache.get(raw)!.packet.commands).toHaveLength(64);
  cache.forget(raw);
  expect(cache.get(raw)).toBeUndefined();
});
