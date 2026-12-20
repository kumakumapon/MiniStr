import { fourArmyCombatMap } from '../src/game/fourArmyCombat.fixture';
import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { analyzeTrace } from './cpu-analysis';
import { InitiativeReview, lostOptions } from './cpu-initiative';
import { entryAdvice, scoutEntry } from './cpu-scout';
import { rotateOrder, seatResults } from './cpu-seats';

const actor = 'army1';
const armies = ['army1', 'army2', 'army3', 'army4'];
function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
it('crosses every site with each turn ordinal and distinguishes deadline wins', () => {
  const rows = armies.map((_, i) => ({
    setup: { seed: 1, multi: 'four-homelands', order: rotateOrder(armies, true, i), siteArmies: rotateOrder(armies, false, 1) },
    result: i ? 'victory' : 'deadline',
    winner: 'army4',
  }));
  const table = seatResults(rows);
  expect(table.matrix.flat().every((c) => c.games === 1)).toBe(true);
  expect(table.matrix[2]?.[0]).toEqual({ games: 1, wins: 1, naturalWins: 0 });
  expect(table.winsByArmy).toEqual([0, 0, 0, 4]);
  expect(() => seatResults([...rows, ...rows])).toThrow('Duplicate');
  expect(() => rotateOrder(armies, false, 4)).toThrow('offset');
  expect(armies[0]).toBe(actor);
});
it('keeps sight loss separate from a removed target and an occupied destination', () => {
  const map = fourCpuMap();
  map.units.push(fourCpuUnit('u5', actor, { x: 2, y: 1 }));
  const state = value(createFourArmyState(map));
  const o = value(observeFourArmy(state, actor));
  const start = { actor, start: 1, round: 1, unitId: 'u1', target: 'army2' as const, forward: ['2,1'], shots: ['u2', 'u8'] } as const;
  const diff = lostOptions({ ...start, forward: [...start.forward], shots: [...start.shots] }, o, [], new Set(), state);
  expect(diff.removed.map((t) => t.reason)).toEqual(['unseen', 'gone']);
  expect(diff.occupied).toEqual([{ unitId: 'u5', tile: '2,1' }]);
});
it('checks a new friendly blocker before the original capturer moves', () => {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 7, y: 4 };
  map.units.push(fourCpuUnit('u5', actor, { x: 6, y: 1 }, 'tank'));
  const state = value(createFourArmyState(map));
  const move = { actor, type: 'move', unitId: 'u5', destination: { x: 7, y: 0 } } as const;
  const tracker = new InitiativeReview();
  tracker.record(state, move, 10, 1);
  const after = value(applyFourArmyCommand(state, move));
  tracker.record(after, { actor, type: 'wait', unitId: 'u1' }, 10, 2);
  expect(tracker.turns[0]).toMatchObject({ unitId: 'u1', remaining: [], restored: [{ unitId: 'u5', tile: '7,0', route: true }] });
});
it('only permits the first reservation control with protect alone', () => {
  const setup = { type: 'setup', multi: 'four-homelands', operations: true, cpu: 'four-army-cpu-v26', operationMode: 'route', factoryMode: 'keep', firstOpening: true };
  for (const opts of [{ openingMode: 'push' }, { openingMode: 'protect', retain: true }]) {
    expect(() => analyzeTrace([JSON.stringify({ ...setup, ...opts })])).toThrow('Invalid first opening trial');
  }
});
it('uses only observed guns, checks available time and leaves recon charges unchanged in the original game', () => {
  const map = fourCpuMap();
  map.units[1] = fourCpuUnit('u2', 'army2', { x: 6, y: 1 }, 'artillery');
  const state = value(createFourArmyState({ ...map, setup: fourArmyCombatMap(true).setup, rules: { version: 2, tactics: true } }));
  const destination = { x: 3, y: 1 };
  const applied = { type: 'move', actor, unitId: 'u1', destination } as const;
  const probe = scoutEntry({ state, actor, applied, step: 1 }, 10);
  expect(probe).toMatchObject({ mode: 'available', actual: { incoming: [] }, after: { incoming: ['u2'], reason: 'defer' } });
  expect(probe?.compare?.defer.hp).toBe(100);
  expect(state.extensions?.recon[actor].remaining).toBe(2);
  const scanned = value(applyFourArmyCommand(state, { type: 'recon', actor, center: destination }));
  expect(entryAdvice(value(observeFourArmy(scanned, actor)), 'u1', destination, 1).reason).toBe('deadline');
  expect(scoutEntry({ state: scanned, actor, applied, step: 2 }, 1)?.mode).toBe('covered');
});
it('isolates a saved scan from the two already consumed in the same turn', () => {
  const map = fourCpuMap();
  map.units[1] = fourCpuUnit('u2', 'army2', { x: 6, y: 1 }, 'artillery');
  let state = value(createFourArmyState({ ...map, setup: fourArmyCombatMap(true).setup, rules: { version: 2, tactics: true } }));
  for (const x of [0, 1]) state = value(applyFourArmyCommand(state, { actor, type: 'recon', center: { x, y: 0 } }));
  const applied = { type: 'move', actor, unitId: 'u1', destination: { x: 3, y: 1 } } as const;
  const probe = scoutEntry({ state, actor, applied, step: 3 }, 10);
  expect(probe).toMatchObject({ remaining: 0, mode: 'spentThisTurn', after: { incoming: [] } });
  expect(probe?.compare).toBeUndefined();
});
