import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { applyFourArmyCommand, createFourArmyState, type FourArmyCommand } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import type { Opportunity } from './cpu-interception';
import { assignments, exposure } from './cpu-turn-planning';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const actor = 'army1';
const end = { actor, type: 'endTurn' } as const;

it('requires two ready capturers and two compatible orders within the deadline', () => {
  const map = fourCpuMap();
  const factory = { x: 2, y: 1 };
  map.board.terrain[1]![2] = { kind: 'factory', capturePoints: 20 };
  map.units.push(fourCpuUnit('u5', actor, { x: 2, y: 2 }));
  const state = value(createFourArmyState(map));
  const frame = { state, step: 1, actor, applied: end } as const;
  const before = structuredClone(state);
  const result = assignments(frame, factory, 'army2', 10);
  expect(result.pairs.filter((p) => p.factoryFirst)).toMatchObject([
    { worker: 'u1', advance: 'u5' },
    { worker: 'u5', advance: 'u1' },
  ]);
  expect(result.pairs.some((p) => !p.factoryFirst)).toBe(true);
  expect(result.pairs.every((p) => p.destination.x !== 2 || p.destination.y !== 1)).toBe(true);
  expect(assignments(frame, factory, 'army2', 1).pairs).toEqual([]);
  expect(() => assignments(frame, factory, 'army7', 10)).toThrow('Invalid operation target');
  expect(state).toEqual(before);
  const spent = value(applyFourArmyCommand(state, { actor, type: 'wait', unitId: 'u5' }));
  expect(assignments({ ...frame, state: spent }, factory, 'army2', 10).pairs).toEqual([]);
});

function approach(helper: boolean) {
  const map = fourCpuMap();
  map.units[1] = fourCpuUnit('u2', 'army2', { x: 6, y: 1 }, 'artillery');
  if (helper) map.units.push(fourCpuUnit('u5', actor, { x: 2, y: 2 }));
  let state = value(createFourArmyState(map));
  const history: Opportunity[] = [];
  function add(applied: FourArmyCommand) {
    history.push({ actor: applied.actor, applied, state, step: history.length + 1 });
    state = value(applyFourArmyCommand(state, applied));
  }
  for (const army of map.order) add({ actor: army, type: 'endTurn' });
  add({ actor, type: 'move', unitId: 'u1', destination: { x: 3, y: 1 } });
  add(end);
  add({ actor: 'army2', type: 'attack', unitId: 'u2', targetId: 'u1', weaponSlot: 0 });
  return history;
}

it('uses the turn before entry and separates unseen artillery from a retrospective placement', () => {
  const history = approach(true);
  const snapshot = structuredClone(history);
  expect(exposure(history, 'u1', 'u2', 7)).toMatchObject({ entry: 5, by: 'capturer', primary: true, start: 1, next: 5, visible: false, relocated: { helper: 'u5', stay: false } });
  expect(history).toEqual(snapshot);
});
it('does not use the approaching unit as its own escort or invent a previous turn', () => {
  const history = approach(false);
  expect(exposure(history, 'u1', 'u2', 7)).toMatchObject({ placed: 0, replayed: 0 });
  expect(exposure(history.slice(4), 'u1', 'u2', 3)).not.toHaveProperty('start');
});

it('attributes entry to the gun when the capturer stayed outside its original range', () => {
  const map = fourCpuMap();
  map.units[1] = fourCpuUnit('u2', 'army2', { x: 6, y: 1 }, 'artillery');
  let state = value(createFourArmyState(map));
  const history: Opportunity[] = [];
  for (const applied of [
    end,
    { actor: 'army2', type: 'move', unitId: 'u2', destination: { x: 4, y: 1 } },
    { actor: 'army2', type: 'endTurn' },
    { actor: 'army3', type: 'endTurn' },
    { actor: 'army4', type: 'endTurn' },
    end,
    { actor: 'army2', type: 'attack', unitId: 'u2', targetId: 'u1', weaponSlot: 0 },
  ] as const) {
    history.push({ actor: applied.actor, applied, state, step: history.length + 1 });
    state = value(applyFourArmyCommand(state, applied));
  }
  expect(exposure(history, 'u1', 'u2', 7)).toMatchObject({ by: 'artillery', entry: 2, start: 1, next: 6 });
});
