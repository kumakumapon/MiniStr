import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { createFourArmyState, applyFourArmyCommand } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { OpportunityReview, opportunity } from './cpu-opportunities';
import { applyFieldOrder } from './cpu-field';

const actor = 'army1';
function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
function board() {
  const map = fourCpuMap();
  map.units[1]!.position = { x: 4, y: 1 };
  map.board.terrain[1]![3] = { kind: 'city', capturePoints: 20 };
  return map;
}
const move = { actor, type: 'move', unitId: 'u1', destination: { x: 3, y: 1 } } as const;
it('records the attack and capture alternatives of a postponed move without changing the match', () => {
  const state = value(createFourArmyState(board()));
  const copy = structuredClone(state);
  const wait = { actor, type: 'wait', unitId: 'u1' } as const;
  const next = value(applyFourArmyCommand(state, wait));
  const review = new OpportunityReview();
  review.record(state, next, move, wait, wait, 3);
  expect(review.delays[0]?.option).toMatchObject({ targets: ['u2'], capture: 'city' });
  expect(opportunity(state, actor, 'u1', { x: 7, y: 7 })).toBeUndefined();
  expect(state).toEqual(copy);
});
it('separates available alternate firing positions from actual later orders', () => {
  const map = board();
  map.units.push(fourCpuUnit('u5', actor, { x: 3, y: 2 }, 'tank'));
  const state = value(createFourArmyState(map));
  const base = { ...move, unitId: 'u5' };
  const next = value(applyFourArmyCommand(state, move));
  const review = new OpportunityReview();
  review.record(state, next, base, move, move, 1);
  const row = review.reroutes[0]!;
  expect(row).toMatchObject({ intended: { targets: ['u2'] }, targets: ['u2', 'u4'], lost: [], actual: [] });
  const alt = { ...base, destination: { x: 4, y: 2 } };
  const moved = value(applyFourArmyCommand(next, alt));
  review.record(next, moved, alt, alt, alt, 2);
  expect(row.actual).toEqual([alt]);
});
it('counts pending actions once, excluding a unit that already waited', () => {
  const map = board();
  map.players[actor].gold = 6000;
  map.board.terrain[2]![2] = { kind: 'factory', capturePoints: 20, owner: actor };
  map.board.terrain[1]![1] = { kind: 'factory', capturePoints: 20, owner: actor };
  map.units.push(fourCpuUnit('u5', actor, { x: 1, y: 2 }));
  const state = value(applyFourArmyCommand(value(createFourArmyState(map)), { actor, type: 'wait', unitId: 'u5' }));
  const c = { actor, type: 'produce', kind: 'infantry', factory: { x: 1, y: 1 } } as const;
  const { next, applied } = applyFieldOrder(state, c);
  const review = new OpportunityReview();
  review.record(state, next, c, c, applied, 2);
  expect(review.collisions[0]?.otherSites).toMatchObject([{ factory: { x: 2, y: 2 }, sameKind: true, visible: true }]);
  expect(review.collisions[0]?.idle).toEqual([{ id: 'u1', moved: false, canMove: true, canAttack: true, canCapture: true }]);
});
