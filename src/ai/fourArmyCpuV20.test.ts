import { expect, it } from 'vitest';
import { prepareTransportFixture, transportEvents } from '../../scripts/transport-assessment';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import type { GameResult, TransportTrial } from '../game/types';
import { chooseFourArmyCpuCommand, rejectedFourArmyCpuOrder } from './fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION, isFourArmyCpuVersion } from './fourArmyCpuVersion';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
const options = { difficulty: 'normal', policy: 'balanced' } as const;
const rules = { version: 2, tactics: true } as const;
const actor = 'army3';
const factory = { x: 8, y: 4 };

function outpost() {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'outpost',
      layoutVersion: 3,
      setupVersion: 2,
      participants: ['army1', 'army2', 'army3'],
      order: ['army3', 'army2', 'army1'],
      ending: 'standard',
      rules,
    }),
  );
  const state = value(createFourArmyState(map));
  state.round.round = 30;
  state.round.order = ['army1', 'army3', 'army2'];
  state.round.index = 1;
  state.round.startedArmies = [...state.round.order];
  state.players[actor].gold = 1840;
  for (const unit of state.units) if (unit.owner === actor) unit.hasActed = unit.hasMoved = true;
  state.board.terrain[factory.y]![factory.x]!.owner = actor;
  state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry')!.position = factory;
  const guard = state.units.find((unit) => unit.owner === actor && unit.kind === 'tank')!;
  guard.position = { x: 16, y: 8 };
  return state;
}
const plan = (state: FourArmyState, version: 'four-army-cpu-v19' | 'four-army-cpu-v20' = 'four-army-cpu-v20') =>
  chooseFourArmyCpuCommand(value(observeFourArmy(state, actor)), options, version)!;

it('avoids a last-round Outpost production rejection without learning whether a hidden factory is occupied', () => {
  const state = outpost();
  expect(FOUR_ARMY_LATEST_CPU_VERSION).toBe('four-army-cpu-v20');
  expect(isFourArmyCpuVersion('four-army-cpu-v19')).toBe(true);
  const legacy = plan(state, 'four-army-cpu-v19');
  expect(legacy).toMatchObject({ actor, type: 'produce', factory });
  expect(applyFourArmyCommand(state, legacy).ok).toBe(false);
  expect(rejectedFourArmyCpuOrder(legacy)).toEqual({ actor, type: 'endTurn' });
  expect(plan(state)).toEqual({ actor, type: 'endTurn' });
  const view = value(observeFourArmy(state, actor));
  state.units.find((unit) => unit.position === factory)!.position = { x: 7, y: 2 };
  expect(value(observeFourArmy(state, actor))).toEqual(view);
  expect(plan(state)).toEqual({ actor, type: 'endTurn' });
  state.round.round = 27;
  expect(plan(state)).toEqual(legacy);
  expect(applyFourArmyCommand(state, legacy).ok).toBe(true);
});

it('keeps available actions and production at visible factories on the final turn', () => {
  const state = outpost();
  const guard = state.units.find((unit) => unit.owner === actor && unit.kind === 'tank')!;
  guard.position = { x: 13, y: 8 };
  const command = plan(state);
  expect(command).toMatchObject({ actor, type: 'produce', factory: { x: 16, y: 8 } });
  expect(applyFourArmyCommand(state, command).ok).toBe(true);
  guard.hasMoved = guard.hasActed = false;
  state.players[actor].gold = 0;
  const action = plan(state);
  expect(action).toMatchObject({ actor, unitId: guard.id });
  expect(applyFourArmyCommand(state, action).ok).toBe(true);
  expect(rejectedFourArmyCpuOrder(action)).toEqual({ actor, type: 'wait', unitId: guard.id });
});

function strait(transportTrial: TransportTrial) {
  return value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      layoutVersion: latestExpandedBattleLayout('strait', 2),
      participants: ['army1', 'army2'],
      rules: { ...rules, transportTrial },
    }),
  );
}

it('boards two adjacent infantry instead of rewarding a move between helicopter pickup squares as capital entry', () => {
  const map = strait('helicopter-slots-v1');
  prepareTransportFixture(map, 'airlift');
  let state = value(createFourArmyState(map));
  const events = transportEvents();
  for (let i = 0; i < 10 && events.counts.fullLifts === 0; i++) {
    const view = value(observeFourArmy(state, 'army1'));
    const order = chooseFourArmyCpuCommand(view, options, FOUR_ARMY_LATEST_CPU_VERSION)!;
    const next = value(applyFourArmyCommand(state, order));
    events.compare(new Map(state.units.map((u) => [u.id, u])), next);
    if (order.type === 'embarkCargo') expect(rejectedFourArmyCpuOrder(order)).toEqual({ actor: 'army1', type: 'wait', unitId: order.transportId });
    state = next;
  }
  expect(events.counts.fullLifts).toBe(1);
  expect(state.units.filter((u) => u.embarkedIn === 'lift-army1')).toHaveLength(2);
});

it.each([
  ['deck', 'carrier-repair-v1'],
  ['convoy', 'cargo-damage-v1'],
] as const)('exercises %s through real CPU turns', (fixture, rule) => {
  const map = strait(rule);
  prepareTransportFixture(map, fixture);
  let state = value(createFourArmyState(map));
  const events = transportEvents();
  events.compare(new Map(map.units.map((u) => [u.id, u])), state);
  for (let i = 0; i < 50 && !events.counts.repairs && !events.counts.damaged; i++) {
    const view = value(observeFourArmy(state, state.round.order[state.round.index]!));
    const order = chooseFourArmyCpuCommand(view, options, FOUR_ARMY_LATEST_CPU_VERSION)!;
    const next = value(applyFourArmyCommand(state, order));
    events.compare(new Map(state.units.map((u) => [u.id, u])), next);
    state = next;
  }
  if (fixture === 'deck') expect(events.counts.repairedHp).toBeGreaterThan(0);
  else expect(events.counts.damageHp).toBeGreaterThan(0);
});
