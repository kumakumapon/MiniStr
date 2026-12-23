import { expect, it } from 'vitest';
import { HIGHLAND_HOMELAND_LAYOUT_VERSION } from '../game/asymmetricFourSites';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';

const value = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const active = (state: FourArmyState) => state.round.order[state.round.index]!;
const endTurn = (state: FourArmyState) => value(applyFourArmyCommand(state, { type: 'endTurn', actor: active(state) }));
const options = { difficulty: 'normal', policy: 'balanced' } as const;

it('takes a dry perimeter tile when friendly units queue on the marsh causeway', () => {
  // The queued column and the v16/v17 destinations refer to the original causeway.
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'marsh',
      layoutVersion: 22,
      participants: ['army1', 'army2', 'army3'],
      ending: 'standard',
      setupVersion: 2,
      rules: { version: 2, tactics: true },
    }),
  );
  let state = value(createFourArmyState(map));
  while (state.round.round < 18 || active(state) !== 'army2') state = endTurn(state);

  const infantry = state.units.find((unit) => unit.owner === 'army2' && unit.kind === 'infantry')!;
  const column = state.units.filter((unit) => unit.owner === 'army2' && unit.id !== infantry.id).slice(0, 2);
  state = {
    ...state,
    units: [
      ...state.units.filter((unit) => unit.owner !== 'army2'),
      { ...infantry, position: { x: 5, y: 6 } },
      ...column.map((unit, index) => ({ ...unit, position: { x: 9 + index, y: 7 }, hasMoved: true, hasActed: true })),
    ],
    players: { ...state.players, army2: { ...state.players.army2, gold: 0 } },
  };

  const observation = value(observeFourArmy(state, 'army2'));
  const legacy = chooseFourArmyCpuCommand(observation, options, 'four-army-cpu-v16');
  expect(legacy).toMatchObject({ type: 'move', unitId: infantry.id, destination: { x: 7, y: 7 } });
  const flank = chooseFourArmyCpuCommand(observation, options, 'four-army-cpu-v17')!;
  expect(flank).toMatchObject({ type: 'move', unitId: infantry.id, destination: { x: 4, y: 5 } });
  expect(applyFourArmyCommand(state, flank).ok).toBe(true);
});

it.each([16, HIGHLAND_HOMELAND_LAYOUT_VERSION] as const)('keeps the v16 southern group choice on Four Homelands layout %i', (layoutVersion) => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'four-homelands', layoutVersion, ending: 'standard', setupVersion: 2, rules: { version: 2, tactics: true } }));
  let state = value(createFourArmyState(map));
  while (state.round.round < 6 || active(state) !== 'army4') state = endTurn(state);

  const ship = state.units.find((unit) => unit.owner === 'army4' && unit.kind === 'landingShip')!;
  const infantry = state.units.find((unit) => unit.owner === 'army4' && unit.kind === 'infantry')!;
  state = {
    ...state,
    units: [...state.units.filter((unit) => unit.owner !== 'army4'), { ...ship, position: { x: 11, y: 10 } }, { ...infantry, position: undefined, embarkedIn: ship.id, fuel: 6 }],
    players: { ...state.players, army4: { ...state.players.army4, gold: 0 } },
  };
  const observation = value(observeFourArmy(state, 'army4'));
  expect(chooseFourArmyCpuCommand(observation, options, 'four-army-cpu-v17')).toEqual(chooseFourArmyCpuCommand(observation, options, 'four-army-cpu-v16'));
});
