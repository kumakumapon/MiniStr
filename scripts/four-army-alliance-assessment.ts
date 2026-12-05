import { createHash } from 'node:crypto';
import { crossingDistances } from '../src/ai/crossing';
import { fourArmyChokePoint } from '../src/ai/fourArmyAlliance';
import { chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION, type FourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { isAsymmetricSource } from '../src/game/asymmetricBattlefield';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { isPropertyTerrainKind } from '../src/game/facilities';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from '../src/game/fourArmyFoundation';
import { latestFourArmySetup } from '../src/game/fourArmySetup';
import { isGroundUnit } from '../src/game/logistics';
import { alliedArmies, battleWinners, isExpandedBattle, smallBattleStandings } from '../src/game/smallBattle';
import { manhattanDistance, positionKey, terrainAt, unitMovementCost } from '../src/game/terrain';
import type { GameResult } from '../src/game/types';
import { unitStats } from '../src/game/units';

const [scenario = 'land', seedText = '39101'] = process.argv.slice(2);
const seed = Number(seedText);
if (!['land', 'sea', 'unequal', 'individual', 'fixed'].includes(scenario) || !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)
  throw Error('Expected land, sea, unequal, individual or fixed and an unsigned 32-bit seed.');
const sourceMapId = scenario === 'sea' ? 'strait' : scenario === 'unequal' ? 'outpost' : scenario === 'fixed' ? 'ocean-alliance' : 'canyon';
const participants = FOUR_ARMY_IDS.slice(0, scenario === 'land' || scenario === 'individual' ? 3 : 4);
const rotate = (offset: number) => [...participants.slice(offset), ...participants.slice(0, offset)];
const order = rotate(Math.floor(seed / participants.length) % participants.length),
  sites = isAsymmetricSource(sourceMapId) ? rotate(seed % participants.length) : participants;
const teams: Partial<Record<FourArmyId, FourArmyId>> | undefined =
  scenario === 'land' || scenario === 'sea'
    ? { army1: 'army1', army2: 'army2', army3: 'army1', army4: 'army2' }
    : scenario === 'unequal'
      ? { army1: 'army1', army2: 'army1', army3: 'army1', army4: 'army2' }
      : undefined;
const value = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const map = value(
  createExpandedBattleMap({
    sourceMapId,
    layoutVersion: latestExpandedBattleLayout(sourceMapId, participants.length),
    setupVersion: latestFourArmySetup(sourceMapId, participants.length),
    ...(isAsymmetricSource(sourceMapId) ? { siteArmies: sites } : {}),
    order,
    participants,
    seed,
    ending: 'standard',
    rules: { version: 2, tactics: true },
    ...(teams ? { allianceRules: 1, teams } : {}),
  }),
);
const initial = value(createFourArmyState(map));
const match = map.match;
if (!isExpandedBattle(match)) throw Error('Expected an expanded battle.');
const teamAssignments = match.teams;
const observations = (state: typeof initial, actor: FourArmyId) => value(observeFourArmy(state, actor));
const site = (army: FourArmyId) => sites.indexOf(army) + 1;

function measure(cpu: FourArmyCpuVersion) {
  let state = initial;
  const journal = createHash('sha256');
  const counts = { commands: 0, fallback: 0, sharedNeutralApproaches: 0, sharedHostileApproaches: 0, occupiedPassageTurns: 0, supportingAttacks: 0, successiveAlliedAttacks: 0 };
  const approaches = new Map<string, FourArmyId>();
  const contested = new Set<string>();
  const previousAttacks = new Map<string, Set<FourArmyId>>();
  while (state.outcome.type === 'ongoing') {
    if (counts.commands === 65536) throw Error('Command limit exceeded.');
    const actor = state.round.order[state.round.index]!;
    const observed = observations(state, actor);
    const allies = observed.units.filter((unit) => unit.position && unit.owner !== actor && alliedArmies(match, actor, unit.owner));
    const convoys = allies.filter((unit) => (unit.kind === 'landingShip' || unit.kind === 'transportHelicopter') && observed.units.some((cargo) => cargo.embarkedIn === unit.id));
    let action = chooseFourArmyCpuCommand(observed, { difficulty: 'normal', policy: 'balanced' }, cpu)!;
    let result = applyFourArmyCommand(state, action);
    if (!result.ok && result.error === 'Production facility is occupied') {
      counts.fallback++;
      action = { actor, type: 'endTurn' };
      result = applyFourArmyCommand(state, action);
    }
    const next = value(result);
    const view = fourArmyPlanningView(observed);
    if (allies.length && action.type === 'move') {
      const { unitId, destination } = action;
      const unit = observed.units.find((u) => u.id === unitId)!;
      const arrived = next.units.find((u) => u.id === unitId)?.position;
      if (unit.position && arrived && positionKey(arrived) === positionKey(destination) && unitStats[unit.kind].capturePower > 0) {
        let closest = 6;
        let goal: { point: string; neutral: boolean } | undefined;
        for (let y = Math.max(0, arrived.y - 5); y < Math.min(view.board.height, arrived.y + 6); y++)
          for (let x = Math.max(0, arrived.x - 5); x < Math.min(view.board.width, arrived.x + 6); x++) {
            const point = { x, y };
            const tile = terrainAt(view.board, point)!;
            if (tile.owner === 'red' || !isPropertyTerrainKind(tile.kind) || manhattanDistance(point, arrived) >= closest) continue;
            const route = crossingDistances(view, unit.kind, [point], 9);
            const distance = route.get(positionKey(arrived)) ?? Infinity;
            if (distance >= closest || distance >= (route.get(positionKey(unit.position)) ?? Infinity)) continue;
            closest = distance;
            goal = { point: positionKey(point), neutral: tile.owner === undefined };
          }
        if (goal) {
          const key = `${teamAssignments[actor]}:${goal.point}`;
          const other = approaches.get(key);
          if (other && other !== actor && !contested.has(key)) {
            contested.add(key);
            if (goal.neutral) counts.sharedNeutralApproaches++;
            else counts.sharedHostileApproaches++;
          }
          if (!other) approaches.set(key, actor);
        }
      }
    }
    if (allies.length && action.type === 'endTurn') {
      if (
        observed.units.some((unit) => {
          const p = unit.position;
          if (unit.owner !== actor || !p) return false;
          const naval = convoys.some((convoy) => manhattanDistance(convoy.position!, p) <= 2 && Number.isFinite(unitMovementCost(view, p, convoy.kind)));
          return (
            fourArmyChokePoint(view, p, naval) &&
            (naval || allies.some((ally) => isGroundUnit(ally.kind) && manhattanDistance(ally.position!, p) <= 2 && Number.isFinite(unitMovementCost(view, p, ally.kind))))
          );
        })
      )
        counts.occupiedPassageTurns++;
    }
    if (allies.length && action.type === 'attack') {
      const { targetId } = action;
      const target = observed.units.find((u) => u.id === targetId)!;
      const p = target.position!;
      const shots = previousAttacks.get(targetId) ?? new Set<FourArmyId>();
      if ([...shots].some((army) => army !== actor && alliedArmies(match, army, actor))) counts.successiveAlliedAttacks++;
      shots.add(actor);
      previousAttacks.set(targetId, shots);
      if (
        observed.alive.some((army) => army !== actor && alliedArmies(match, army, actor) && manhattanDistance(observed.capitals[army], p) <= 3) ||
        convoys.some((unit) => manhattanDistance(unit.position!, p) <= 3) ||
        allies.some(
          (unit) =>
            unitStats[unit.kind].capturePower > 0 &&
            manhattanDistance(unit.position!, p) <= 3 &&
            observed.alive.some(
              (army) => !alliedArmies(match, army, actor) && manhattanDistance(observed.capitals[army], p) <= 2 && manhattanDistance(observed.capitals[army], unit.position!) <= 4,
            ),
        )
      )
        counts.supportingAttacks++;
    }
    if (next.round.round !== state.round.round) {
      approaches.clear();
      contested.clear();
      previousAttacks.clear();
    }
    journal.update(JSON.stringify(action));
    counts.commands++;
    state = next;
  }
  return {
    cpu,
    ...counts,
    round: state.decision?.round ?? state.round.round,
    endedBy: state.decision ? 'deadline' : 'natural',
    winningSites: battleWinners(state).map(site).sort(),
    firstEliminated: state.eliminations[0] ? site(state.eliminations[0].army) : null,
    firstEliminationRound: state.eliminations[0]?.round ?? null,
    standings: smallBattleStandings(state).map((row) => ({ ...row, site: site(row.army) })),
    journal: journal.digest('hex'),
  };
}

console.log(
  JSON.stringify({
    scenario,
    seed,
    sites,
    order,
    teams: match.teams,
    initial: smallBattleStandings(initial),
    baseline: measure('four-army-cpu-v13'),
    coordinated: measure(FOUR_ARMY_LATEST_CPU_VERSION),
  }),
);
