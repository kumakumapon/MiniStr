import { expect, it } from 'vitest';
import { createExpandedBattleMap, type ExpandedBattleOptions } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import type { FourArmyId } from '../game/fourArmyFoundation';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION, type FourArmyCpuVersion } from './fourArmyCpuVersion';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
const sites = ['army1', 'army2', 'army3', 'army4'] as const;
const options = { sourceMapId: 'four-homelands', layoutVersion: 28, seed: 19817, setupVersion: 2, ending: 'standard', rules: { version: 2, tactics: true } } as const;
function decide(state: FourArmyState, version: FourArmyCpuVersion = FOUR_ARMY_LATEST_CPU_VERSION) {
  const actor = state.round.order[state.round.index]!;
  const view = value(observeFourArmy(state, actor));
  const cmd = chooseFourArmyCpuCommand(view, { difficulty: 'normal', policy: 'balanced' }, version)!;
  expect(applyFourArmyCommand(state, cmd).ok).toBe(true);
  return cmd;
}

function passThreat(siteArmies: readonly FourArmyId[], overrides: ExpandedBattleOptions = {}) {
  const map = value(createExpandedBattleMap({ ...options, order: siteArmies, siteArmies, ...overrides }));
  const state = value(applyFourArmyCommand(value(createFourArmyState(map)), { type: 'endTurn', actor: siteArmies[0]! }));
  // An adjacent capturer and a more expensive target are both visible from the ridge.
  return { ...state, units: state.units.map((u) => (u.id === 'u1' ? { ...u, position: { x: 12, y: 1 } } : u.id === 'u3' ? { ...u, position: { x: 11, y: 2 } } : u)) };
}
it.each([0, 1])('prioritizes the visible capturer next to the northeast HQ with site shift %i', (shift) => {
  expect(FOUR_ARMY_LATEST_CPU_VERSION).toBe('four-army-cpu-v27');
  const rotated = [...sites.slice(shift), ...sites.slice(0, shift)];
  const state = passThreat(rotated);
  expect(decide(state, 'four-army-cpu-v22')).toMatchObject({ type: 'attack', actor: rotated[1], targetId: 'u3' });
  expect(decide(state, 'four-army-cpu-v23')).toMatchObject({ type: 'attack', actor: rotated[1], targetId: 'u1' });
  expect(decide(state)).toMatchObject({ type: 'attack', actor: rotated[1], targetId: 'u1' });
});
it('retains v22 orders for other layouts, teams, trial rules and deadlines', () => {
  for (const overrides of [
    { layoutVersion: 27 },
    { ending: 'short' },
    { allianceRules: 1, teams: { army1: 'army1', army2: 'army2', army3: 'army1', army4: 'army2' } },
    { rules: { ...options.rules, deploymentMove: 1 } },
  ] as const) {
    const state = passThreat(sites, overrides);
    expect(decide(state)).toEqual(decide(state, 'four-army-cpu-v22'));
  }
});

it('enters an open enemy HQ and starts capture before an unrelated attack in the offensive phase', () => {
  let initial = value(createFourArmyState(value(createExpandedBattleMap(options))));
  const positions: Record<string, { x: number; y: number }> = { u1: { x: 12, y: 1 }, u3: { x: 10, y: 1 }, u10: { x: 11, y: 1 } };
  function positionAt(round: number) {
    while (initial.round.round < round || initial.round.order[initial.round.index] !== 'army1') {
      initial = value(applyFourArmyCommand(initial, { actor: initial.round.order[initial.round.index]!, type: 'endTurn' }));
    }
    return { ...initial, units: initial.units.map((unit) => (positions[unit.id] ? { ...unit, position: positions[unit.id] } : unit)) };
  }
  const early = positionAt(20);
  expect(decide(early)).toEqual(decide(early, 'four-army-cpu-v22'));
  const state = positionAt(21);
  expect(decide(state, 'four-army-cpu-v22')).toMatchObject({ type: 'attack', targetId: 'u10' });
  const step = decide(state);
  expect(step).toEqual({ actor: 'army1', type: 'move', unitId: 'u1', destination: state.capitals.army2 });
  const entered = value(applyFourArmyCommand(state, step));
  const claim = decide(entered);
  expect(claim).toEqual({ actor: 'army1', type: 'capture', unitId: 'u1' });
  const captured = value(applyFourArmyCommand(entered, claim));
  expect(captured.board.terrain[1]![13]!.capturePoints).toBe(10);
});

it.each([0, 1])('covers the empty pass HQ when the observed infantry reaches the next tile, shift %i', (shift) => {
  const rotated = [...sites.slice(shift), ...sites.slice(0, shift)];
  const initial = passThreat(rotated);
  const actor = rotated[1]!;
  const threat = (x: number, y: number) => ({
    ...initial,
    units: initial.units.map((u) => (u.id === 'u1' ? { ...u, position: { x, y } } : u.id === 'u3' ? { ...u, position: { x: 5, y: 2 } } : u)),
  });
  const adjacent = threat(14, 1);
  expect(value(observeFourArmy(adjacent, actor)).units.some((u) => u.id === 'u1')).toBe(true);
  expect(decide(adjacent)).toEqual({ actor, type: 'move', unitId: 'u10', destination: adjacent.capitals[actor] });
  const distant = threat(11, 2);
  expect(decide(distant)).toMatchObject({ actor, type: 'attack', targetId: 'u1' });
});

it('moves the northeast factory occupant first when the pass is safe and production has room', () => {
  const start = value(createFourArmyState(value(createExpandedBattleMap(options))));
  const state = value(applyFourArmyCommand(start, { type: 'endTurn', actor: 'army1' }));
  const ready = {
    ...state,
    units: state.units.map((u) => {
      if (u.id === 'u6') return { ...u, position: { x: 12, y: 4 } };
      if (u.id === 'u7') return { ...u, position: state.capitals.army2 };
      return u.owner === 'army2' ? { ...u, hasMoved: true, hasActed: true } : u;
    }),
  };
  expect(ready.board.terrain[4]![12]).toMatchObject({ kind: 'factory', owner: 'army2' });
  expect(decide(ready, 'four-army-cpu-v24')).toMatchObject({ type: 'move', unitId: 'u7' });
  const move = decide(ready);
  expect(move).toMatchObject({ type: 'move', unitId: 'u6' });
  const next = value(applyFourArmyCommand(ready, move));
  expect(next.units.some((u) => u.position?.x === 12 && u.position.y === 4)).toBe(false);
});

it('prioritizes the visible defender next to a rival HQ in the final push', () => {
  let state = value(createFourArmyState(value(createExpandedBattleMap(options))));
  while (state.round.round < 21) {
    state = value(applyFourArmyCommand(state, { actor: state.round.order[state.round.index]!, type: 'endTurn' }));
  }
  const positions: Record<string, { x: number; y: number }> = {
    u1: { x: 11, y: 2 },
    u5: { x: 10, y: 1 },
    u6: { x: 12, y: 1 },
    u7: { x: 8, y: 1 },
  };
  const ready = {
    ...state,
    units: state.units.map((unit) => ({
      ...unit,
      ...(positions[unit.id] ? { position: positions[unit.id] } : {}),
      ...(unit.owner === 'army1' && unit.id !== 'u5' ? { hasMoved: true, hasActed: true } : {}),
    })),
  };
  expect(decide(ready, 'four-army-cpu-v24')).toMatchObject({ type: 'attack', unitId: 'u5', targetId: 'u7' });
  expect(decide(ready)).toMatchObject({ type: 'attack', unitId: 'u5', targetId: 'u6' });
});

it('covers an occupied HQ before the late assault without changing v25 target selection', () => {
  let state = value(createFourArmyState(value(createExpandedBattleMap(options))));
  while (state.round.round < 12 || state.round.order[state.round.index] !== 'army1') {
    state = value(applyFourArmyCommand(state, { actor: state.round.order[state.round.index]!, type: 'endTurn' }));
  }
  const positions: Record<string, { x: number; y: number }> = {
    u1: state.capitals.army2,
    u2: { x: 11, y: 2 },
    u5: { x: 10, y: 1 },
    u6: { x: 12, y: 1 },
    u7: { x: 8, y: 1 },
  };
  const ready = {
    ...state,
    units: state.units.map((unit) => ({
      ...unit,
      ...(positions[unit.id] ? { position: positions[unit.id] } : {}),
      ...(unit.owner === 'army1' && unit.id !== 'u5' ? { hasMoved: true, hasActed: true } : {}),
    })),
  };
  expect(decide(ready, 'four-army-cpu-v25')).toMatchObject({ type: 'attack', unitId: 'u5', targetId: 'u7' });
  expect(decide(ready)).toMatchObject({ type: 'attack', unitId: 'u5', targetId: 'u6' });
});

it('prioritizes a capturer at the southeast bridge factory with room to reinforce', () => {
  let state = value(createFourArmyState(value(createExpandedBattleMap(options))));
  while (state.round.round < 6 || state.round.order[state.round.index] !== 'army4') {
    state = value(applyFourArmyCommand(state, { actor: state.round.order[state.round.index]!, type: 'endTurn' }));
  }
  state.board.terrain[11]![11]!.owner = 'army4';
  state.players.army4.gold = 8000;
  for (const unit of state.units) if (unit.owner === 'army4') unit.hasActed = unit.hasMoved = true;
  const order = { type: 'produce', actor: 'army4', factory: { x: 11, y: 11 } };
  expect(decide(state, 'four-army-cpu-v25')).toEqual({ ...order, kind: 'tank' });
  expect(decide(state)).toEqual({ ...order, kind: 'infantry' });
});
