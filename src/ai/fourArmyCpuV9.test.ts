import { expect, it } from 'vitest';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand, isObservedFourArmyCommand } from './fourArmyCpu';

const options = { difficulty: 'normal', policy: 'balanced' } as const;
function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
const actor = (state: FourArmyState) => state.round.order[state.round.index]!;
const endTurn = (state: FourArmyState) => value(applyFourArmyCommand(state, { type: 'endTurn', actor: actor(state) }));
const plan = (state: FourArmyState) => {
  const observation = value(observeFourArmy(state, actor(state)));
  const command = chooseFourArmyCpuCommand(observation, options, 'four-army-cpu-v9');
  expect(isObservedFourArmyCommand(observation, command)).toBe(true);
  return command!;
};

it('builds troop transport at an observed port connected to the sea', () => {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'four-homelands',
      layoutVersion: 8,
      participants: ['army3', 'army4'],
      reservations: [],
    }),
  );
  let state = value(createFourArmyState(map));
  while (state.round.round < 6) state = endTurn(state);
  const infantry = state.units.find((u) => u.owner === 'army3' && u.kind === 'infantry')!;
  state.units = state.units.filter((u) => u.owner !== 'army3' || u.id === infantry.id);
  infantry.position = { x: 3, y: 10 };
  infantry.hasActed = true;
  state.players.army3.gold = 20000;
  const observation = value(observeFourArmy(state, 'army3'));
  expect(observation.visible).toEqual(
    expect.arrayContaining([
      { x: 3, y: 9 },
      { x: 2, y: 11 },
    ]),
  );
  const order = plan(state);
  expect(order).toEqual({ type: 'produce', actor: 'army3', kind: 'landingShip', factory: { x: 2, y: 11 } });
  expect(value(applyFourArmyCommand(state, order)).units.some((u) => u.owner === 'army3' && u.kind === 'landingShip')).toBe(true);
});

it.each([
  { sourceMapId: 'ocean-alliance', tactics: false, lastRound: 15, captureRequired: true },
  { sourceMapId: 'ocean-alliance', tactics: true, lastRound: 35, captureRequired: true },
  { sourceMapId: 'four-homelands', tactics: false, lastRound: 35, captureRequired: true },
  { sourceMapId: 'four-homelands', tactics: true, lastRound: 100, captureRequired: false },
] as const)(
  'lands units and reaches a natural ending in $sourceMapId with tactics $tactics',
  ({ sourceMapId, tactics, lastRound, captureRequired }) => {
    const map = value(
      createExpandedBattleMap({ sourceMapId, layoutVersion: sourceMapId === 'ocean-alliance' ? 8 : 12, seed: 341381, ending: 'unlimited', rules: { version: 1, tactics } }),
    );
    let state = value(createFourArmyState(map));
    const landings = new Set();
    let captures = 0;
    while (state.outcome.type === 'ongoing' && state.round.round <= lastRound) {
      const command = plan(state);
      if (command.type === 'disembark') landings.add(command.actor);
      const next = value(applyFourArmyCommand(state, command));
      if (command.type === 'capture' && next.eliminations.length > state.eliminations.length) captures++;
      state = next;
    }
    expect(landings.size).toBeGreaterThan(0);
    if (captureRequired) expect(captures).toBeGreaterThan(0);
    expect(state.outcome.type).toBe('victory');
  },
  20000,
);

it('uses the public schedule of multiple recent arrivals and keeps their observation immutable', () => {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'delayed-power',
      layoutVersion: 14,
      reservations: [
        { army: 'army2', round: 7 },
        { army: 'army4', round: 7 },
      ],
      rules: { version: 1, tactics: true },
    }),
  );
  let state = value(createFourArmyState(map));
  while (state.round.round < 7 || actor(state) !== 'army1') state = endTurn(state);
  expect(state.mobilization?.arrived).toEqual({ army2: 7, army4: 7 });
  const observation = value(observeFourArmy(state, 'army1'));
  const before = structuredClone(observation);
  expect(chooseFourArmyCpuCommand(observation, options, 'four-army-cpu-v9')).toEqual(plan(state));
  expect(observation).toEqual(before);
});
