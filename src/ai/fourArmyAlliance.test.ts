import { expect, it } from 'vitest';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyUnit } from '../game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../game/fourArmyFoundation';
import type { GameResult, Position } from '../game/types';
import { chooseFourArmyCpuCommand, isObservedFourArmyCommand } from './fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from './fourArmyCpuVersion';
import { fourArmyAlliancePlan } from './fourArmyAlliance';
import { fourArmyPlanningView } from './fourArmyObservation';

const value = <T>(result: GameResult<T>) => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const infantry = (id: string, owner: FourArmyUnit['owner'], position: Position): FourArmyUnit => ({
  id,
  owner,
  position,
  kind: 'infantry',
  hp: 100,
  hasMoved: false,
  hasActed: false,
});

it('reserves the closest reachable objective for the allied capturer and redirects a more distant one', () => {
  const map = value(createExpandedBattleMap({ allianceRules: 1, teams: { army3: 'army1' } }));
  const s = value(createFourArmyState(map));
  const objective = { x: 7, y: 6 },
    alternate = { x: 4, y: 8 };
  for (let y = 5; y <= 8; y++) for (let x = 3; x <= 9; x++) s.board.terrain[y]![x] = { kind: 'plain' };
  s.board.terrain[objective.y]![objective.x] = { kind: 'city' };
  s.board.terrain[alternate.y]![alternate.x] = { kind: 'city' };
  const unit = infantry('mine', 'army1', { x: 5, y: 6 });
  const ally = infantry('theirs', 'army3', { x: 7, y: 5 });
  s.units = [unit, ally, ...s.units.filter((u) => u.owner === 'army2' || u.owner === 'army4')];
  const o = value(observeFourArmy(s, 'army1')),
    view = fourArmyPlanningView(o);
  const properties = [objective, alternate];
  const plan = fourArmyAlliancePlan(o, view, properties, [])!;
  const myUnit = view.units.find((u) => u.id === 'mine')!;
  expect(plan.captureTargets(myUnit, properties)).toEqual([alternate]);
  expect(plan.blocksCapture(objective)).toBe(true);
  expect(plan.blocksCapture(alternate)).toBe(false);
  expect(fourArmyAlliancePlan({ ...o, alive: ['army1', 'army2', 'army4'] }, view, properties, [])).toBeUndefined();
});

it('prioritizes own headquarters, supports allied headquarters and avoids leaving a unit in a narrow passage', () => {
  const map = value(createExpandedBattleMap({ allianceRules: 1, teams: { army3: 'army1' } }));
  const s = value(createFourArmyState(map));
  const passage = { x: 8, y: 6 };
  for (const p of [passage, { x: 7, y: 6 }, { x: 9, y: 6 }]) s.board.terrain[p.y]![p.x] = { kind: 'plain' };
  for (const y of [5, 7]) s.board.terrain[y]![8] = { kind: 'mountain' };
  s.units = [infantry('mine', 'army1', passage), infantry('theirs', 'army3', { x: 7, y: 6 }), ...s.units.filter((u) => u.owner === 'army2' || u.owner === 'army4')];
  const o = value(observeFourArmy(s, 'army1')),
    view = fourArmyPlanningView(o);
  const mine = view.units.find((unit) => unit.id === 'mine')!;
  const threats = [
    { ...mine, id: 'own-hq', owner: 'blue', position: { x: s.capitals.army1.x + 1, y: s.capitals.army1.y } },
    { ...mine, id: 'allied-hq', owner: 'blue', position: { x: s.capitals.army3.x - 1, y: s.capitals.army3.y } },
  ] as const;
  const plan = fourArmyAlliancePlan(o, view, [], threats)!;
  expect(plan.attackBonus(threats[0])).toBeGreaterThan(plan.attackBonus(threats[1]));
  expect(plan.attackBonus(threats[1])).toBeGreaterThan(0);
  expect(plan.occupiedLane(mine, passage)).toBe(true);
  expect(plan.occupiedLane(mine, s.capitals.army1)).toBe(false);
});

it.each([
  { sourceMapId: 'canyon', participants: FOUR_ARMY_IDS.slice(0, 3) },
  { sourceMapId: 'strait', participants: FOUR_ARMY_IDS },
] as const)('makes repeatable legal alliance decisions on $sourceMapId', ({ sourceMapId, participants }) => {
  const map = value(
    createExpandedBattleMap({
      sourceMapId,
      participants,
      layoutVersion: latestExpandedBattleLayout(sourceMapId, participants.length),
      allianceRules: 1,
      teams: { army3: 'army1', army4: 'army2' },
      rules: { version: 2, tactics: true },
    }),
  );
  let state = value(createFourArmyState(map));
  const options = { difficulty: 'normal', policy: 'balanced' } as const;
  for (let n = 0; n < 80 && state.round.round === 1; n++) {
    const actor = state.round.order[state.round.index]!;
    const observed = value(observeFourArmy(state, actor));
    const command = chooseFourArmyCpuCommand(observed, options, FOUR_ARMY_LATEST_CPU_VERSION)!;
    expect(chooseFourArmyCpuCommand(observed, options, FOUR_ARMY_LATEST_CPU_VERSION)).toEqual(command);
    expect(isObservedFourArmyCommand(observed, command)).toBe(true);
    state = value(applyFourArmyCommand(state, command));
  }
  expect(state.round.round).toBeGreaterThan(1);
});
