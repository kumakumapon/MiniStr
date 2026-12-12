import { expect, it } from 'vitest';
import { HOMELAND_DEFENSE_LAYOUT_VERSION } from '../game/asymmetricFourSites';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import type { FourArmyId } from '../game/fourArmyFoundation';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';

const options = { difficulty: 'normal', policy: 'balanced' } as const;
function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
const active = (state: FourArmyState) => state.round.order[state.round.index]!;
const endTurn = (state: FourArmyState) => value(applyFourArmyCommand(state, { type: 'endTurn', actor: active(state) }));
function atRound(round: number, army: FourArmyId, layoutVersion: 12 | typeof HOMELAND_DEFENSE_LAYOUT_VERSION = HOMELAND_DEFENSE_LAYOUT_VERSION) {
  const map = value(createExpandedBattleMap({ sourceMapId: 'four-homelands', layoutVersion, ending: 'unlimited', rules: { version: 1, tactics: false } }));
  let state = value(createFourArmyState(map));
  while (state.round.round < round || active(state) !== army) state = endTurn(state);
  return state;
}
const plan = (state: FourArmyState, version: 'four-army-cpu-v9' | 'four-army-cpu-v10' = 'four-army-cpu-v10') =>
  chooseFourArmyCpuCommand(value(observeFourArmy(state, active(state))), options, version)!;

it('holds the inland western headquarters and counterattacks across the sea', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'ocean-alliance', seed: 341381, ending: 'unlimited', rules: { version: 1, tactics: false } }));
  let state = value(createFourArmyState(map));
  while (state.outcome.type === 'ongoing' && state.round.round <= 28) state = value(applyFourArmyCommand(state, plan(state)));
  expect(state.outcome).toEqual({ type: 'victory', winner: 'army3' });
  expect(state.alive).toContain('army3');
  expect(state.eliminations.map(({ army }) => army).sort()).toEqual(['army1', 'army2']);
}, 20000);

it('lands at an available shore when the near bank is occupied, including after upgrading an older layout', () => {
  let state = atRound(6, 'army4', 12);
  const army = 'army4';
  const ship = state.units.find((unit) => unit.owner === army && unit.kind === 'landingShip')!;
  const infantry = state.units.filter((unit) => unit.owner === army && unit.kind === 'infantry');
  const cargo = infantry[0]!,
    blocker = infantry[1]!;
  const keep = new Set([ship.id, cargo.id, blocker.id]);
  state.units = state.units.filter((unit) => unit.owner !== army || keep.has(unit.id));
  ship.position = { x: 11, y: 10 };
  delete cargo.position;
  cargo.embarkedIn = ship.id;
  blocker.position = { x: 10, y: 10 };
  blocker.hasActed = true;
  blocker.hasMoved = true;
  state.players[army].gold = 0;
  const sailing = plan(state);
  expect(sailing).toMatchObject({ type: 'move', unitId: ship.id, destination: { x: 13, y: 7 } });
  state = value(applyFourArmyCommand(state, sailing));
  const unload = plan(state);
  expect(unload).toMatchObject({ type: 'disembark', transportId: ship.id, destination: { x: 13, y: 6 } });
  expect(value(applyFourArmyCommand(state, unload)).units.find((unit) => unit.id === cargo.id)?.position).toEqual({ x: 13, y: 6 });
});

it('secures a nearby neutral factory while advancing from the coast', () => {
  let state = atRound(11, 'army4');
  const infantry = state.units.find((unit) => unit.owner === 'army4' && unit.kind === 'infantry')!;
  state.units = state.units.filter((unit) => unit.owner !== 'army4' || unit.id === infantry.id);
  infantry.position = { x: 10, y: 10 };
  const order = plan(state);
  expect(order).toMatchObject({ type: 'move', unitId: infantry.id, destination: { x: 10, y: 11 } });
  state = value(applyFourArmyCommand(state, order));
  expect(plan(state)).toMatchObject({ type: 'capture', unitId: infantry.id });
});

it('recovers a damaged landing unit at a nearby friendly factory', () => {
  let state = atRound(11, 'army4');
  const infantry = state.units.find((unit) => unit.owner === 'army4' && unit.kind === 'infantry')!;
  state.units = state.units.filter((unit) => unit.owner !== 'army4' || unit.id === infantry.id);
  infantry.position = { x: 9, y: 11 };
  infantry.hp = 60;
  state.board.terrain[11]![10]!.owner = 'army4';
  state.players.army4.gold = 8000;
  const retreat = plan(state);
  expect(retreat).toMatchObject({ type: 'move', unitId: infantry.id, destination: { x: 10, y: 11 } });
  state = value(applyFourArmyCommand(state, retreat));
  const rest = plan(state);
  expect(rest).toMatchObject({ type: 'wait', unitId: infantry.id });
  state = endTurn(value(applyFourArmyCommand(state, rest)));
  while (active(state) !== 'army4') state = endTurn(state);
  expect(state.units.find((unit) => unit.id === infantry.id)?.hp).toBe(80);
});

it('reinforces an observed forward factory when healthy capturers are too far away', () => {
  const state = atRound(11, 'army3');
  state.bridges = state.bridges?.filter((bridge) => bridge.position.x !== 4);
  state.units = state.units.filter((unit) => !(unit.owner === 'army3' && unit.position?.x === 4 && unit.position.y === 8));
  const own = state.units.filter((unit) => unit.owner === 'army3');
  own.filter((unit) => unit.kind === 'infantry').forEach((unit, i) => (unit.position = { x: 2 + i, y: 10 }));
  own.find((unit) => unit.kind === 'mech')!.position = { x: 10, y: 10 };
  own.find((unit) => unit.kind === 'destroyer')!.position = { x: 11, y: 12 };
  for (const unit of own) {
    unit.hasActed = true;
    unit.hasMoved = true;
  }
  state.board.terrain[11]![10]!.owner = 'army3';
  state.players.army3.gold = 6000;
  expect(plan(state, 'four-army-cpu-v9')).toEqual({ type: 'endTurn', actor: 'army3' });
  const reinforcement = plan(state);
  expect(reinforcement).toEqual({ type: 'produce', actor: 'army3', kind: 'infantry', factory: { x: 10, y: 11 } });
  expect(value(applyFourArmyCommand(state, reinforcement)).units).toHaveLength(state.units.length + 1);
});
