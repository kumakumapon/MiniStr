import { expect, it } from 'vitest';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import { manhattanDistance } from '../game/terrain';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';

const value = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const active = (state: FourArmyState) => state.round.order[state.round.index]!;
const endTurn = (state: FourArmyState) => value(applyFourArmyCommand(state, { actor: active(state), type: 'endTurn' }));
const options = { difficulty: 'hard', policy: 'balanced' } as const;

it('delivers the infantry when there is fuel to land short of a distant headquarters', () => {
  const sourceMapId = 'frontier';
  const map = value(
    createExpandedBattleMap({
      sourceMapId,
      layoutVersion: latestExpandedBattleLayout(sourceMapId, 4),
      ending: 'standard',
      rules: { version: 2, tactics: true },
    }),
  );
  let state = value(createFourArmyState(map));
  while (state.round.round < 3 || active(state) !== 'army1') state = endTurn(state);
  const passenger = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry')!;
  state = {
    ...state,
    units: [
      ...state.units.filter((unit) => unit.owner !== 'army1'),
      { ...passenger, position: undefined, embarkedIn: 'airlift' },
      { id: 'airlift', owner: 'army1', kind: 'transportHelicopter', position: { x: 19, y: 3 }, hp: 100, fuel: 23, hasMoved: false, hasActed: false },
    ],
    players: { ...state.players, army1: { ...state.players.army1, gold: 0 } },
  };
  const plan = () => chooseFourArmyCpuCommand(value(observeFourArmy(state, 'army1')), options, 'four-army-cpu-v13')!;
  const first = plan();
  expect(first).toMatchObject({ type: 'move', unitId: 'airlift' });
  if (first.type !== 'move') throw Error('Expected a flight towards the objective');
  expect(first.destination.x).toBeGreaterThan(19);
  state = value(applyFourArmyCommand(state, first));
  for (let i = 0; i < 16 && state.units.find((unit) => unit.id === passenger.id)?.embarkedIn; i++) {
    const actor = active(state);
    state = value(applyFourArmyCommand(state, actor === 'army1' ? plan() : { actor, type: 'endTurn' }));
  }
  expect(manhattanDistance(state.units.find((unit) => unit.id === passenger.id)!.position!, state.capitals.army2)).toBeLessThanOrEqual(4);
});

it('pulls damaged island infantry back to a captured city on the mainland', () => {
  const sourceMapId = 'ocean-alliance';
  const map = value(
    createExpandedBattleMap({
      sourceMapId,
      layoutVersion: latestExpandedBattleLayout(sourceMapId, 4),
      ending: 'standard',
      rules: { version: 2, tactics: true },
    }),
  );
  let state = value(createFourArmyState(map));
  while (state.round.round < 10 || active(state) !== 'army1') state = endTurn(state);
  const infantry = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry')!;
  const city = { x: 7, y: 5 };
  state.board.terrain[city.y]![city.x]!.owner = 'army1';
  state.units = [...state.units.filter((unit) => unit.owner !== 'army1'), { ...infantry, position: { x: 8, y: 5 }, hp: 60 }];
  const plan = () => chooseFourArmyCpuCommand(value(observeFourArmy(state, 'army1')), { ...options, difficulty: 'normal' }, 'four-army-cpu-v13')!;
  const retreat = plan();
  expect(retreat).toMatchObject({ type: 'move', unitId: infantry.id, destination: city });
  state = value(applyFourArmyCommand(state, retreat));
  expect(plan()).toMatchObject({ type: 'wait', unitId: infantry.id });
  state = endTurn(value(applyFourArmyCommand(state, plan())));
  while (active(state) !== 'army1') state = endTurn(state);
  expect(state.units.find((unit) => unit.id === infantry.id)?.hp).toBe(80);
});

it('sends a stocked supply vehicle to an advancing infantry unit running low on fuel', () => {
  const sourceMapId = 'frontier';
  const map = value(
    createExpandedBattleMap({
      sourceMapId,
      layoutVersion: latestExpandedBattleLayout(sourceMapId, 4),
      ending: 'standard',
      rules: { version: 2, tactics: true },
    }),
  );
  let state = value(createFourArmyState(map));
  while (state.round.round < 3 || active(state) !== 'army1') state = endTurn(state);
  const infantry = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry')!;
  const apc = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'apc')!;
  const position = { x: 10, y: 8 };
  state = {
    ...state,
    units: [...state.units.filter((unit) => unit.owner !== 'army1'), { ...infantry, position, fuel: 4, hasMoved: true, hasActed: true }, { ...apc, position: { x: 10, y: 10 } }],
    players: { ...state.players, army1: { ...state.players.army1, gold: 0 } },
  };
  const support = chooseFourArmyCpuCommand(value(observeFourArmy(state, 'army1')), options, 'four-army-cpu-v13')!;
  expect(support).toMatchObject({ type: 'move', unitId: apc.id });
  state = value(applyFourArmyCommand(state, support));
  expect(manhattanDistance(state.units.find((unit) => unit.id === apc.id)!.position!, position)).toBe(1);
  state = endTurn(state);
  while (active(state) !== 'army1') state = endTurn(state);
  expect(state.units.find((unit) => unit.id === infantry.id)!.fuel).toBeGreaterThan(4);
});
