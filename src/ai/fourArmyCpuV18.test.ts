import { expect, it } from 'vitest';
import { HOMELAND_DEFENSE_LAYOUT_VERSION, HOMELAND_ROUTES_LAYOUT_VERSION } from '../game/asymmetricFourSites';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { parseFourArmyArchive, serializeFourArmyArchive } from '../game/fourArmyArchive';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import { EXPANDED_TERRAIN_LAYOUT_VERSION, STRAIT_DUEL_LAYOUT_VERSION, STRAIT_SUPPLY_LAYOUT_VERSION } from '../game/replacementBattlefieldTerrain';
import { suppliedByDepot } from '../game/logistics';
import { samePosition } from '../game/terrain';
import { canUseLandingShore } from '../game/transportTrial';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from './fourArmyCpuVersion';
import { fourArmyPlanningView } from './fourArmyObservation';

const value = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const options = { difficulty: 'normal', policy: 'balanced' } as const;
const army = (state: FourArmyState) => state.round.order[state.round.index]!;
const end = (state: FourArmyState) => value(applyFourArmyCommand(state, { actor: army(state), type: 'endTurn' }));
const rules = { version: 2, tactics: true } as const;

it('puts a defender on each new duel capital and loads the original strait opening from a record', () => {
  const options = { sourceMapId: 'strait', participants: ['army1', 'army2'], rules } as const;
  const latest = value(createExpandedBattleMap({ ...options, layoutVersion: latestExpandedBattleLayout('strait', 2) }));
  const original = value(createExpandedBattleMap({ ...options, layoutVersion: EXPANDED_TERRAIN_LAYOUT_VERSION }));
  const defended = value(createExpandedBattleMap({ ...options, layoutVersion: STRAIT_DUEL_LAYOUT_VERSION }));
  expect(latest.match?.layoutVersion).toBe(STRAIT_SUPPLY_LAYOUT_VERSION);
  expect(defended.board).toEqual(original.board);
  expect(latest.units).toEqual(defended.units);
  const trial = { ...rules, transportTrial: 'coastal-beaches-v1' as const };
  for (const map of [latest, defended]) {
    const recorded = { ...map, rules: trial };
    const state = value(createFourArmyState(recorded));
    for (const [x, y] of [
      [3, 6],
      [13, 8],
      [14, 8],
    ] as const) {
      expect(state.board.terrain[y]![x]!.kind).toBe(map === latest ? 'beach' : original.board.terrain[y]![x]!.kind);
    }
    expect(value(parseFourArmyArchive(value(serializeFourArmyArchive(recorded, [], state)))).payload.state).toEqual(state);
  }
  expect(createExpandedBattleMap({ ...options, participants: ['army1', 'army2', 'army3'], layoutVersion: STRAIT_SUPPLY_LAYOUT_VERSION }).ok).toBe(false);
  for (const army of options.participants) {
    const engineer = latest.units.find((unit) => unit.owner === army && unit.kind === 'engineer')!;
    expect(engineer.position).toEqual(latest.capitals[army]);
    expect(original.units.find((unit) => unit.id === engineer.id)?.position).not.toEqual(engineer.position);
  }
  expect(latestExpandedBattleLayout('strait', 3)).toBe(EXPANDED_TERRAIN_LAYOUT_VERSION);
  expect(createExpandedBattleMap({ ...options, participants: ['army1', 'army2', 'army3'], layoutVersion: STRAIT_DUEL_LAYOUT_VERSION }).ok).toBe(false);
  const state = value(createFourArmyState(original));
  const parsed = value(parseFourArmyArchive(value(serializeFourArmyArchive(original, [], state))));
  expect(parsed.payload.map.match?.layoutVersion).toBe(EXPANDED_TERRAIN_LAYOUT_VERSION);
  expect(parsed.payload.state.units).toEqual(state.units);
});

it('allows the two new depots to supply the landing beaches after capture', () => {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      participants: ['army1', 'army2'],
      layoutVersion: STRAIT_SUPPLY_LAYOUT_VERSION,
      rules: { ...rules, transportTrial: 'coastal-beaches-v1' },
    }),
  );
  for (const [x, y, shoreY, army] of [
    [2, 5, 6, 'army2'],
    [14, 9, 8, 'army1'],
  ] as const) {
    expect(map.board.terrain[y]![x]).toEqual({ kind: 'supplyDepot', capturePoints: 20 });
    const state = value(createFourArmyState(map));
    expect(state.board.terrain[shoreY]![x]!.kind).toBe('beach');
    expect(suppliedByDepot(fourArmyPlanningView(value(observeFourArmy(state, army))), { x, y: shoreY }, 'red')).toBe(false);
    state.board.terrain[y]![x]!.owner = army;
    expect(suppliedByDepot(fourArmyPlanningView(value(observeFourArmy(state, army))), { x, y: shoreY }, 'red')).toBe(true);
  }
});

it('holds the guard on the strait capital during the opening', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'strait', participants: ['army1', 'army2'], layoutVersion: STRAIT_DUEL_LAYOUT_VERSION, rules }));
  const state = value(createFourArmyState(map));
  const guard = state.units.find((unit) => unit.owner === 'army1' && unit.position && samePosition(unit.position, state.capitals.army1))!;
  const observed = value(observeFourArmy(state, 'army1'));
  expect(chooseFourArmyCpuCommand(observed, options, 'four-army-cpu-v18')).toEqual({ actor: 'army1', type: 'wait', unitId: guard.id });
});

it.each([
  [HOMELAND_DEFENSE_LAYOUT_VERSION, 10],
  [HOMELAND_ROUTES_LAYOUT_VERSION, 11],
] as const)('completes the southern factory capture on layout %i', (layoutVersion, x) => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'four-homelands', layoutVersion, rules, ending: 'standard', setupVersion: 2 }));
  let state = value(createFourArmyState(map));
  while (state.round.round < 6 || army(state) !== 'army4') state = end(state);
  const unit = state.units.find((u) => u.owner === 'army4' && u.kind === 'infantry')!;
  const factory = { x, y: 11 };
  state = {
    ...state,
    units: [
      ...state.units.map((u) => (u.id === unit.id ? { ...u, position: factory, hp: 100 } : u)),
      { ...unit, id: 'landing-reinforcement', position: { x: 10, y: 10 }, hp: 80 },
      { ...unit, id: 'injured-reinforcement', position: { x: 10, y: 12 }, hp: 45 },
    ],
    players: { ...state.players, army4: { ...state.players.army4, gold: 0 } },
  };
  expect(state.board.terrain[factory.y]![factory.x]).toMatchObject({ kind: 'factory', capturePoints: 20 });
  const decision = chooseFourArmyCpuCommand(value(observeFourArmy(state, 'army4')), options, 'four-army-cpu-v18')!;
  expect(decision).toEqual({ actor: 'army4', type: 'capture', unitId: unit.id });
  state = value(applyFourArmyCommand(state, decision));
  expect(state.board.terrain[factory.y]![factory.x]!.capturePoints).toBeLessThan(20);
  do {
    state = end(state);
  } while (army(state) !== 'army4');
  const finish = chooseFourArmyCpuCommand(value(observeFourArmy(state, 'army4')), options, 'four-army-cpu-v18')!;
  expect(finish).toEqual(decision);
  expect(value(applyFourArmyCommand(state, finish)).board.terrain[factory.y]![factory.x]!.owner).toBe('army4');
});

it('secures the southern factory with the first island infantry from the unchanged opening', () => {
  const map = value(
    createExpandedBattleMap({ sourceMapId: 'four-homelands', rules, seed: 19817, ending: 'standard', setupVersion: 2, layoutVersion: HOMELAND_ROUTES_LAYOUT_VERSION }),
  );
  let state = value(createFourArmyState(map));
  for (let i = 0; i < 300 && state.round.round <= 3; i++) {
    const order = chooseFourArmyCpuCommand(value(observeFourArmy(state, army(state))), options, FOUR_ARMY_LATEST_CPU_VERSION)!;
    state = value(applyFourArmyCommand(state, order));
  }
  expect(state.round.round).toBe(4);
  expect(state.board.terrain[11]![11]).toMatchObject({ kind: 'factory', owner: 'army4' });
}, 15000);

it('attacks a visible capturer on its capital before the opponent can complete occupation', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'strait', participants: ['army1', 'army2'], layoutVersion: STRAIT_DUEL_LAYOUT_VERSION, rules }));
  const state = value(createFourArmyState(map));
  const guard = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'engineer')!;
  const intruder = state.units.find((unit) => unit.owner === 'army2' && unit.kind === 'infantry' && unit.position)!;
  const capital = state.capitals.army1;
  const contested = {
    ...state,
    units: state.units.map((unit) => {
      if (unit.id === guard.id) return { ...unit, position: { x: capital.x, y: capital.y + 1 } };
      if (unit.id === intruder.id) return { ...unit, position: capital };
      return unit;
    }),
  };
  const order = chooseFourArmyCpuCommand(value(observeFourArmy(contested, 'army1')), options, 'four-army-cpu-v18')!;
  expect(order).toMatchObject({ actor: 'army1', type: 'attack', unitId: guard.id, targetId: intruder.id });
  expect(applyFourArmyCommand(contested, order).ok).toBe(true);
});

it('fills an undefended capital when a visible capturer approaches the older strait layout', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'strait', participants: ['army1', 'army2'], layoutVersion: EXPANDED_TERRAIN_LAYOUT_VERSION, rules }));
  const state = value(createFourArmyState(map));
  const capital = state.capitals.army1;
  const friend = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry' && unit.position)!;
  const intruder = state.units.find((unit) => unit.owner === 'army2' && unit.kind === 'infantry' && unit.position)!;
  const approach = {
    ...state,
    units: state.units.map((unit) => {
      if (unit.id === friend.id) return { ...unit, position: { x: capital.x + 1, y: capital.y } };
      if (unit.id === intruder.id) return { ...unit, position: { x: capital.x, y: capital.y + 1 } };
      if (unit.owner !== 'army1') return unit;
      const position = unit.kind === 'engineer' ? { x: capital.x - 1, y: capital.y + 1 } : unit.position;
      return { ...unit, position, hasMoved: true, hasActed: true };
    }),
    players: { ...state.players, army1: { ...state.players.army1, gold: 0 } },
  };
  const order = chooseFourArmyCpuCommand(value(observeFourArmy(approach, 'army1')), options, 'four-army-cpu-v18')!;
  expect(order).toEqual({ actor: 'army1', type: 'move', unitId: friend.id, destination: capital });
  expect(applyFourArmyCommand(approach, order).ok).toBe(true);
});

it('uses a ground support step to leave enemy range during the trial', () => {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      layoutVersion: STRAIT_DUEL_LAYOUT_VERSION,
      participants: ['army1', 'army2'],
      rules: { ...rules, deploymentMove: 1 },
    }),
  );
  const state = value(createFourArmyState(map));
  const troop = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry' && unit.position)!;
  const enemy = state.units.find((unit) => unit.owner === 'army2' && unit.kind === 'infantry' && unit.position)!;
  const trial: FourArmyState = {
    ...state,
    units: state.units.map((unit) => {
      if (unit.id === enemy.id) return { ...unit, position: { x: 3, y: 3 } };
      if (unit.id === troop.id) return { id: unit.id, kind: 'apc', owner: unit.owner, hp: 100, position: { x: 2, y: 3 }, hasMoved: true, hasActed: true, deploymentStep: true };
      return unit.owner === 'army1' ? { ...unit, hasMoved: true, hasActed: true } : unit;
    }),
    players: { ...state.players, army1: { ...state.players.army1, gold: 0 } },
  };
  const order = chooseFourArmyCpuCommand(value(observeFourArmy(trial, 'army1')), options, 'four-army-cpu-v18')!;
  expect(order).toMatchObject({ actor: 'army1', type: 'move', unitId: troop.id });
  expect(value(applyFourArmyCommand(trial, order)).units.find((unit) => unit.id === troop.id)?.deploymentStep).toBe(false);
});

it.each([
  { trial: false, decided: 14, expectedSteps: 0 },
  { trial: true, decided: 12, expectedSteps: 3 },
])(
  'plays the same strait opening with the deployment trial set to $trial',
  ({ trial, decided, expectedSteps }) => {
    const map = value(
      createExpandedBattleMap({
        sourceMapId: 'strait',
        layoutVersion: STRAIT_DUEL_LAYOUT_VERSION,
        participants: ['army1', 'army2'],
        seed: 19311,
        ending: 'short',
        setupVersion: 1,
        rules: { ...rules, ...(trial ? { deploymentMove: 1 } : {}) },
      }),
    );
    let state = value(createFourArmyState(map));
    let steps = 0;
    for (let count = 0; count < 500 && state.outcome.type === 'ongoing'; count++) {
      const actor = army(state);
      const order = chooseFourArmyCpuCommand(value(observeFourArmy(state, actor)), options, 'four-army-cpu-v18')!;
      if (order.type === 'move' && state.units.some((unit) => unit.id === order.unitId && unit.deploymentStep === true)) steps++;
      state = value(applyFourArmyCommand(state, order));
    }
    expect(state.outcome).toEqual({ type: 'victory', winner: 'army2' });
    expect(state.round.round).toBe(decided);
    expect(steps).toBe(expectedSteps);
  },
  20_000,
);

it('uses only legal disembarkation cells in the port and beach trial', () => {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      layoutVersion: STRAIT_DUEL_LAYOUT_VERSION,
      participants: ['army1', 'army2'],
      seed: 19427,
      setupVersion: 1,
      rules: { ...rules, transportTrial: 'coastal-beaches-v1' },
    }),
  );
  let state = value(createFourArmyState(map));
  let landings = 0;
  for (let count = 0; count < 140 && state.round.round <= 6 && state.outcome.type === 'ongoing'; count++) {
    const actor = army(state);
    const observed = value(observeFourArmy(state, actor));
    const order = chooseFourArmyCpuCommand(observed, options, FOUR_ARMY_LATEST_CPU_VERSION)!;
    if (order.type === 'deployCargo') {
      const ship = observed.units.find((unit) => unit.id === order.transportId);
      if (ship?.kind === 'landingShip' && ship.position) {
        const view = fourArmyPlanningView(observed);
        expect(order.deployments.every(({ destination }) => canUseLandingShore(view, ship.kind, ship.position!, destination))).toBe(true);
        landings += order.deployments.length;
      }
    }
    state = value(applyFourArmyCommand(state, order));
  }
  expect(landings).toBeGreaterThan(0);
});
