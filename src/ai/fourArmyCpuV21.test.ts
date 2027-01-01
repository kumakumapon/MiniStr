import { expect, it } from 'vitest';
import { prepareTransportFixture, transportEvents } from '../../scripts/transport-assessment';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import { STRAIT_SUPPLY_LAYOUT_VERSION } from '../game/replacementBattlefieldTerrain';
import type { FourArmyRules } from '../game/fourArmyRules';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand, isObservedFourArmyCommand } from './fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION, isFourArmyCpuVersion, type FourArmyCpuVersion } from './fourArmyCpuVersion';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
const options = { difficulty: 'normal', policy: 'balanced' } as const;
const rules = { version: 2, tactics: true } as const;
function strait(settings: FourArmyRules = rules) {
  return value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      layoutVersion: STRAIT_SUPPLY_LAYOUT_VERSION,
      seed: 19603,
      participants: ['army1', 'army2'],
      ending: 'short',
      setupVersion: 1,
      rules: settings,
    }),
  );
}

function decide(state: FourArmyState, cpu: FourArmyCpuVersion = 'four-army-cpu-v21') {
  const observer = value(observeFourArmy(state, state.round.order[state.round.index]!));
  const command = chooseFourArmyCpuCommand(observer, options, cpu)!;
  expect(isObservedFourArmyCommand(observer, command)).toBe(true);
  return command;
}

it.each([rules, { ...rules, transportTrial: 'carrier-repair-v1' }] as const)('uses the second slot instead of changing berths with %o', (settings) => {
  expect(isFourArmyCpuVersion('four-army-cpu-v21')).toBe(true);
  const state = value(createFourArmyState(strait(settings)));
  const own = state.units.filter((unit) => unit.owner === 'army1');
  const ship = own.find((u) => u.kind === 'landingShip')!;
  const troop = own.find((u) => u.kind === 'infantry' && u.position)!;
  troop.position = { x: 4, y: 6 };
  for (const unit of own) if (unit !== ship && unit !== troop) unit.hasMoved = unit.hasActed = true;
  state.players.army1.gold = 0;
  expect(decide(state, 'four-army-cpu-v20')).toEqual({ actor: 'army1', type: 'move', unitId: troop.id, destination: { x: 5, y: 5 } });
  const boarding = decide(state);
  expect(boarding).toEqual({ actor: 'army1', type: 'embarkCargo', transportId: ship.id, unitIds: [troop.id] });
  expect(value(applyFourArmyCommand(state, boarding)).units.filter((u) => u.embarkedIn === ship.id)).toHaveLength(2);
});

it('holds the first landing and supplied cells, then advances safely or escapes a lethal attack', () => {
  const start = value(createFourArmyState(strait({ ...rules, deploymentMove: 1 })));
  const ship = start.units.find((u) => u.owner === 'army1' && u.kind === 'landingShip')!;
  const passenger = start.units.find((u) => u.embarkedIn === ship.id)!;
  const state = value(
    applyFourArmyCommand(start, {
      actor: 'army1',
      type: 'deployCargo',
      transportId: ship.id,
      deployments: [{ unitId: passenger.id, destination: { x: 4, y: 6 } }],
    }),
  );
  for (const unit of state.units) if (unit.owner === 'army1') unit.hasMoved = unit.hasActed = true;
  state.players.army1.gold = 0;
  const troop = state.units.find((u) => u.id === passenger.id)!;
  expect(troop.deploymentStep).toBe(true);
  const advance = { actor: 'army1', type: 'move', unitId: troop.id, destination: { x: 3, y: 6 } };
  expect(decide(state, 'four-army-cpu-v20')).toEqual(advance);
  state.round.round = 5;
  expect(decide(state).type).toBe('endTurn');
  state.round.round = 6;
  expect(decide(state)).toEqual(advance);
  expect(decide(state, 'four-army-cpu-v25')).toEqual(advance);
  expect(decide(state, 'four-army-cpu-v26').type).toBe('endTurn');
  state.round.round = 7;
  expect(decide(state, 'four-army-cpu-v26')).toEqual(advance);
  expect(decide(state, 'four-army-cpu-v28')).toEqual(advance);
  expect(decide(state, 'four-army-cpu-v29')).toEqual(advance);
  state.round.round = 6;
  state.board.terrain[5]![4] = { kind: 'supplyDepot', owner: 'army1', capturePoints: 20 };
  expect(decide(state).type).toBe('endTurn');
  state.units.find((u) => u.owner === 'army2' && u.position && u.kind === 'infantry')!.position = { x: 3, y: 6 };
  expect(decide(state).type).toBe('endTurn');
  troop.hp = 5;
  const escape = decide(state);
  expect(escape).toEqual({ actor: 'army1', type: 'move', unitId: troop.id, destination: { x: 4, y: 5 } });
  expect(decide(state, 'four-army-cpu-v29')).toEqual(escape);
  expect(value(applyFourArmyCommand(state, escape)).units.find((u) => u.id === troop.id)?.deploymentStep).toBe(false);
});

it('recovers a fighter damaged during play, repairs it at port and launches it again', () => {
  const map = strait({ ...rules, transportTrial: 'carrier-repair-v1' });
  prepareTransportFixture(map, 'deck-ready');
  expect(map.units.every((unit) => unit.hp === 100)).toBe(true);
  let state = value(createFourArmyState(map));
  const events = transportEvents();
  for (let i = 0; i < 230 && state.outcome.type === 'ongoing' && !events.counts.relaunched; i++) {
    const next = value(applyFourArmyCommand(state, decide(state)));
    events.compare(new Map(state.units.map((u) => [u.id, u])), next);
    state = next;
  }
  expect(events.counts.returned).toBeGreaterThan(0);
  expect(events.counts.repairedHp).toBeGreaterThan(0);
  expect(events.counts.relaunched).toBe(1);
}, 20000);

function nextTurn(state: FourArmyState) {
  let next = value(applyFourArmyCommand(state, { actor: 'army1', type: 'endTurn' }));
  while (next.round.order[next.round.index] !== 'army1') next = value(applyFourArmyCommand(next, { actor: 'army2', type: 'endTurn' }));
  return next;
}

function depotApproach(settings: FourArmyRules) {
  const state = value(createFourArmyState(strait(settings)));
  const troop = state.units.find((u) => u.owner === 'army1' && u.kind === 'infantry' && u.position)!;
  troop.position = { x: 14, y: 9 };
  troop.fuel = 92;
  for (const unit of state.units) {
    if (unit.owner === 'army1' && unit !== troop) unit.hasMoved = unit.hasActed = true;
    // An open approach lets both versions choose between capture and advancing.
    if (unit.owner === 'army2' && unit.kind === 'infantry' && unit.position) unit.position = { x: 16, y: 11 };
  }
  state.players.army1.gold = 0;
  state.board.terrain[9]![14] = { kind: 'supplyDepot', owner: 'army2', capturePoints: 10 };
  state.round.round = 10;
  return { state, troop };
}

it('v22 secures the last ten points of a depot and resupplies before moving inland', () => {
  expect(isFourArmyCpuVersion('four-army-cpu-v22')).toBe(true);
  const { state, troop } = depotApproach({ ...rules, deploymentMove: 1 });
  const advance = { actor: 'army1', type: 'move', unitId: troop.id, destination: state.capitals.army2 };
  expect(decide(state)).toEqual(advance);
  const capture = decide(state, 'four-army-cpu-v22');
  expect(decide(state, FOUR_ARMY_LATEST_CPU_VERSION)).toEqual(capture);
  expect(capture).toEqual({ actor: 'army1', type: 'capture', unitId: troop.id });
  const next = nextTurn(value(applyFourArmyCommand(state, capture)));
  expect(next.board.terrain[9]![14]!.owner).toBe('army1');
  expect(next.units.find((unit) => unit.id === troop.id)?.fuel).toBe(99);
  state.round.round = 5;
  expect(decide(state, FOUR_ARMY_LATEST_CPU_VERSION)).toEqual(advance);
  state.round.round = 16;
  expect(decide(state, FOUR_ARMY_LATEST_CPU_VERSION)).toEqual(advance);
  state.round.round = 10;
  troop.hp = 90;
  expect(decide(state, FOUR_ARMY_LATEST_CPU_VERSION)).toEqual(advance);
});

it.each([rules, { ...rules, deploymentMove: 1, transportTrial: 'coastal-beaches-v1' }] as const)('v24 keeps v21 depot orders under %o', (settings) => {
  const { state } = depotApproach(settings);
  expect(decide(state, 'four-army-cpu-v24')).toEqual(decide(state));
});

it('keeps the beach trial separate from standard depot capture', () => {
  const { state } = depotApproach({ ...rules, deploymentMove: 1, transportTrial: 'coastal-beaches-v1' });
  expect(decide(state, FOUR_ARMY_LATEST_CPU_VERSION)).toEqual(decide(state));
});

it('v25 secures a standard depot in one action and receives fuel before advancing', () => {
  const { state, troop } = depotApproach(rules);
  const capture = decide(state, FOUR_ARMY_LATEST_CPU_VERSION);
  expect(capture).toEqual({ actor: 'army1', type: 'capture', unitId: troop.id });
  const next = nextTurn(value(applyFourArmyCommand(state, capture)));
  expect(next.board.terrain[9]![14]!.owner).toBe('army1');
  expect(next.units.find((unit) => unit.id === troop.id)?.fuel).toBe(99);
});
