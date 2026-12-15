import { expect, it } from 'vitest';
import { fourCpuMap } from '../src/ai/fourArmyCpu.fixture';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import type { GameResult } from '../src/game';
import { createFourArmyState, applyFourArmyCommand, observeFourArmy } from '../src/game/fourArmyEngine';
import { ApproachTracker, walkingTurns, checkEntry } from './cpu-approach';
import { explainFourArmyDecision, type ScoredOrder } from './cpu-diagnostics';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
const actor = 'army1',
  unitId = 'u1';
const entry = { actor, type: 'move', unitId, destination: { x: 7, y: 0 } } as const;
const wait = { actor, type: 'wait', unitId } as const;
function fixture() {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 7, y: 4 };
  return map;
}

it('counts whole turns, including unused movement and impassable terrain', () => {
  const s = value(createFourArmyState(fixture()));
  const v = fourArmyPlanningView(value(observeFourArmy(s, actor)));
  const row = v.board.terrain[0]!;
  for (const x of [2, 3, 4]) row[x] = { kind: 'mountain' };
  v.board.terrain[1] = row.map(() => ({ kind: 'sea' }));
  const turns = walkingTurns(v, v.units[0]!, [{ x: 4, y: 0 }]);
  expect(turns.get('1,0')).toBe(3);
  expect(turns.get('4,0')).toBe(0);
  expect(turns.has('0,2')).toBe(false);
});
it('tracks arrival and the separate capture on the same turn, then stops', () => {
  const state = value(createFourArmyState(fixture()));
  const moved = value(applyFourArmyCommand(state, entry));
  const tracker = new ApproachTracker();
  expect(tracker.record(value(observeFourArmy(state, actor)), state, moved, entry, 1, [])).toMatchObject({ before: 1, after: 0, reason: 'advanced' });
  expect(tracker.summary.start).toBeNull();
  const capture = { actor, type: 'capture', unitId } as const;
  const next = value(applyFourArmyCommand(moved, capture));
  tracker.record(value(observeFourArmy(moved, actor)), moved, next, capture, 2, []);
  expect(tracker.summary).toMatchObject({ opening: { army1: 1 }, arrival: { step: 1, round: 1 }, start: { step: 2, round: 1 }, actions: { advanced: 1 } });
  expect(tracker.record(value(observeFourArmy(state, actor)), state, moved, entry, 3, [])).toBeUndefined();
});
it('tests a passed-over entry against the original board without applying it to the match', () => {
  const state = value(createFourArmyState(fixture()));
  const copy = structuredClone(state);
  const next = value(applyFourArmyCommand(state, wait));
  const tracker = new ApproachTracker();
  const o = value(observeFourArmy(state, actor));
  expect(tracker.record(o, state, next, wait, 1, [{ command: entry, score: 10, factors: [] }])).toMatchObject({
    reason: 'outscored',
    entry: 'can-start',
    alternative: { score: 10 },
  });
  expect(tracker.summary.arrival).toBeNull();
  expect(tracker.summary.entries).toEqual({ 'can-start': 1 });
  expect(new ApproachTracker().record(o, state, next, wait, 1, [])).toMatchObject({ reason: 'unranked' });
  expect(state).toEqual(copy);
});
it.each(['occupancy', 'movement-budget', 'zoc'])('distinguishes %s from a lower score', (cause) => {
  const map = fixture();
  if (cause === 'occupancy') map.units[1]!.position = { x: 5, y: 0 };
  if (cause === 'movement-budget') map.units[0]!.fuel = 1;
  if (cause === 'zoc') {
    map.units[1]!.position = { x: 5, y: 1 };
  }
  const state = value(createFourArmyState(map));
  const next = value(applyFourArmyCommand(state, wait));
  const observation = value(observeFourArmy(state, actor));
  if (cause === 'zoc') {
    observation.rules = { version: 2, tactics: true };
    observation.extensions = { recon: { remaining: 2, centers: [] }, fortifications: [], repairReserve: 0, weatherSeed: 42 };
  }
  const row = new ApproachTracker().record(observation, state, next, wait, 1, []);
  expect(row).toMatchObject({ reason: 'restricted', blocked: cause });
  if (cause !== 'zoc') expect(checkEntry(state, entry)).not.toBe('can-start');
});
it('preserves CPU order and top scores when retaining the full ranking', () => {
  const o = value(observeFourArmy(value(createFourArmyState(fixture())), actor));
  const options = { difficulty: 'normal', policy: 'balanced' } as const;
  const ranking: ScoredOrder[] = [];
  const decision = explainFourArmyDecision(o, options, 'four-army-cpu-v26', false, ranking);
  expect(decision).toEqual(explainFourArmyDecision(o, options, 'four-army-cpu-v26'));
  expect(ranking.length).toBeGreaterThan(3);
  expect(ranking).toContainEqual(expect.objectContaining({ command: entry }));
});
it('retains the capture score when another action is chosen on the enemy HQ', () => {
  const moved = value(applyFourArmyCommand(value(createFourArmyState(fixture())), entry));
  const next = value(applyFourArmyCommand(moved, wait));
  const tracker = new ApproachTracker();
  const alternative = { command: { actor, type: 'capture', unitId } as const, score: 2000, factors: [] };
  expect(tracker.record(value(observeFourArmy(moved, actor)), moved, next, wait, 2, [alternative])).toMatchObject({ deferredCapture: alternative });
  expect(tracker.summary.start).toBeNull();
});
