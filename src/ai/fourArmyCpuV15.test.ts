import { expect, it } from 'vitest';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../game/fourArmyFoundation';
import { valueOf } from '../game/operations.fixture';
import { manhattanDistance } from '../game/terrain';
import { unitStats } from '../game/units';
import { chooseFourArmyCpuCommand, isObservedFourArmyCommand } from './fourArmyCpu';

const solo = { army1: 'army1', army2: 'army2', army3: 'army2', army4: 'army2' } as const;
const rules = { version: 2, tactics: true } as const;
const options = { difficulty: 'normal', policy: 'balanced' } as const;
const active = (state: FourArmyState) => state.round.order[state.round.index]!;
const end = (state: FourArmyState) => valueOf(applyFourArmyCommand(state, { actor: active(state), type: 'endTurn' }));
const plan = (state: FourArmyState, version: 'four-army-cpu-v14' | 'four-army-cpu-v15' = 'four-army-cpu-v15') =>
  chooseFourArmyCpuCommand(valueOf(observeFourArmy(state, 'army1')), options, version)!;

it.each([3, 4] as const)('continues normal production beyond eight until the authorized twelve in %i-army play', (count) => {
  const map = valueOf(
    createExpandedBattleMap({
      sourceMapId: 'outpost',
      participants: FOUR_ARMY_IDS.slice(0, count),
      teams: solo,
      allianceRules: 1,
      ending: 'standard',
      rules,
      setupVersion: 2,
      handicap: { version: 1, mode: 'manual', teams: { army1: { gold: 40000, units: 4 } } },
    }),
  );
  let state = valueOf(createFourArmyState(map));
  const finishActions = () => {
    state = { ...state, units: state.units.map((unit) => (unit.owner === 'army1' ? { ...unit, hasMoved: true, hasActed: true } : unit)) };
  };
  const ownCount = () => state.units.filter((unit) => unit.owner === 'army1').length;
  expect(state.setup?.unitLimitPerArmy).toBe(12);
  expect(ownCount()).toBe(8);
  finishActions();
  expect(plan(state, 'four-army-cpu-v14')).toEqual({ actor: 'army1', type: 'endTurn' });
  expect(plan(state)).toMatchObject({ actor: 'army1', type: 'produce' });
  for (let i = 0; i < 150 && ownCount() < 12; i++) {
    if (active(state) !== 'army1') state = end(state);
    else {
      const command = plan(state);
      expect(isObservedFourArmyCommand(valueOf(observeFourArmy(state, 'army1')), command)).toBe(true);
      state = valueOf(applyFourArmyCommand(state, command));
    }
  }
  expect(ownCount()).toBe(12);
  finishActions();
  expect(plan(state)).toEqual({ actor: 'army1', type: 'endTurn' });
});

it('covers the lone headquarters when a visible enemy capturer approaches', () => {
  const map = valueOf(createExpandedBattleMap({ sourceMapId: 'outpost', teams: solo, allianceRules: 1, ending: 'standard', rules }));
  const initial = valueOf(createFourArmyState(map));
  const tank = initial.units.find((unit) => unit.owner === 'army1' && unit.kind === 'tank')!;
  const infantry = initial.units.find((unit) => unit.owner === 'army2' && unit.kind === 'infantry')!;
  const state = {
    ...initial,
    units: [...initial.units.filter((unit) => unit.owner !== 'army1' && unit.id !== infantry.id), { ...tank, position: { x: 3, y: 3 } }, { ...infantry, position: { x: 2, y: 5 } }],
    players: { ...initial.players, army1: { ...initial.players.army1, gold: 0 } },
  };
  const guard = plan(state);
  expect(guard).toMatchObject({ type: 'move', unitId: tank.id, destination: state.capitals.army1 });
  const defended = valueOf(applyFourArmyCommand(state, guard));
  expect(plan(defended)).toMatchObject({ type: 'wait', unitId: tank.id });
});

it('advances to an enemy headquarters once a lone outpost has secured a second factory', () => {
  const map = valueOf(createExpandedBattleMap({ sourceMapId: 'outpost', teams: solo, allianceRules: 1, ending: 'standard', rules }));
  const initial = valueOf(createFourArmyState(map));
  const infantry = initial.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry')!;
  initial.board.terrain[4]![5]!.owner = 'army1';
  expect(initial.board.terrain[4]![5]!.kind).toBe('factory');
  const enemyCapital = initial.capitals.army2;
  const position = { x: enemyCapital.x - 1, y: enemyCapital.y };
  const state = {
    ...initial,
    units: [...initial.units.filter((unit) => unit.owner !== 'army1' && (unit.owner !== 'army2' || manhattanDistance(unit.position!, position) > 1)), { ...infantry, position }],
    players: { ...initial.players, army1: { ...initial.players.army1, gold: 0 } },
  };
  const advance = plan(state);
  expect(advance).toMatchObject({ type: 'move', unitId: infantry.id, destination: enemyCapital });
  const next = valueOf(applyFourArmyCommand(state, advance));
  expect(plan(next)).toMatchObject({ type: 'capture', unitId: infantry.id });
});

it('keeps an APC with a low-fuel occupying unit in a lone outpost army', () => {
  const map = valueOf(createExpandedBattleMap({ sourceMapId: 'outpost', teams: solo, allianceRules: 1, ending: 'standard', rules }));
  let state = valueOf(createFourArmyState(map));
  const soldier = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry')!;
  const position = { x: 5, y: 5 };
  state = {
    ...state,
    units: [
      ...state.units.filter((unit) => unit.owner !== 'army1'),
      { ...soldier, position, fuel: 4, hasMoved: true, hasActed: true },
      { id: 'supply', owner: 'army1', kind: 'apc', position: { x: 5, y: 7 }, hp: 100, fuel: unitStats.apc.fuel, hasMoved: false, hasActed: false },
    ],
    players: { ...state.players, army1: { ...state.players.army1, gold: 0 } },
  };
  const order = plan(state);
  expect(order).toMatchObject({ type: 'move', unitId: 'supply' });
  state = valueOf(applyFourArmyCommand(state, order));
  expect(manhattanDistance(state.units.find((unit) => unit.id === 'supply')!.position!, position)).toBe(1);
  while (state.round.round < 2 || active(state) !== 'army1') state = end(state);
  expect(state.units.find((unit) => unit.id === soldier.id)?.fuel).toBeGreaterThan(4);
});

it('directs a lone frontier infantry to a reachable neutral factory during the opening', () => {
  const sourceMapId = 'frontier';
  const map = valueOf(
    createExpandedBattleMap({ sourceMapId, layoutVersion: latestExpandedBattleLayout(sourceMapId, 4), teams: solo, allianceRules: 1, ending: 'standard', rules }),
  );
  let state = valueOf(createFourArmyState(map));
  while (state.round.round < 3 || active(state) !== 'army1') state = end(state);
  const unit = state.units.find((soldier) => soldier.owner === 'army1' && soldier.kind === 'infantry')!;
  const factory = { x: 5, y: 5 };
  state.board.terrain[factory.y]![factory.x] = { kind: 'factory', capturePoints: 20 };
  state = {
    ...state,
    units: [...state.units.filter((soldier) => soldier.owner !== 'army1'), { ...unit, position: { x: 4, y: 5 } }],
    players: { ...state.players, army1: { ...state.players.army1, gold: 0 } },
  };
  const approach = plan(state);
  expect(approach).toMatchObject({ type: 'move', unitId: unit.id, destination: factory });
  state = valueOf(applyFourArmyCommand(state, approach));
  const occupy = plan(state);
  expect(occupy).toMatchObject({ type: 'capture', unitId: unit.id });
  state = valueOf(applyFourArmyCommand(state, occupy));
  expect(state.board.terrain[factory.y]![factory.x]?.capturePoints).toBe(10);
  while (state.round.round < 4 || active(state) !== 'army1') state = end(state);
  const complete = plan(state);
  expect(complete).toMatchObject({ type: 'capture', unitId: unit.id });
  expect(valueOf(applyFourArmyCommand(state, complete)).board.terrain[factory.y]![factory.x]?.owner).toBe('army1');
});

it('keeps a depleted infantry squad beside a friendly depot while the escort operates on the frontier', () => {
  const map = valueOf(
    createExpandedBattleMap({ sourceMapId: 'frontier', layoutVersion: latestExpandedBattleLayout('frontier', 4), teams: solo, allianceRules: 1, ending: 'standard', rules }),
  );
  let state = valueOf(createFourArmyState(map));
  while (state.round.round < 3 || active(state) !== 'army1') state = end(state);
  const soldier = state.units.find((u) => u.owner === 'army1' && u.kind === 'infantry')!;
  state.board.terrain[5]![4] = { kind: 'supplyDepot', owner: 'army1', capturePoints: 20 };
  state.board.terrain[5]![5] = { kind: 'plain' };
  state.units = [
    ...state.units.filter((u) => u.owner !== 'army1'),
    { ...soldier, position: { x: 5, y: 5 }, fuel: 2, hasActed: true, hasMoved: true },
    { id: 'escort', kind: 'apc', owner: 'army1', position: { x: 5, y: 7 }, hp: 100, hasActed: false, hasMoved: false },
  ];
  state.players.army1.gold = 0;
  const view = valueOf(observeFourArmy(state, 'army1'));
  for (const version of ['four-army-cpu-v28', 'four-army-cpu-v29'] as const) {
    const order = chooseFourArmyCpuCommand(view, options, version)!;
    expect(isObservedFourArmyCommand(view, order)).toBe(true);
    expect(valueOf(applyFourArmyCommand(state, order)).units.find((u) => u.id === soldier.id)?.position).toEqual({ x: 5, y: 5 });
  }
  while (state.round.round < 4 || active(state) !== 'army1') state = end(state);
  expect(state.units.find((u) => u.id === soldier.id)?.fuel).toBe(unitStats.infantry.fuel);
});
