import { expect, it } from 'vitest';
import { bridgeBanks } from '../game/bridges';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyUnit } from '../game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../game/fourArmyFoundation';
import { latestFourArmySetup } from '../game/fourArmySetup';
import { battleWinners } from '../game/smallBattle';
import { samePosition } from '../game/terrain';
import type { GameResult, Position } from '../game/types';
import { chooseFourArmyCpuCommand, isObservedFourArmyCommand } from './fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from './fourArmyCpuVersion';
import { fourArmyAlliancePlan, fourArmyChokePoint } from './fourArmyAlliance';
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
  expect(fourArmyAlliancePlan({ ...o, match: undefined }, view, properties, [])).toBeUndefined();

  const onlyObjective = fourArmyAlliancePlan(o, view, [objective], [])!;
  const flank = onlyObjective.captureTargets(myUnit, [objective])!;
  expect(flank).toContainEqual({ x: 6, y: 6 });
  expect(flank).not.toContainEqual(ally.position);
  const blocked = {
    ...view,
    units: [...view.units, ...flank.map((position, i) => ({ ...myUnit, id: `blocker-${i}`, position }))],
  };
  expect(fourArmyAlliancePlan(o, blocked, [objective], [])!.captureTargets(myUnit, [objective])).toBeUndefined();

  const even = { ...o, units: o.units.map((unit) => (unit.id === 'mine' ? { ...unit, position: { x: 6, y: 6 } } : unit)) };
  expect(fourArmyAlliancePlan(even, fourArmyPlanningView(even), properties, [])!.blocksCapture(objective)).toBe(false);
  const alliedFirst = { ...even, round: { ...even.round, order: ['army3', 'army1', 'army2', 'army4'] as (typeof o.round)['order'] } };
  expect(fourArmyAlliancePlan(alliedFirst, fourArmyPlanningView(alliedFirst), properties, [])!.blocksCapture(objective)).toBe(true);
  const lowFuel = { ...even, units: even.units.map((unit) => (unit.id === 'mine' ? { ...unit, fuel: 0 } : unit)) };
  const lowFuelView = fourArmyPlanningView(lowFuel);
  expect(fourArmyAlliancePlan(lowFuel, lowFuelView, properties, [])!.blocksCapture(objective)).toBe(true);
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
    { ...mine, id: 'own-hq', owner: 'blue', embarkedIn: undefined, position: { x: s.capitals.army1.x + 1, y: s.capitals.army1.y } },
    { ...mine, id: 'allied-hq', owner: 'blue', embarkedIn: undefined, position: { x: s.capitals.army3.x - 1, y: s.capitals.army3.y } },
  ] as const;
  const plan = fourArmyAlliancePlan(o, view, [], threats)!;
  expect(plan.attackBonus(threats[0])).toBeGreaterThan(plan.attackBonus(threats[1]));
  expect(plan.attackBonus(threats[1])).toBeGreaterThan(0);
  expect(plan.occupiedLane(mine, passage)).toBe(true);
  expect(plan.occupiedLane(mine, s.capitals.army1)).toBe(false);
  const direction = threats[1].position.y < view.board.height / 2 ? 1 : -1;
  const nearThreat = { ...mine, position: { ...threats[1].position, y: threats[1].position.y + 3 * direction } };
  const help = { ...nearThreat.position, y: nearThreat.position.y - direction };
  expect(plan.supportMove(nearThreat, nearThreat.position, help)).toBeGreaterThan(0);
  expect(plan.supportMove({ ...nearThreat, ammo: 0, secondaryAmmo: 0 }, nearThreat.position, help)).toBe(0);
  expect(plan.supportMove({ ...nearThreat, kind: 'submarine' }, nearThreat.position, help)).toBe(0);
  expect(plan.supportMove(nearThreat, nearThreat.position, nearThreat.position)).toBe(0);
  expect(plan.occupiedLane({ ...mine, kind: 'fighter' }, passage)).toBe(false);
});

it('protects a loaded landing ship and keeps the port and bridge approaches open', () => {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      layoutVersion: latestExpandedBattleLayout('strait', 4),
      allianceRules: 1,
      teams: { army3: 'army1' },
      rules: { version: 2, tactics: true },
    }),
  );
  const s = value(createFourArmyState(map));
  const o = value(observeFourArmy(s, 'army1'));
  const alliedShip = o.units.find((unit) => unit.owner === 'army3' && unit.kind === 'landingShip')!;
  const capturer = o.units.find((unit) => unit.owner === 'army3' && unit.position && unit.kind === 'infantry')!;
  const view = fourArmyPlanningView(o);
  const origin = alliedShip.position!;
  const port = { x: origin.x - 1, y: origin.y };
  view.board.terrain[port.y]![port.x] = { kind: 'port', owner: 'red' };
  const threat = {
    ...view.units.find((unit) => unit.id === alliedShip.id)!,
    owner: 'blue',
    kind: 'destroyer',
    id: 'attacker',
    embarkedIn: undefined,
    position: { x: origin.x, y: origin.y - 1 },
  } as const;
  const distant = { ...threat, id: 'distant', position: s.capitals.army1 };
  const incapable = { ...threat, id: 'unarmed', kind: 'landingShip' } as const;
  const plan = fourArmyAlliancePlan(o, view, [], [threat, incapable, distant])!;
  expect(plan.attackBonus(threat)).toBeGreaterThan(0);
  expect(plan.attackBonus(incapable)).toBe(0);
  expect(plan.attackBonus(distant)).toBe(0);
  expect(
    plan.occupiedLane(
      view.units.find((unit) => unit.id === capturer.id)!,
      port,
    ),
  ).toBe(true);
  expect(fourArmyChokePoint(view, port, true)).toBe(true);
  const bridge = view.bridges![0]!.position;
  expect(fourArmyChokePoint(view, bridge, false)).toBe(true);
  for (const bank of bridgeBanks(view.board, bridge)) expect(fourArmyChokePoint(view, bank, false)).toBe(true);
  const empty = { ...o, units: o.units.filter((unit) => unit.embarkedIn !== alliedShip.id) };
  expect(fourArmyAlliancePlan(empty, fourArmyPlanningView(empty), [], [threat])!.attackBonus(threat)).toBe(0);
});

it('identifies the defender of an enemy headquarters that an ally can reach', () => {
  const map = value(createExpandedBattleMap({ allianceRules: 1, teams: { army3: 'army1' } }));
  const s = value(createFourArmyState(map));
  const capital = s.capitals.army2;
  const approach = { x: capital.x - 1, y: capital.y };
  s.units = s.units.filter((unit) => !unit.position || !samePosition(unit.position, approach));
  s.units.push(infantry('approaching', 'army3', approach));
  s.board.terrain[approach.y]![approach.x] = { kind: 'plain' };
  const o = value(observeFourArmy(s, 'army1'));
  const view = fourArmyPlanningView(o);
  const guard = { ...view.units.find((u) => u.id === 'approaching')!, id: 'guard', owner: 'blue', embarkedIn: undefined, position: capital } as const;
  const plan = fourArmyAlliancePlan(o, view, [capital], [guard])!;
  expect(plan.blocksCapture(capital)).toBe(true);
  expect(plan.attackBonus(guard)).toBeGreaterThan(0);
  expect(fourArmyAlliancePlan(o, view, [], [guard])!.attackBonus(guard)).toBe(0);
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

it.each([
  { sourceMapId: 'canyon', seed: 39102, participants: FOUR_ARMY_IDS.slice(0, 3), order: ['army3', 'army1', 'army2'], teams: { army3: 'army1' }, winners: ['army1', 'army3'] },
  {
    sourceMapId: 'strait',
    layoutVersion: 21,
    seed: 39105,
    participants: FOUR_ARMY_IDS,
    order: FOUR_ARMY_IDS,
    teams: { army3: 'army1', army4: 'army2' },
    winners: ['army2', 'army4'],
  },
  { sourceMapId: 'strait', seed: 39105, participants: FOUR_ARMY_IDS, order: FOUR_ARMY_IDS, teams: { army3: 'army1', army4: 'army2' }, winners: ['army1', 'army3'] },
  {
    sourceMapId: 'outpost',
    seed: 39104,
    participants: FOUR_ARMY_IDS,
    order: FOUR_ARMY_IDS,
    teams: { army2: 'army1', army3: 'army1', army4: 'army2' },
    winners: ['army1', 'army2', 'army3'],
  },
] as const)(
  'runs the $sourceMapId alliance to the last surviving team ($winners)',
  (fixture) => {
    const { sourceMapId, seed, participants, order, teams, winners } = fixture;
    const map = value(
      createExpandedBattleMap({
        sourceMapId,
        seed,
        participants,
        order,
        teams,
        ending: 'standard',
        setupVersion: latestFourArmySetup(sourceMapId, participants.length),
        layoutVersion: 'layoutVersion' in fixture ? fixture.layoutVersion : latestExpandedBattleLayout(sourceMapId, participants.length),
        allianceRules: 1,
        rules: { version: 2, tactics: true },
      }),
    );
    let state = value(createFourArmyState(map));
    for (let n = 0; n < 1500 && state.outcome.type === 'ongoing'; n++) {
      const actor = state.round.order[state.round.index]!;
      const observation = value(observeFourArmy(state, actor));
      const command = chooseFourArmyCpuCommand(observation, { difficulty: 'normal', policy: 'balanced' }, FOUR_ARMY_LATEST_CPU_VERSION)!;
      const result = applyFourArmyCommand(state, command);
      state = value(!result.ok && result.error === 'Production facility is occupied' ? applyFourArmyCommand(state, { actor, type: 'endTurn' }) : result);
    }
    expect(battleWinners(state)).toEqual(winners);
    expect(state.decision).toBeUndefined();
  },
  20000,
);
