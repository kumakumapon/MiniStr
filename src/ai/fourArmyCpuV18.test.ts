import { expect, it } from 'vitest';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { parseFourArmyArchive, serializeFourArmyArchive } from '../game/fourArmyArchive';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../game/fourArmyEngine';
import { EXPANDED_TERRAIN_LAYOUT_VERSION, STRAIT_DUEL_LAYOUT_VERSION } from '../game/replacementBattlefieldTerrain';
import { samePosition } from '../game/terrain';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';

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
  expect(latest.match?.layoutVersion).toBe(STRAIT_DUEL_LAYOUT_VERSION);
  expect(latest.board).toEqual(original.board);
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

it('holds the guard on the strait capital during the opening', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'strait', participants: ['army1', 'army2'], layoutVersion: STRAIT_DUEL_LAYOUT_VERSION, rules }));
  const state = value(createFourArmyState(map));
  const guard = state.units.find((unit) => unit.owner === 'army1' && unit.position && samePosition(unit.position, state.capitals.army1))!;
  const observed = value(observeFourArmy(state, 'army1'));
  expect(chooseFourArmyCpuCommand(observed, options, 'four-army-cpu-v18')).toEqual({ actor: 'army1', type: 'wait', unitId: guard.id });
});

it('completes the southern factory capture when the southeast group can reach the beachhead', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'four-homelands', rules, ending: 'standard', setupVersion: 2 }));
  let state = value(createFourArmyState(map));
  while (state.round.round < 6 || army(state) !== 'army4') state = end(state);
  const unit = state.units.find((u) => u.owner === 'army4' && u.kind === 'infantry')!;
  const factory = { x: 10, y: 11 };
  state = {
    ...state,
    units: state.units.map((u) => (u.id === unit.id ? { ...u, position: factory, hp: 100 } : u)),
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
