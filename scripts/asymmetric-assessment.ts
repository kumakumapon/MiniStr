import { authoredArmyCounts, authoredFourSources, isAuthoredFourSource } from '../src/game/asymmetricFourSites';
import { isFixedFourArmySource, RIDGE_AND_WETLAND_LAYOUT_VERSION } from '../src/game/asymmetricBattlefield';
import { FOUR_ARMY_IDS, type FourArmyId } from '../src/game/fourArmyFoundation';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { createFourArmyState, applyFourArmyCommand, observeFourArmy, type FourArmyCommand } from '../src/game/fourArmyEngine';
import type { GameResult, Position } from '../src/game/types';
import { defaultFourArmyCpuSettings, chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';
import { isFourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import { crossingDistances } from '../src/ai/crossing';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { manhattanDistance, positionKey } from '../src/game/terrain';
import { fourArmyOrders } from './fourArmyAssessment';
import { fourArmyRoster, hasDefenseDeadline } from '../src/game/smallBattle';
import { latestFourArmySetup } from '../src/game/fourArmySetup';
import { isGroundUnit } from '../src/game/logistics';

const value = <T>(result: GameResult<T>) => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const [
  stage = 'validation',
  part = '0',
  parts = '1',
  seedText,
  sourceList = stage === 'theme' ? 'canyon,marsh,four-homelands' : 'canyon,marsh,skirmish',
  layout = 'current',
  armyCount,
  cpuVersion = stage === 'theme' ? 'four-army-cpu-v16' : 'four-army-cpu-v7',
  setup = '1',
] = process.argv.slice(2);
if (
  !['training', 'validation', 'routes', 'endurance', 'theme'].includes(stage) ||
  !Number.isInteger(+part) ||
  !Number.isInteger(+parts) ||
  +part < 0 ||
  +parts < 1 ||
  +part >= +parts
)
  throw Error('training|validation|routes|endurance|theme shard shardCount');
const seed = seedText === undefined ? (stage === 'training' ? 33501 : 33509) : Number(seedText);
if (!isFourArmyCpuVersion(cpuVersion)) throw Error('invalid CPU version');
if (setup !== '1' && setup !== '2') throw Error('Setup version must be 1 or 2');
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('invalid seed');
const bearing = (from: Position, to: Position) => {
  const dx = from.x - to.x,
    dy = from.y - to.y;
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : dy > 0 ? 'S' : 'N';
};
const sources = ['canyon', 'marsh', 'skirmish', 'strait', 'river', 'tundra', 'crown', 'encirclement', ...authoredFourSources] as const;
if (armyCount !== undefined && !['3', '4'].includes(armyCount)) throw Error('army count must be 3 or 4');
if (!sourceList.split(',').every((s) => sources.some((v) => v === s)) || !['current', 'previous', 'released', 'before-theme', '4', '10'].includes(layout))
  throw Error('invalid source or layout');
const beforeTheme = { canyon: 5, marsh: 5, 'four-homelands': 16 } as const;
if ((stage === 'theme' || layout === 'before-theme') && !sourceList.split(',').every((source) => Object.hasOwn(beforeTheme, source)))
  throw Error('Unknown theme comparison battlefield');
const releasedLayout = { 'ocean-alliance': 8, 'four-homelands': 8, 'canal-crossroads': 9, 'delayed-power': 11 } as const;
const previousLayout = { 'ocean-alliance': 8, 'four-homelands': 12, 'canal-crossroads': 13, 'delayed-power': 14 } as const;
let index = 0;
for (const source of sources.filter((s) => sourceList.split(',').includes(s)))
  for (const count of [3, 4]) {
    if (
      (armyCount && count !== Number(armyCount)) ||
      (source === 'tundra' && count !== 3) ||
      (isFixedFourArmySource(source) && (layout === '4' || (isAuthoredFourSource(source) ? !authoredArmyCounts(source).some((n) => n === count) : count !== 4))) ||
      (layout === '10' && source !== 'delayed-power')
    )
      continue;
    const ids = FOUR_ARMY_IDS.slice(0, count),
      orders = fourArmyOrders(ids);
    for (const [i, order] of orders.entries())
      for (const tactics of [false, true])
        for (const swap of source === 'skirmish' || source === 'strait' ? [0] : [0, 1]) {
          if (stage === 'theme' && (!tactics || (i !== 0 && i !== orders.length - 1))) continue;
          if (stage === 'endurance' && (i !== 0 || swap !== 0)) continue;
          if (stage === 'routes' && (i !== 0 || tactics || swap !== 0)) continue;
          if (stage === 'training' && (isFixedFourArmySource(source) ? i % (orders.length / count) !== 0 : i >= count)) continue;
          if (index++ % +parts !== +part) continue;
          const offset = swap ? 1 + (i % (count - 1)) : 0;
          const sites = [...ids.slice(offset), ...ids.slice(0, offset)];
          const historicalLayout =
            layout === '4'
              ? 4
              : layout === '10'
                ? 10
                : layout === 'released'
                  ? releasedLayout[source as keyof typeof releasedLayout]
                  : layout === 'previous'
                    ? previousLayout[source as keyof typeof previousLayout]
                    : layout === 'before-theme'
                      ? beforeTheme[source as keyof typeof beforeTheme]
                      : undefined;
          const setupVersion = stage === 'theme' ? latestFourArmySetup(source, count) : setup === '2' ? 2 : 1;
          const map = value(
            createExpandedBattleMap({
              sourceMapId: source,
              ending: stage === 'theme' ? 'standard' : stage === 'endurance' && !hasDefenseDeadline(source) ? 'unlimited' : 'short',
              participants: ids,
              setupVersion,
              order,
              seed,
              rules: { version: stage === 'theme' ? 2 : 1, tactics },
              ...(source === 'skirmish'
                ? { layoutVersion: count === 3 ? 3 : 2 }
                : source === 'strait'
                  ? { layoutVersion: 2 }
                  : { siteArmies: sites, ...(historicalLayout === undefined ? {} : { layoutVersion: historicalLayout }) }),
            }),
          );
          const settings = defaultFourArmyCpuSettings();
          let state = value(createFourArmyState(map)),
            commands = 0,
            fallbacks = 0;
          if (stage === 'routes') {
            const view = fourArmyPlanningView(value(observeFourArmy(state, ids[0]!)));
            for (const [site, army] of sites.entries()) {
              const factories = map.board.terrain.flatMap((row, y) => row.flatMap((t, x) => (t.kind === 'factory' && !t.owner ? [{ x, y }] : [])));
              const enemies = ids.filter((a) => a !== army).map((a) => map.capitals[a]);
              for (const kind of ['infantry', 'tank'] as const) {
                const starts = map.units.filter((u) => u.owner === army && u.kind === kind && u.position).map((u) => u.position!);
                const cost = (targets: Position[]) => Math.min(...starts.map((p) => crossingDistances(view, kind, targets).get(positionKey(p)) ?? Infinity));
                console.log(JSON.stringify({ source, count, layoutVersion: map.match!.layoutVersion, site, kind, nearestFactory: cost(factories), nearestEnemyHQ: cost(enemies) }));
              }
            }
            continue;
          }
          const pressure = fourArmyRoster(ids, () => 0),
            firstFactory = fourArmyRoster<number | null>(ids, () => null);
          const delivered = new Set<string>();
          const landingReplenishments = fourArmyRoster(ids, () => 0);
          const landingCaptures = fourArmyRoster(ids, () => 0);
          const firstLanding = fourArmyRoster<{ round: number; position: Position } | null>(ids, () => null);
          const capitalCaptures = fourArmyRoster(ids, () => 0);
          const production = fourArmyRoster(ids, () => 0);
          const replenished = fourArmyRoster(ids, () => 0);
          const objectiveStreak = fourArmyRoster(ids, () => 0);
          const marshRoutes = fourArmyRoster(ids, () => ({ causeway: 0, perimeter: 0 }));
          const firstObjectiveCapture = { army: null as FourArmyId | null, round: 0 };
          const fallbackReasons: Record<string, number> = {};
          let firstElimination: { army: FourArmyId; round: number; actor: FourArmyId; command: FourArmyCommand['type']; capitalOwner?: FourArmyId } | undefined;
          const landed = new Set<FourArmyId>(),
            crossed = new Set<FourArmyId>(),
            farBankCapture = new Set<FourArmyId>();
          const away = (army: FourArmyId, p: Position) => source === 'river' && (p.y - 6) * (map.capitals[army].y - 6) < 0;
          let attacks = new Map<FourArmyId, { army: FourArmyId; direction: string }[]>();
          while (state.outcome.type === 'ongoing' && commands < 8192 && state.round.round <= 160) {
            const actor = state.round.order[state.round.index]!;
            let command: FourArmyCommand = state.paused ? { type: 'resume', actor } : chooseFourArmyCpuCommand(value(observeFourArmy(state, actor)), settings[actor], cpuVersion)!;
            let next = applyFourArmyCommand(state, command);
            if (!next.ok) {
              const reason = command.type + ': ' + next.error;
              fallbackReasons[reason] = (fallbackReasons[reason] ?? 0) + 1;
              const unit = 'unitId' in command ? command.unitId : 'transportId' in command ? command.transportId : undefined;
              command = unit ? { type: 'wait', actor, unitId: unit } : { type: 'endTurn', actor };
              next = applyFourArmyCommand(state, command);
              fallbacks++;
            }
            const after = value(next);
            if (after.objectiveHold?.army) objectiveStreak[after.objectiveHold.army] = Math.max(objectiveStreak[after.objectiveHold.army], after.objectiveHold.rounds);
            if (command.type === 'produce') production[actor]++;
            if (command.type === 'endTurn' && after.outcome.type === 'ongoing') {
              const nextActor = after.round.order[after.round.index]!;
              const units = new Map(state.units.filter((unit) => unit.owner === nextActor).map((unit) => [unit.id, unit]));
              for (const unit of after.units.filter((item) => item.owner === nextActor)) {
                const old = units.get(unit.id);
                if (old && (unit.hp > old.hp || (unit.fuel ?? 0) > (old.fuel ?? 0) || (unit.ammo ?? 0) > (old.ammo ?? 0))) {
                  replenished[nextActor]++;
                  if (delivered.has(unit.id)) landingReplenishments[nextActor]++;
                }
              }
            }
            if (!firstElimination && after.eliminations.length) {
              const { army, round } = after.eliminations[0]!;
              const { x, y } = after.capitals[army];
              firstElimination = { army, round, actor, command: command.type, capitalOwner: after.board.terrain[y]![x]!.owner };
            }
            if (command.type === 'disembark' || command.type === 'deployCargo') {
              const transport = state.units.find((u) => u.id === command.transportId);
              const fleets = source !== 'ocean-alliance' || sites.indexOf(actor) < 2;
              for (const unit of after.units) {
                if (!unit.position || !state.units.some((before) => before.id === unit.id && before.embarkedIn === transport?.id && !!before.embarkedIn)) continue;
                landed.add(actor);
                if (transport?.kind === 'landingShip' || transport?.kind === 'transportHelicopter') {
                  firstLanding[actor] ??= { round: state.round.round, position: unit.position };
                  if (fleets) delivered.add(unit.id);
                }
              }
            }
            if (stage === 'theme' && source === 'marsh' && map.match!.layoutVersion === RIDGE_AND_WETLAND_LAYOUT_VERSION && command.type === 'move') {
              const unit = after.units.find((candidate) => candidate.id === command.unitId);
              const from = state.units.find((candidate) => candidate.id === command.unitId)?.position;
              const to = unit?.position;
              if (unit && from && to && isGroundUnit(unit.kind) && manhattanDistance(from, to) > 0) {
                if (to.y === 7 && to.x >= 4 && to.x <= 13) marshRoutes[actor].causeway++;
                else if (
                  to.y >= 2 &&
                  to.y <= 11 &&
                  to.x >= 4 &&
                  to.x <= 13 &&
                  (to.x === 4 || to.x === 13 || to.y === 2 || to.y === 11) &&
                  after.board.terrain[to.y]![to.x]!.kind !== 'swamp'
                )
                  marshRoutes[actor].perimeter++;
              }
            }
            if (command.type === 'capture') {
              const unit = state.units.find((u) => u.id === command.unitId);
              const p = unit?.position;
              if (p && state.board.terrain[p.y]![p.x]!.owner !== actor && after.board.terrain[p.y]![p.x]!.owner === actor) {
                if (delivered.has(command.unitId)) landingCaptures[actor]++;
                if (state.board.terrain[p.y]![p.x]!.kind === 'capital') capitalCaptures[actor]++;
                if (!firstObjectiveCapture.army && map.match && 'objective' in map.match && map.match.objective?.position.x === p.x && map.match.objective.position.y === p.y) {
                  firstObjectiveCapture.army = actor;
                  firstObjectiveCapture.round = state.round.round;
                }
              }
            }
            if (source === 'river' && command.type === 'move' && away(actor, command.destination)) crossed.add(actor);
            if (source === 'river' && command.type === 'capture') {
              const p = state.units.find((u) => 'unitId' in command && u.id === command.unitId)?.position;
              if (p && away(actor, p) && state.board.terrain[p.y]![p.x]!.owner !== actor && after.board.terrain[p.y]![p.x]!.owner === actor) farBankCapture.add(actor);
            }
            if (command.type === 'attack') {
              const { unitId, targetId } = command;
              const from = state.units.find((u) => u.id === unitId),
                to = state.units.find((u) => u.id === targetId);
              if (from?.position && to?.position) {
                const list = attacks.get(to.owner) ?? [];
                list.push({ army: actor, direction: bearing(from.position, to.position) });
                attacks.set(to.owner, list);
              }
            }
            if (command.type === 'capture' && firstFactory[actor] === null) {
              const { unitId } = command;
              const p = state.units.find((u) => u.id === unitId)?.position;
              if (p && after.board.terrain[p.y]?.[p.x]?.kind === 'factory' && after.board.terrain[p.y]?.[p.x]?.owner === actor && state.board.terrain[p.y]?.[p.x]?.owner !== actor)
                firstFactory[actor] = state.round.round;
            }
            if (after.round.round !== state.round.round || after.outcome.type !== 'ongoing') {
              for (const [army, hits] of attacks) if (hits.some((a) => hits.some((b) => a.army !== b.army && a.direction !== b.direction))) pressure[army]++;
              attacks = new Map();
            }
            state = after;
            commands++;
          }
          console.log(
            JSON.stringify({
              source,
              sites,
              order,
              tactics,
              seed,
              layoutVersion: map.match!.layoutVersion,
              setupVersion,
              cpuVersion,
              landed: [...landed],
              firstLanding,
              landingCaptures,
              landingReplenishments,
              ...(source === 'marsh' && stage === 'theme' && map.match!.layoutVersion >= 22 ? { marshRoutes } : {}),
              capitalCaptures,
              production,
              replenished,
              fallbackReasons,
              crossed: [...crossed],
              farBankCapture: [...farBankCapture],
              ...(source === 'delayed-power' ? { arrivedAt: state.arrivedAt ?? null } : {}),
              ...(source === 'canal-crossroads' ? { heldRounds: state.objectiveHold?.rounds ?? 0, firstObjectiveCapture, objectiveStreak } : {}),
              eliminated: state.eliminations.length,
              round: state.decision?.round ?? state.round.round,
              commands,
              fallbacks,
              winner: state.outcome.type === 'victory' ? state.outcome.winner : state.outcome.type,
              ...(source === 'encirclement' && state.outcome.type === 'victory' ? { winningTeam: state.outcome.winner === sites[0] ? 'hegemon' : 'alliance' } : {}),
              firstOut: state.eliminations[0]?.army ?? null,
              firstElimination,
              ending: state.decision ? 'deadline' : state.outcome.type === 'ongoing' ? 'cutoff' : 'natural',
              pressure,
              firstFactory,
              properties: fourArmyRoster(ids, (army) => state.board.terrain.flat().filter((t) => t.owner === army).length),
            }),
          );
        }
  }
