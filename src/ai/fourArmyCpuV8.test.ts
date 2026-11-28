import { expect, it } from 'vitest';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../game/fourArmyEngine';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';

const value = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};

it('leaves a facility in fog alone until scouts can confirm the production tile', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'delayed-power' }));
  const state = value(createFourArmyState(map));
  const scout = state.units.find((unit) => unit.owner === 'army1')!;
  const enemy = state.units.find((unit) => unit.owner === 'army2')!;
  const factory = { x: 7, y: 1 };
  scout.position = { x: 8, y: 9 };
  scout.hasActed = true;
  enemy.position = factory;
  state.units = state.units.filter((unit) => unit.owner !== 'army1' || unit === scout);
  state.players.army1.gold = 12000;
  const options = { difficulty: 'normal', policy: 'balanced' };
  const fog = value(observeFourArmy(state, 'army1'));
  expect(fog.visible).not.toContainEqual(factory);
  expect(fog.units.some((unit) => unit.id === enemy.id)).toBe(false);

  const legacy = chooseFourArmyCpuCommand(fog, options, 'four-army-cpu-v7')!;
  expect(legacy).toMatchObject({ type: 'produce', factory });
  expect(applyFourArmyCommand(state, legacy).ok).toBe(false);
  expect(chooseFourArmyCpuCommand(fog, options, 'four-army-cpu-v8')).toMatchObject({ type: 'endTurn' });

  enemy.position = { x: 2, y: 3 };
  scout.position = { x: 7, y: 2 };
  const seen = value(observeFourArmy(state, 'army1'));
  const production = chooseFourArmyCpuCommand(seen, options, 'four-army-cpu-v8')!;
  expect(production).toMatchObject({ type: 'produce', factory });
  expect(applyFourArmyCommand(state, production).ok).toBe(true);
});

it('delivers the embarked oceanic infantry to a mainland objective', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'ocean-alliance', seed: 341359 }));
  let state = value(createFourArmyState(map));
  const cargo = state.units.find((unit) => unit.owner === 'army1' && unit.embarkedIn)!;
  const carrier = cargo.embarkedIn;
  const options = { difficulty: 'normal', policy: 'balanced' };
  while (state.outcome.type === 'ongoing' && state.round.round <= 7) {
    const actor = state.round.order[state.round.index]!;
    const decision = chooseFourArmyCpuCommand(value(observeFourArmy(state, actor)), options, 'four-army-cpu-v8')!;
    state = value(applyFourArmyCommand(state, decision));
    if (decision.type === 'disembark' && decision.transportId === carrier) {
      expect(state.units.find((unit) => unit.id === cargo.id)?.position?.y).toBeGreaterThanOrEqual(5);
      return;
    }
  }
  throw Error('The northern landing ship did not put its infantry ashore');
});

it('keeps canal and reserve decisions valid on both sides of the round-eight boundary', () => {
  const options = { difficulty: 'normal', policy: 'balanced' };
  for (const sourceMapId of ['canal-crossroads', 'delayed-power'] as const) {
    const map = value(createExpandedBattleMap({ sourceMapId, rules: { version: 1, tactics: true } }));
    let state = value(createFourArmyState(map));
    while (state.outcome.type === 'ongoing' && state.round.round < 7) {
      const actor = state.round.order[state.round.index]!;
      state = value(applyFourArmyCommand(state, { actor, type: 'endTurn' }));
    }
    while (state.outcome.type === 'ongoing' && state.round.round < 10) {
      const actor = state.round.order[state.round.index]!;
      const observation = value(observeFourArmy(state, actor));
      const before = structuredClone(observation);
      const command = chooseFourArmyCpuCommand(observation, options, 'four-army-cpu-v8')!;
      expect(observation).toEqual(before);
      state = value(applyFourArmyCommand(state, command));
    }
    if (sourceMapId === 'delayed-power') expect(state.arrivedAt).toBe(8);
  }
}, 15000);
