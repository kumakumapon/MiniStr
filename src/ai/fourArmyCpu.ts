import { allyAssignments, validAllyRequests, type AllyRequest } from './allyRequest';
import { canUseLandingShore } from '../game/transportTrial';
import { deploymentStepAvailable } from '../game/deploymentStep';
import { FOUR_SITE_ACCESS_LAYOUT_VERSION, EXPANDED_TERRAIN_LAYOUT_VERSION, isStraitDuelLayout, STRAIT_SUPPLY_LAYOUT_VERSION } from '../game/replacementBattlefieldTerrain';
import { isRidgeOrWetland, isPassLayout } from '../game/asymmetricBattlefield';
import {
  HOMELAND_PORT_LAYOUT_VERSION,
  HOMELAND_ROUTES_LAYOUT_VERSION,
  HOMELAND_DEFENSE_LAYOUT_VERSION,
  HIGHLAND_HOMELAND_LAYOUT_VERSION,
  HOMELAND_SUPPLY_LAYOUT_VERSION,
} from '../game/asymmetricFourSites';
import { isExpandedBattle } from '../game/smallBattle';
import { fourArmyArrival } from '../game/fourArmyArrival';
import { fourArmyObjective } from '../game/fourArmyObjective';
import {
  needsFourArmyRecovery,
  healthyFourArmyCapturers,
  fourArmySupportTargets,
  fourArmyCounterProduction,
  fourArmyBridgeBenefit,
  fourArmyPressureFocus,
} from './fourArmyCpuRecovery';
import { bridgeDestinations } from '../game/bridges';
import { applyGameCommand } from '../game/session';
import { movementPreview } from '../game/commands';
import { forecastCombat } from '../game/combat';
import { canProduceUnit, isPropertyTerrainKind, productionKindsForRule, unitLimit } from '../game/facilities';
import { fixedSupplyAvailable, isServiceTile, isGroundUnit, canServiceUnitAt, depotPositions, repairCost, REPAIR_HP_STEP } from '../game/logistics';
import { supplyStock } from '../game/supplyStock';
import { isArmyPolicy, type ArmyPolicy } from '../game/armyPolicy';
import { isFourArmyCommand, type FourArmyCommand, type FourArmyObservation } from '../game/fourArmyEngine';
import { FOUR_ARMY_SETUP_LIMITS, FOUR_ARMY_UNIT_CEILING } from '../game/fourArmySetup';
import { alliedArmies, fourArmyUnitLimit, protectedFourArmyBridge } from '../game/smallBattle';
import { FOUR_ARMY_IDS } from '../game/fourArmyFoundation';
import { isDeployedUnit, type Position, type Unit } from '../game/types';
import { isEmbarkableUnit, unitCategory, unitCost, unitStats } from '../game/units';
import { fourArmyRuleVersion } from '../game/fourArmyRules';
import { freeCargoSlots } from '../game/seaAirTransport';
import { hasOnwardSupply, carrierOrder, carrierRecoveryOrder, withCargoManifest } from './seaAirOrders';
import { manhattanDistance, positionKey, terrainAt, unitMovementCost } from '../game/terrain';
import { crossingDistances } from './crossing';
import { exactKeys, fourArmyPlanningView, isFourArmyObservation, record } from './fourArmyObservation';
import { fourArmyAlliancePlan } from './fourArmyAlliance';
import type { CpuDifficulty } from './rules';
import { fourArmyCpuOrder, smallBattleFocus } from './fourArmyCpuOrder';
import { FOUR_ARMY_CPU_VERSION, isFourArmyCpuCompatible, isFourArmyCpuVersion, type FourArmyCpuVersion } from './fourArmyCpuVersion';

export interface FourArmyCpuOptions {
  difficulty: CpuDifficulty;
  policy: ArmyPolicy;
}
export type FourArmyCpuSettings = Record<(typeof FOUR_ARMY_IDS)[number], FourArmyCpuOptions>;
export const defaultFourArmyCpuSettings = (): FourArmyCpuSettings =>
  Object.fromEntries(FOUR_ARMY_IDS.map((a) => [a, { difficulty: 'normal', policy: 'balanced' }])) as FourArmyCpuSettings;
export const isFourArmyCpuOptions = (v: unknown): v is FourArmyCpuOptions =>
  record(v) && exactKeys(v, ['difficulty', 'policy']) && ['easy', 'normal', 'hard'].some((d) => d === v.difficulty) && isArmyPolicy(v.policy);
export const isFourArmyCpuSettings = (v: unknown): v is FourArmyCpuSettings => record(v) && exactKeys(v, FOUR_ARMY_IDS) && FOUR_ARMY_IDS.every((a) => isFourArmyCpuOptions(v[a]));

/** Validate on the known board only. The authoritative four-army engine validates again on commit. */
export function isObservedFourArmyCommand(o: FourArmyObservation, command: unknown): command is FourArmyCommand {
  if (o.outcome.type !== 'ongoing' || o.round.phase !== 'active' || o.round.order[o.round.index] !== o.viewer || !o.alive.includes(o.viewer)) return false;
  if (!isFourArmyCommand(command) || command.actor !== o.viewer || command.type === 'resume' || command.type === 'cancelReservation' || command.type === 'surrender') return false;
  if (!o.rules && ['fortify', 'recon', 'ambush', 'logistics', 'repairReserve'].includes(command.type)) return false;
  if (command.type === 'endTurn') return true;
  if ('unitId' in command && !o.units.some((u) => u.id === command.unitId && u.owner === o.viewer)) return false;
  if ('transportId' in command && !o.units.some((u) => u.id === command.transportId && u.owner === o.viewer)) return false;
  if (command.type === 'embarkCargo' && command.unitIds.some((id) => !o.units.some((unit) => unit.id === id && unit.owner === o.viewer))) return false;
  if (command.type === 'deployCargo' && command.deployments.some((slot) => !o.units.some((unit) => unit.id === slot.unitId && unit.owner === o.viewer))) return false;
  if (command.type === 'merge' && !o.units.some((u) => u.id === command.targetId && u.owner === o.viewer)) return false;
  if (command.type === 'produce' && o.board.terrain[command.factory.y]?.[command.factory.x]?.owner !== o.viewer) return false;
  if (['bridge', 'destroyBridge'].includes(command.type) && !isExpandedBattle(o.match)) return false;
  if (command.type === 'destroyBridge' && protectedFourArmyBridge(o, o.viewer, command.destination)) return false;
  if (
    command.type === 'produce' &&
    o.unitLimitPerArmy !== undefined &&
    o.units.filter((u) => u.owner === o.viewer).length >= fourArmyUnitLimit(o.match, o.unitLimitPerArmy, o.viewer, o.setupVersion)
  )
    return false;
  if (
    command.type === 'produce' &&
    !canProduceUnit(o.board.terrain[command.factory.y]?.[command.factory.x]?.kind ?? 'plain', command.kind, 'facility-v2', fourArmyRuleVersion(o.rules))
  )
    return false;
  const { actor, ...c } = command;
  return actor === o.viewer && applyGameCommand(fourArmyPlanningView(o), c).ok;
}

/** Preselect at most one alternate on the same observation. No access to hidden occupants. */
export function alternateProduction(o: FourArmyObservation, command: FourArmyCommand, version: FourArmyCpuVersion): FourArmyCommand | undefined {
  if (
    (version !== 'four-army-cpu-v27' && version !== 'four-army-cpu-v28' && version !== 'four-army-cpu-v29' && version !== 'four-army-cpu-v30') ||
    command.type !== 'produce' ||
    command.actor !== o.viewer
  )
    return;
  const seen = new Set(o.visible.map(positionKey));
  const choices: Position[] = [];
  o.board.terrain.forEach((row, y) =>
    row.forEach((tile, x) => {
      if (tile.owner === o.viewer && (x !== command.factory.x || y !== command.factory.y) && canProduceUnit(tile.kind, command.kind, 'facility-v2', fourArmyRuleVersion(o.rules)))
        choices.push({ x, y });
    }),
  );
  // Prefer visible, then nearby facilities. Equal candidates retain board order.
  choices.sort((a, b) => Number(seen.has(positionKey(b))) - Number(seen.has(positionKey(a))) || manhattanDistance(a, command.factory) - manhattanDistance(b, command.factory));
  for (const factory of choices) {
    const candidate = { ...command, factory };
    if (isObservedFourArmyCommand(o, candidate)) return candidate;
  }
}

/** A rejected order must never be used to probe private occupancy. */
export function rejectedFourArmyCpuOrder(command: FourArmyCommand): FourArmyCommand {
  const { actor } = command;
  const unitId = 'unitId' in command ? command.unitId : 'transportId' in command ? command.transportId : undefined;
  return unitId ? { actor, type: 'wait', unitId } : { actor, type: 'endTurn' };
}

/** Routine production target. Emergency reinforcements may use the remaining legal slots. */
export function fourArmyProductionTarget(rosterLimit: number, count: number, difficulty: CpuDifficulty, version: FourArmyCpuVersion, minority = false): number {
  const reinforcedProduction =
    version === 'four-army-cpu-v16' ||
    version === 'four-army-cpu-v17' ||
    version === 'four-army-cpu-v18' ||
    version === 'four-army-cpu-v19' ||
    version === 'four-army-cpu-v20' ||
    version === 'four-army-cpu-v21' ||
    version === 'four-army-cpu-v22' ||
    version === 'four-army-cpu-v23' ||
    version === 'four-army-cpu-v24' ||
    version === 'four-army-cpu-v25' ||
    version === 'four-army-cpu-v26' ||
    version === 'four-army-cpu-v27' ||
    version === 'four-army-cpu-v28' ||
    version === 'four-army-cpu-v29' ||
    version === 'four-army-cpu-v30';
  const fullProduction = version === 'four-army-cpu-v15' || reinforcedProduction;
  const compactGoal = FOUR_ARMY_SETUP_LIMITS[2].compact;
  const normalUsesLimit = fullProduction && count >= 3 && (rosterLimit <= compactGoal || minority);
  const scale = difficulty === 'easy' ? 0.45 : difficulty === 'normal' && !normalUsesLimit ? 0.7 : 1;
  const scaledLimit = Math.max(4, Math.floor(rosterLimit * scale));
  // Reinforced compact armies keep at least the familiar 12-slot target.
  return reinforcedProduction && count >= 3 && difficulty === 'normal' ? Math.min(rosterLimit, Math.max(compactGoal, scaledLimit)) : scaledLimit;
}

/** Optional diagnostics for offline matches. No game state or private occupancy is passed to the observer. */
export interface FourArmyDecisionTrace {
  checkpoint(reason: string, subtotal: number): void;
  candidate(command: FourArmyCommand, score: number, reason?: string): void;
  ranked(candidates: readonly { command: FourArmyCommand; score: number }[]): void;
}

/** One deterministic decision; only sanitized observations enter this function or the Worker. */
export function chooseFourArmyCpuCommand(
  input: unknown,
  options: unknown,
  cpuVersion: FourArmyCpuVersion = FOUR_ARMY_CPU_VERSION,
  trace?: FourArmyDecisionTrace,
  requests?: readonly AllyRequest[],
): FourArmyCommand | undefined {
  if (!isFourArmyObservation(input) || !isFourArmyCpuOptions(options) || !isFourArmyCpuVersion(cpuVersion)) throw Error('Invalid four-army CPU input');
  const o = input;
  if (!isFourArmyCpuCompatible(cpuVersion, o.match?.version)) throw Error('Incompatible match CPU version');
  const coordinatedTransport = cpuVersion === 'four-army-cpu-v30';
  const timelyTransport = coordinatedTransport || cpuVersion === 'four-army-cpu-v29';
  const transportSupport = timelyTransport || cpuVersion === 'four-army-cpu-v28';
  const islandSupport = transportSupport || cpuVersion === 'four-army-cpu-v26' || cpuVersion === 'four-army-cpu-v27';
  const coastalFollowup = islandSupport || cpuVersion === 'four-army-cpu-v25';
  const revisedCoast = coastalFollowup || cpuVersion === 'four-army-cpu-v24';
  const shoreStrategy = revisedCoast || cpuVersion === 'four-army-cpu-v22' || cpuVersion === 'four-army-cpu-v23';
  const recovery = cpuVersion === 'four-army-cpu-v21' || shoreStrategy;
  const improvedPickup = recovery || cpuVersion === 'four-army-cpu-v20';
  const coastalDefense = cpuVersion === 'four-army-cpu-v18' || cpuVersion === 'four-army-cpu-v19' || improvedPickup;
  const wetlandStrategy = cpuVersion === 'four-army-cpu-v17' || coastalDefense;
  const fullProduction = cpuVersion === 'four-army-cpu-v15' || cpuVersion === 'four-army-cpu-v16' || wetlandStrategy;
  const coordination = cpuVersion === 'four-army-cpu-v14' || fullProduction;
  const decisive = cpuVersion === 'four-army-cpu-v13' || coordination;
  const revisedLandings = cpuVersion === 'four-army-cpu-v12' || decisive;
  const straitStrategy = cpuVersion === 'four-army-cpu-v11' || revisedLandings;
  const modernCoast = straitStrategy || cpuVersion === 'four-army-cpu-v10';
  const coastalCampaign = cpuVersion === 'four-army-cpu-v9' || modernCoast;
  const catalogStrategy = cpuVersion === 'four-army-cpu-v8' || coastalCampaign,
    improved = cpuVersion === 'four-army-cpu-v7' || catalogStrategy,
    modernSix = cpuVersion === 'four-army-cpu-v6' || improved;
  const lateRound = o.match?.ending === 'standard' || o.match?.ending === 'extended' ? o.match.roundLimit! - 4 : 16;
  const late = (cpuVersion === 'four-army-cpu-v5' || modernSix) && o.match?.roundLimit !== undefined && o.round.round >= lateRound;
  if (o.outcome.type !== 'ongoing' || o.round.phase !== 'active' || o.round.order[o.round.index] !== o.viewer || !o.alive.includes(o.viewer)) return undefined;
  const view = fourArmyPlanningView(o),
    own = view.units.filter((u) => o.units.some((original) => original.id === u.id && original.owner === o.viewer)),
    enemies = view.units.filter(isDeployedUnit).filter((u) => u.owner === 'blue');
  let preview: ReturnType<typeof movementPreview> | undefined;
  const movesFor = (id: string) => (preview ??= movementPreview(view, 'red'))(id);
  const serviceView =
    isExpandedBattle(o.match) && o.alive.some((a) => a !== o.viewer && alliedArmies(o.match, a, o.viewer))
      ? {
          ...view,
          board: {
            ...view.board,
            terrain: view.board.terrain.map((row, y) =>
              row.map((t, x) => ({
                ...t,
                owner: o.board.terrain[y]![x]!.owner === undefined ? undefined : o.board.terrain[y]![x]!.owner === o.viewer ? ('red' as const) : ('blue' as const),
              })),
            ),
          },
        }
      : view;
  if (requests && !validAllyRequests(requests, o)) throw Error('Invalid ally request');
  const tasks = requests && allyAssignments(view, own, requests);
  const ready = own.filter((u) => isDeployedUnit(u) && !u.hasActed).sort((a, b) => a.id.localeCompare(b.id, 'en'));
  const ownIds = o.rules?.version === 2 ? new Set(own.map((unit) => unit.id)) : undefined;
  const aircraft = ownIds ? own.filter((unit) => unitCategory[unit.kind] === 'air').length : 0;
  const enemyShips = ownIds && enemies.some((unit) => unitCategory[unit.kind] === 'sea');

  const candidates: { command: FourArmyCommand; score: number; key: string }[] = [];
  const modern = cpuVersion !== 'four-army-cpu-v1',
    order = fourArmyCpuOrder(o),
    visible = new Set(o.visible.map(positionKey));
  const add = (command: FourArmyCommand, score: number, reason?: string) => {
    if (ownIds && (command.type === 'embark' || command.type === 'disembark')) command = { ...withCargoManifest(view, command, ownIds), actor: command.actor };
    trace?.candidate(command, score, reason);
    if (Number.isFinite(score)) candidates.push({ command, score, key: modern ? order.key(command) : JSON.stringify(command) });
  };
  const actor = o.viewer,
    cautious = options.policy === 'defensive' ? 0.65 : options.policy === 'offensive' ? 0.2 : 0.4;
  const rosterLimit = fourArmyUnitLimit(o.match, o.unitLimitPerArmy ?? unitLimit(view.board, 12), actor, o.setupVersion);
  const timedMatch = improved && isExpandedBattle(o.match) && o.match.roundLimit !== undefined ? o.match : undefined;
  const catalogMatch = catalogStrategy && isExpandedBattle(o.match) ? o.match : undefined;
  const source = catalogMatch?.sourceMapId;
  const wetlandAdvance = wetlandStrategy && source === 'marsh' && isPassLayout(o.match?.layoutVersion);
  const opposingSites = fullProduction && (source === 'outpost' || source === 'frontier') ? o.match!.participants.filter((army) => !alliedArmies(o.match, army, actor)) : [];
  const minority = opposingSites.length === 3 && opposingSites.every((army) => alliedArmies(o.match, opposingSites[0]!, army));
  const home = o.capitals[actor];
  const homelandFront =
    (revisedCoast || cpuVersion === 'four-army-cpu-v23') &&
    catalogMatch?.sourceMapId === 'four-homelands' &&
    (catalogMatch.layoutVersion === HOMELAND_ROUTES_LAYOUT_VERSION || catalogMatch.layoutVersion === HOMELAND_PORT_LAYOUT_VERSION) &&
    catalogMatch.ending === 'standard' &&
    catalogMatch.participants.length === 4 &&
    new Set(Object.values(catalogMatch.teams)).size === 4 &&
    o.rules?.version === 2 &&
    !o.rules.transportTrial &&
    !o.rules.deploymentMove;
  // The northeast factory sits in front of the pass. Respond to an observed
  // capture threat there until the first elimination opens a second front.
  // Keep the factory approach staffed in the opening unless capture is imminent.
  const passRadius = revisedCoast && o.round.round < 11 ? 1 : 3;
  const northeastPass = homelandFront && catalogMatch.siteArmies?.[1] === actor && o.alive.length === 4;
  const defendPass = northeastPass && enemies.some((enemy) => unitStats[enemy.kind].capturePower > 0 && manhattanDistance(home, enemy.position) <= passRadius);
  const attackersNearHome = minority || defendPass ? enemies.filter((unit) => isGroundUnit(unit.kind) && manhattanDistance(unit.position!, home) <= 6) : [];
  const protectCapital = attackersNearHome.some((unit) => unitStats[unit.kind].capturePower > 0 && manhattanDistance(unit.position!, home) <= 4);
  const capitalGuard = protectCapital ? own.find((unit) => unit.position && positionKey(unit.position) === positionKey(home)) : undefined;
  const outpostBreakthrough =
    minority && source === 'outpost' && attackersNearHome.length === 0 && o.board.terrain.flat().filter((tile) => tile.kind === 'factory' && tile.owner === actor).length >= 2;
  const coastal = source === 'ocean-alliance' || source === 'four-homelands';
  const continental = source === 'ocean-alliance' && isExpandedBattle(o.match) && o.match.variant !== 'open' && o.match.siteArmies!.indexOf(actor) >= 2;
  const continentalDefense = continental && modernCoast;
  const coalitionAssault =
    decisive &&
    source === 'ocean-alliance' &&
    (timedMatch?.ending === 'standard' || timedMatch?.ending === 'extended') &&
    timedMatch.variant !== 'open' &&
    o.rules?.version === 2 &&
    !continental;
  const coastalStart = continental ? (continentalDefense ? 5 : 3) : source === 'ocean-alliance' ? 10 : 6;
  const straitCampaign =
    straitStrategy &&
    (source === 'strait-revised' ||
      (source === 'strait' &&
        (o.match?.layoutVersion === EXPANDED_TERRAIN_LAYOUT_VERSION || o.match?.layoutVersion === FOUR_SITE_ACCESS_LAYOUT_VERSION || isStraitDuelLayout(o.match?.layoutVersion))));
  const straitDuel = coastalDefense && source === 'strait' && o.match?.participants.length === 2;
  // Restrict the change to ordinary shore access. The beach trial has its own limited pickup cells.
  const straitBoarding = recovery && straitDuel && o.rules?.version === 2 && o.rules.transportTrial !== 'coastal-beaches-v1';
  const supplyDuel = straitBoarding && !o.rules?.transportTrial && catalogMatch?.layoutVersion === STRAIT_SUPPLY_LAYOUT_VERSION;
  const shoreSupply =
    (coastalFollowup && supplyDuel) || (shoreStrategy && straitBoarding && o.rules?.deploymentMove === 1 && o.match?.layoutVersion === STRAIT_SUPPLY_LAYOUT_VERSION);
  const openingGuard = o.round.round <= 5;
  // Cover the second crossing without delaying loading or depot capture.
  // A depleted force needs the engineer back after round six. Visible HQ
  // threats still take precedence, regardless of the number of survivors.
  const guardThrough = coastalFollowup && own.length < 6 ? 6 : 8;
  // The northwestern engineer joins the second crossing too early when
  // other units can already cover it. Use the physical site, not turn order.
  const northReserve = islandSupport && home.y < o.board.height / 2 && own.length >= 6;
  const coverReinforcements = revisedCoast && supplyDuel && o.round.round <= (northReserve ? 9 : guardThrough);
  const capitalThreat = straitDuel && enemies.some((enemy) => unitStats[enemy.kind].capturePower > 0 && manhattanDistance(home, enemy.position) <= 4);
  const straitGuard =
    straitDuel && (capitalThreat || openingGuard || coverReinforcements)
      ? own.find((unit) => unit.kind === 'engineer' && unit.position && manhattanDistance(unit.position, home) === 0)
      : undefined;
  const islandLanding = revisedLandings && source === 'strait-revised';
  // On the three-army board the first convoy can secure a neutral facility before switching to the enemy capitals.
  const openingLanding = revisedLandings && straitCampaign && source === 'strait' && o.match?.participants.length === 3 && o.round.round <= 3;
  const coastalOffensive = (coastal && coastalCampaign && o.round.round >= coastalStart) || straitCampaign;
  const frontierAssault =
    decisive &&
    timedMatch?.sourceMapId === 'frontier' &&
    (timedMatch.ending === 'standard' || timedMatch.ending === 'extended') &&
    timedMatch.participants.length === 4 &&
    o.rules?.version === 2 &&
    o.round.round >= 3;
  const secureLanding = islandLanding || openingLanding;
  const homelandCampaign = modernCoast && source === 'four-homelands' && coastalOffensive;
  const supporting = islandSupport && homelandFront;
  const southeastIsland = supporting && catalogMatch.siteArmies?.[3] === actor;
  const capitalPush = source !== 'four-homelands' || o.round.round >= (southeastIsland ? 10 : 11);
  // In the last 12 rounds of a standard match, prioritize an immediate HQ capture.
  const homelandAssault = homelandFront && o.round.round >= 21;
  const canal = source === 'canal-crossroads';
  const lateArrival = source === 'delayed-power' && !(isExpandedBattle(o.match) && o.match.variant === 'open');
  const homePressure = coastalCampaign && continental && enemies.some((e) => manhattanDistance(e.position!, o.capitals[actor]) <= 5);
  const encirclement = timedMatch?.sourceMapId === 'encirclement';
  const centralPower = timedMatch?.sourceMapId === 'crown' && timedMatch.layoutVersion === 6;
  const passMatch =
    timedMatch && (centralPower || (isRidgeOrWetland(timedMatch.sourceMapId) && (timedMatch.layoutVersion === 5 || isPassLayout(timedMatch.layoutVersion))))
      ? timedMatch
      : undefined;
  const threeWay = passMatch?.participants.length === 3;
  // Each site has one pursuer while all participants are alive, including the exposed central site.
  const openingOrder = passMatch && (threeWay || centralPower) && o.alive.length === passMatch.participants.length ? passMatch.initialOrder : undefined;
  const orderedRival = openingOrder ? openingOrder[(openingOrder.indexOf(actor) + 1) % openingOrder.length] : undefined;
  const alliesCoordinate = coordination && isExpandedBattle(o.match) && o.match.allianceRules !== undefined && o.alive.some((a) => a !== actor && alliedArmies(o.match, a, actor));
  const newAlliance = alliesCoordinate && isExpandedBattle(o.match) && o.match.allianceRules === 1;
  const assignedRival = newAlliance && orderedRival && alliedArmies(o.match, orderedRival, actor) ? undefined : orderedRival;
  const cyclic = cpuVersion === 'four-army-cpu-v5' || modernSix ? smallBattleFocus(o) : undefined;
  const ownership = (a: string) => o.board.terrain.flat().filter((t) => t.owner === a).length;
  const opponents = o.alive.filter((a) => !alliedArmies(o.match, a, actor));
  const focus =
    assignedRival ??
    (improved && cyclic
      ? fourArmyPressureFocus(o)
      : modernSix && cyclic
        ? opponents.sort((a, b) => ownership(b) - ownership(a) || Number(b === cyclic) - Number(a === cyclic))[0]
        : cyclic);
  const properties = o.board.terrain.flatMap((row, y) =>
    row.flatMap((t, x) =>
      isPropertyTerrainKind(t.kind) &&
      (t.owner === undefined || !alliedArmies(o.match, t.owner, actor)) &&
      (!focus || (improved && !threeWay) || newAlliance || t.owner === undefined || t.owner === focus)
        ? [{ x, y }]
        : [],
    ),
  );
  const localRoads = minority && o.round.round <= 10 ? crossingDistances(view, 'infantry', [home]) : undefined;
  const economicSites = localRoads
    ? properties.filter((p) => {
        const tile = terrainAt(view.board, p)!;
        return (tile.kind === 'factory' || tile.kind === 'city') && (localRoads.get(positionKey(p)) ?? Infinity) <= (source === 'frontier' ? 13 : 8);
      })
    : [];
  const localFactories = economicSites.filter((p) => terrainAt(view.board, p)?.kind === 'factory');
  const factoryRoute = localFactories.length ? crossingDistances(view, 'infantry', localFactories) : undefined;
  const economyRoute = economicSites.length ? crossingDistances(view, 'infantry', economicSites) : undefined;
  const alliancePlan = alliesCoordinate ? fourArmyAlliancePlan(o, view, properties, enemies) : undefined;
  const supportRoster = newAlliance && alliancePlan ? [...own, ...alliancePlan.friends] : own;
  const reserve = lateArrival ? fourArmyArrival(o.match)?.army : undefined;
  const mobilization = o.mobilization;
  const recentArrival =
    lateArrival && mobilization
      ? [...opponents]
          .filter((army) => {
            const round = mobilization.arrived[army];
            return round !== undefined && o.round.round < round + 6;
          })
          .sort((a, b) => mobilization.arrived[b]! - mobilization.arrived[a]!)[0]
      : undefined;
  const activeReserve = recentArrival ?? (reserve && opponents.includes(reserve) && o.arrivedAt !== undefined && o.round.round < o.arrivedAt + 6 ? reserve : undefined);
  const assaultTarget =
    lateArrival && o.round.round >= 7 ? (activeReserve ?? [...opponents].sort((a, b) => ownership(b) - ownership(a) || order.compare(o.capitals[a], o.capitals[b]))[0]) : undefined;
  const hostileHomes = o.alive
    .filter(
      (a) =>
        !alliedArmies(o.match, a, actor) && (!focus || a === focus) && (!assaultTarget || a === assaultTarget) && o.board.terrain[o.capitals[a].y]![o.capitals[a].x]!.owner === a,
    )
    .map((a) => o.capitals[a]);
  // Only a friendly capturer on an opposing HQ warrants diverting escorts.
  const occupiedHomes = supporting
    ? opponents.map((a) => o.capitals[a]).filter((h) => own.some((u) => u.position && unitStats[u.kind].capturePower > 0 && manhattanDistance(u.position, h) === 0))
    : [];
  const threatensClaim = (target: Unit & { position: Position }) => occupiedHomes.some((h) => manhattanDistance(h, target.position) <= 2);
  const coastalHomes = frontierAssault ? hostileHomes : coastalOffensive ? opponents.map((a) => o.capitals[a]) : [];
  const outpostCapitalRoutes = outpostBreakthrough && hostileHomes.length ? crossingDistances(view, 'infantry', hostileHomes) : undefined;
  // A usable bridge can still require a long detour around the channel.
  const straitRange = straitCampaign ? crossingDistances(view, 'infantry', coastalHomes) : undefined;
  const troopTransport = (u: Unit) => u.kind === 'landingShip' || u.kind === 'transportHelicopter';
  // A helicopter pickup square is not the enemy capital. Moving to another
  // pickup square must not outrank boarding a ready transport.
  const airPickup = improvedPickup && straitCampaign && ready.some((unit) => unit.kind === 'transportHelicopter' && !unit.hasMoved && freeCargoSlots(view, unit) > 0);
  const neighbours = (p: Position): Position[] => [
    { x: p.x - 1, y: p.y },
    { x: p.x + 1, y: p.y },
    { x: p.x, y: p.y - 1 },
    { x: p.x, y: p.y + 1 },
  ];
  const hasSeaAccess = (p: Position) => neighbours(p).some((next) => terrainAt(view.board, next)?.kind === 'sea');
  const capitalRoutes = new Map<Unit['kind'], ReadonlyMap<string, number>>();
  const reachesCapital = (u: Unit) => {
    if (!coastalHomes.length || !u.position) return false;
    let route = capitalRoutes.get(u.kind);
    if (!route) {
      route = crossingDistances(view, u.kind, coastalHomes);
      capitalRoutes.set(u.kind, route);
    }
    return route.has(positionKey(u.position));
  };
  const airliftRange = frontierAssault ? crossingDistances(view, 'infantry', hostileHomes) : undefined;
  const frontsNeedSupply = frontierAssault || minority;
  const frontSupplies = frontsNeedSupply
    ? [
        ...depotPositions(serviceView)
          .filter((site) => site.owner === 'red')
          .map((site) => site.position),
        ...own.filter((unit) => unit.kind === 'apc' && unit.position && supplyStock(unit) > 0).map((unit) => unit.position!),
      ].flatMap(neighbours)
    : [];
  const frontNeedsSupplies = frontsNeedSupply
    ? own.filter(
        (unit) =>
          isGroundUnit(unit.kind) &&
          unit.kind !== 'apc' &&
          unit.position &&
          ((unit.fuel ?? unitStats[unit.kind].fuel) <= unitStats[unit.kind].fuel / 2 || (minority && unitStats[unit.kind].ammo > 0 && unit.ammo === 0)),
      )
    : [];
  const needsFerry = (u: Unit) =>
    !reachesCapital(u) ||
    (!!straitRange && !!u.position && (straitRange.get(positionKey(u.position)) ?? Infinity) > 10) ||
    (!!airliftRange && !!u.position && (airliftRange.get(positionKey(u.position)) ?? Infinity) > 12);
  const stranded = coastalOffensive || frontierAssault ? own.filter((u) => u.position && unitStats[u.kind].capturePower > 0 && needsFerry(u)) : [];
  const landingPorts = coastalOffensive ? properties.filter((p) => terrainAt(view.board, p)?.kind === 'port' && hasSeaAccess(p)) : [];
  // The normal round-40 switch lies beyond these short matches' deadlines.
  const passAssault = encirclement ? o.round.round >= 5 : passMatch && o.round.round >= (centralPower ? 2 : threeWay ? 9 : 6);
  const hold = improved ? fourArmyObjective(o.match)?.position : undefined;
  const assault = passAssault || frontierAssault || assaultTarget !== undefined;
  const goals = hold ? [hold, ...hostileHomes, ...properties] : [...hostileHomes, ...properties];
  const combatGoals = hold ? [hold] : modernSix && (improved || o.alive.length <= 2) && (assault || o.round.round >= 40) && hostileHomes.length ? hostileHomes : goals;
  // Both coastal layouts have their mainland approach at this public tile.
  const mainland = coastal ? crossingDistances(view, 'infantry', [{ x: 8, y: 6 }]) : undefined;
  const mainlandProperties = coastal ? properties.filter((p) => mainland?.has(positionKey(p))) : [];
  const coastalOrders = coastal && mainland && !mainland.has(positionKey(o.capitals[actor]));
  const landingFactory =
    coastalDefense &&
    homelandCampaign &&
    (catalogMatch?.layoutVersion === HIGHLAND_HOMELAND_LAYOUT_VERSION ||
      catalogMatch?.layoutVersion === HOMELAND_SUPPLY_LAYOUT_VERSION ||
      catalogMatch?.layoutVersion === HOMELAND_DEFENSE_LAYOUT_VERSION ||
      catalogMatch?.layoutVersion === HOMELAND_ROUTES_LAYOUT_VERSION ||
      catalogMatch?.layoutVersion === HOMELAND_PORT_LAYOUT_VERSION) &&
    catalogMatch.siteArmies?.[3] === actor
      ? mainlandProperties.find((p) => p.y >= o.board.height - 4 && terrainAt(view.board, p)?.kind === 'factory')
      : undefined;
  const factoryApproach = landingFactory ? crossingDistances(view, 'infantry', [landingFactory], 6) : undefined;
  const landingInfantry = factoryApproach
    ? own
        .filter(isDeployedUnit)
        .filter((unit) => unitStats[unit.kind].capturePower > 0 && unit.hp >= 60 && factoryApproach.has(positionKey(unit.position)))
        .sort((a, b) => factoryApproach.get(positionKey(a.position))! - factoryApproach.get(positionKey(b.position))!)[0]
    : undefined;

  const homeIsland = islandLanding ? crossingDistances(view, 'infantry', [o.capitals[actor]]) : undefined;
  const coalitionRange = coalitionAssault ? crossingDistances(view, 'infantry', coastalHomes) : undefined;
  const suppliedLand = islandLanding
    ? crossingDistances(
        view,
        'infantry',
        o.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.owner === actor && canServiceUnitAt(tile.kind, 'infantry') ? [{ x, y }] : []))),
      )
    : undefined;
  const beachheads = secureLanding
    ? properties.filter((p) => {
        const kind = terrainAt(view.board, p)!.kind;
        return (kind === 'city' || kind === 'factory') && !suppliedLand?.has(positionKey(p));
      })
    : homelandCampaign
      ? mainlandProperties.filter((p) => terrainAt(view.board, p)?.kind === 'factory' && !terrainAt(view.board, p)?.owner)
      : [];
  const neutralBeachheads = secureLanding ? beachheads.filter((p) => !terrainAt(view.board, p)!.owner) : [];
  const landingGoals =
    secureLanding && beachheads.length
      ? [...(neutralBeachheads.length ? neutralBeachheads : beachheads), ...coastalHomes]
      : coastalHomes.length
        ? coastalHomes
        : coastalOrders && mainlandProperties.length
          ? mainlandProperties
          : goals;
  const supportedLanding = straitCampaign || homelandCampaign || frontierAssault || (continentalDefense && coastalOffensive);
  const occupied = supportedLanding || minority ? new Set(view.units.filter(isDeployedUnit).map((unit) => positionKey(unit.position))) : undefined;
  // Preserve the opening assignments and price visible queues once the armies pursue a remaining rival.
  const wetlandPursuit = wetlandAdvance && passAssault && (o.alive.length === 2 || o.round.round >= 18);
  const traffic = wetlandPursuit
    ? new Map(
        view.units
          .filter(isDeployedUnit)
          .filter((unit) => isGroundUnit(unit.kind))
          .map((unit) => [positionKey(unit.position), unit.owner === 'red' ? 3 : 2]),
      )
    : undefined;
  const danger = (u: Unit, p: Position): number => {
    const moved = { ...u, position: p };
    return enemies.reduce((sum, e) => {
      if (!e.position || manhattanDistance(e.position, p) > 5) return sum;
      const shot = forecastCombat(view, e, moved);
      return sum + (shot.ok ? shot.value.outgoing.max : 0);
    }, 0);
  };
  if (coastalDefense && o.rules?.deploymentMove === 1) {
    for (const unit of own.filter(isDeployedUnit).filter((unit) => deploymentStepAvailable(view, unit))) {
      const targets = unitStats[unit.kind].capturePower > 0 ? [...properties, ...hostileHomes] : hostileHomes;
      const distance = crossingDistances(view, unit.kind, targets);
      const from = distance.get(positionKey(unit.position)) ?? Infinity;
      const risk = danger(unit, unit.position);
      // Let the initial landings hold their supply line during the guard phase.
      const holdShore = straitBoarding && (openingGuard || fixedSupplyAvailable(serviceView, unit.position, unit.kind, 'red'));
      for (const destination of movesFor(unit.id)) {
        const exposure = danger(unit, destination);
        const closer = (distance.get(positionKey(destination)) ?? Infinity) < from;
        const safer = exposure < risk;
        const retreat = safer && risk >= unit.hp && exposure < unit.hp;
        const suppliedAdvance = !islandSupport || !supplyDuel || o.round.round > guardThrough || fixedSupplyAvailable(serviceView, destination, unit.kind, 'red');
        const advance = closer && !holdShore && exposure === 0 && suppliedAdvance;
        const suppliedStep = transportSupport && exposure === 0 && fixedSupplyAvailable(serviceView, destination, unit.kind, 'red');
        const resupply =
          suppliedStep &&
          !holdShore &&
          from > 0 &&
          Number.isFinite(from) &&
          distance.get(positionKey(destination)) === from &&
          !fixedSupplyAvailable(serviceView, unit.position, unit.kind, 'red');
        if (resupply || (straitBoarding ? retreat || advance : closer || safer))
          add({ actor, type: 'move', unitId: unit.id, destination }, 410 + (suppliedStep ? 90 : 0) + (closer ? 65 : 0) + (safer ? 100 : 0) - 2 * exposure, 'deployment-step');
      }
    }
  }
  for (const u of ready) {
    if (!u.position) continue;
    const task = tasks?.get(u.id);
    if (u.kind === 'carrier') {
      const recover =
        recovery &&
        carrierRecoveryOrder(serviceView, u, ownIds, islandSupport, timelyTransport && o.match?.roundLimit !== undefined ? o.match.roundLimit - o.round.round : Infinity);
      if (recover) {
        add({ ...recover, actor }, 9000, 'carrier-recovery');
        continue;
      }
      const support = carrierOrder(serviceView, u, [...enemies.map((enemy) => enemy.position!), ...hostileHomes], ownIds, transportSupport, coordinatedTransport);
      if (support) add({ ...support, actor }, 645, 'carrier');
    }
    if (u.kind === 'submarine' && !u.submerged && enemies.some((enemy) => unitCategory[enemy.kind] === 'sea' && manhattanDistance(enemy.position!, u.position!) <= 6))
      add({ actor, type: 'dive', unitId: u.id }, 325);
    const tile = terrainAt(view.board, u.position)!;
    const capturePower = (unitStats[u.kind].capturePower * u.hp) / 100;
    if (capturePower > 0 && isPropertyTerrainKind(tile.kind) && tile.owner !== 'red') {
      let bonus = late ? 600 : 0;
      if (tile.kind === 'capital') bonus = straitCampaign || frontierAssault || homelandAssault ? 8000 : 1000;
      // Moving away resets capture progress. Secure a depot in one action before
      // the capital rush, leaving the opening guard and deadline push intact.
      else if (shoreSupply && !openingGuard && !late && tile.kind === 'supplyDepot' && (tile.capturePoints ?? 20) <= capturePower) bonus = 7000;
      else if (minority && (tile.kind === 'factory' || tile.kind === 'city')) bonus += tile.kind === 'factory' ? 460 : 260;
      else if (secureLanding && canServiceUnitAt(tile.kind, u.kind)) {
        if (openingLanding) bonus = 7000;
        else if (!homeIsland?.has(positionKey(u.position)) && (u.hasMoved || (tile.capturePoints ?? 20) <= capturePower)) bonus = 3000;
      }
      if (u === landingInfantry && landingFactory && manhattanDistance(u.position, landingFactory) === 0) bonus += 720;
      trace?.checkpoint('capture', 1000);
      trace?.checkpoint(tile.kind, 1000 + bonus);
      add({ actor, type: 'capture', unitId: u.id }, 1000 + bonus);
    }
    for (const target of enemies) {
      const shot = forecastCombat(view, u, target);
      if (!shot.ok || shot.value.damageToDefender <= 0) continue;
      const damage = (shot.value.damageToDefender * unitStats[target.kind].cost) / 100;
      const risk = ((shot.value.damageToAttacker * unitStats[u.kind].cost) / 100) * cautious;
      const score =
        (threatensClaim(target) ? 2200 : 0) +
        (coastalFollowup && homelandAssault && hostileHomes.some((p) => manhattanDistance(p, target.position!) <= 1) ? 1500 : 0) +
        (centralPower && target.position && manhattanDistance(target.position, o.capitals[actor]) === 0 ? 2500 : 300) +
        ((straitDuel || defendPass) && unitStats[target.kind].capturePower > 0 && manhattanDistance(home, target.position) <= 1 ? 3800 : 0) +
        (landingInfantry && manhattanDistance(landingInfantry.position, target.position) <= 2 ? 480 : 0) +
        damage -
        risk +
        (shot.value.outgoing.min >= target.hp ? 500 : 0) +
        ((straitCampaign || frontierAssault) && target.position && (frontierAssault ? hostileHomes : coastalHomes).some((p) => manhattanDistance(p, target.position!) <= 1)
          ? 1000
          : 0) +
        (homePressure ? Math.max(0, 6 - manhattanDistance(target.position!, o.capitals[actor])) * 125 : 0) +
        (minority && isGroundUnit(target.kind) ? Math.max(0, 5 - manhattanDistance(target.position!, home)) * (unitStats[target.kind].capturePower ? 180 : 80) : 0) +
        (hold && canal && target.position && manhattanDistance(target.position, hold) <= 1 && unitStats[target.kind].capturePower > 0 ? 300 : 0) +
        (alliancePlan?.attackBonus(target) ?? 0) +
        (task?.attack(target.position!) ?? 0);
      trace?.checkpoint('damage', damage);
      trace?.checkpoint('counter-risk', damage - risk);
      trace?.checkpoint('target-priority', score);
      add({ actor, type: 'attack', unitId: u.id, targetId: target.id, weaponSlot: shot.value.attackWeapon }, score);
    }
    const repairing = isServiceTile(serviceView, u.position, u.kind, 'red') && u.hp < 85;
    const holdingCapital = (u === capitalGuard && u.hp >= 45) || u === straitGuard;
    const stagingRepair =
      (homelandCampaign || straitCampaign || coalitionAssault || minority) &&
      isGroundUnit(u.kind) &&
      u.hp < 75 &&
      o.player.gold >= (o.extensions?.repairReserve ?? 0) + repairCost(u.kind, REPAIR_HP_STEP);
    const waitScore = repairing ? (stagingRepair ? 900 : 250) : late && tile.owner === 'red' && isPropertyTerrainKind(tile.kind) ? 80 : 1;
    trace?.checkpoint(repairing ? 'repair' : 'wait', waitScore);
    const waitPriority = holdingCapital ? Math.max(waitScore, u === straitGuard ? 1800 : 750) : Math.max(waitScore, tile.kind === 'factory' ? 0 : (task?.hold ?? 0));
    trace?.checkpoint('capital-guard', waitPriority);
    add({ actor, type: 'wait', unitId: u.id }, waitPriority);
    if ((cpuVersion === 'four-army-cpu-v4' || cpuVersion === 'four-army-cpu-v5' || modernSix) && o.rules && !u.hasMoved) {
      if (u.kind === 'engineer') add({ actor, type: 'fortify', unitId: u.id }, options.policy === 'defensive' ? 260 : 30);
      const near = enemies.some((e) => e.position && manhattanDistance(e.position, u.position!) <= 4);
      if (near && options.policy !== 'offensive')
        for (const weaponSlot of [0, 1] as const) add({ actor, type: 'ambush', unitId: u.id, weaponSlot }, options.policy === 'defensive' ? 220 : 40);
      if (o.extensions && o.extensions.recon.remaining > 0 && enemies.length > 0) {
        const goal = hostileHomes.find((p) => !visible.has(positionKey(p)) && manhattanDistance(p, u.position!) <= 7);
        if (goal) add({ actor, type: 'recon', center: goal }, 1100);
      }
      if (u.hp < 70 && !u.logistics?.priority)
        add({ actor, type: 'logistics', unitId: u.id, order: { priority: true, resource: (u.fuel ?? unitStats[u.kind].fuel) < 10 ? 'fuel' : 'ammo', repair: true } }, 270);
    }
    if (modernSix && isExpandedBattle(o.match) && !u.hasMoved && u.kind === 'engineer')
      for (const destination of bridgeDestinations(view, u.id)) {
        const benefit = improved ? fourArmyBridgeBenefit(view, destination, own, goals) : 1;
        if (benefit > 0) add({ actor, type: 'bridge', unitId: u.id, destination }, 280);
      }
    if (u.hasMoved && (!improved || !own.some((c) => c.embarkedIn === u.id))) continue;
    const cargo = own.find((c) => c.embarkedIn === u.id);
    const airlift = frontierAssault && u.kind === 'transportHelicopter';
    const fuel = u.fuel ?? unitStats[u.kind].fuel;
    const footDistance = cargo ? crossingDistances(view, cargo.kind, landingGoals) : undefined;
    const ferryRoutes =
      (coastalOffensive || frontierAssault || view.transportTrial === 'coastal-beaches-v1') && cargo && troopTransport(u)
        ? crossingDistances(view, u.kind, [u.position])
        : undefined;
    const shore =
      cargo && !isGroundUnit(u.kind)
        ? o.board.terrain.flatMap((row, y) =>
            row.flatMap((_tile, x) => {
              const p = { x, y };
              if (!Number.isFinite(unitMovementCost(view, p, u.kind))) return [];
              if (ferryRoutes && !ferryRoutes.has(positionKey(p))) return [];
              // Use observed landing cells and weigh both sailing and the inland approach.
              const foot = Math.min(
                ...neighbours(p).map((q) =>
                  occupied?.has(positionKey(q)) || !canUseLandingShore(view, u.kind, p, q) ? Infinity : (footDistance!.get(positionKey(q)) ?? Infinity),
                ),
              );
              const travel = ferryRoutes?.get(positionKey(p)) ?? 0;
              if (airlift && travel + Math.ceil(travel / unitStats[u.kind].movement) * unitStats[u.kind].fuelPerTurn > fuel) return [];
              const d = foot + (supportedLanding ? travel * (straitCampaign ? 0.18 : 0.55) : 0);
              return Number.isFinite(d) ? [{ p, d, foot }] : [];
            }),
          )
        : [];
    const bestDrop = Math.min(...shore.map((s) => s.d));
    // Compare disembarkation with the best accessible shore, independently of sailing cost.
    const bestFoot = straitCampaign || frontierAssault ? Math.min(...shore.map((s) => s.foot)) : Infinity;
    const captureUnit = unitStats[u.kind].capturePower > 0;
    const nearOutpostCapital = captureUnit && (outpostCapitalRoutes?.get(positionKey(u.position)) ?? Infinity) <= unitStats[u.kind].movement * 2;
    const routeToCapital = !cargo && (nearOutpostCapital || reachesCapital(u));
    const captureEconomy = captureUnit && !cargo && u.hp >= 60 && !nearOutpostCapital && (economyRoute?.get(positionKey(u.position)) ?? Infinity) <= unitStats[u.kind].movement * 3;
    const economicTargets = captureEconomy && (factoryRoute?.get(positionKey(u.position)) ?? Infinity) <= unitStats[u.kind].movement * 2 ? localFactories : economicSites;
    const preparingBeachhead =
      captureUnit &&
      beachheads.length > 0 &&
      (!secureLanding || (straitRange?.get(positionKey(u.position)) ?? Infinity) > 1) &&
      (crossingDistances(view, u.kind, beachheads).get(positionKey(u.position)) ?? Infinity) <= 4;
    const capitalTargets = frontierAssault || nearOutpostCapital ? hostileHomes : coastalHomes;
    const canAdvanceOnCapital = (routeToCapital || (frontierAssault && !cargo && capitalTargets.length > 0)) && capitalPush && !preparingBeachhead && !captureEconomy;
    const pickup =
      (coastalOffensive || frontierAssault) && !cargo && troopTransport(u)
        ? stranded.flatMap((soldier) =>
            neighbours(soldier.position!).filter((p) => Number.isFinite(unitMovementCost(view, p, u.kind)) && canUseLandingShore(view, u.kind, p, soldier.position!)),
          )
        : [];
    const embarkTargets =
      (coastalOffensive || frontierAssault) && captureUnit && needsFerry(u) && (!secureLanding || !preparingBeachhead)
        ? own.flatMap((carrier) =>
            troopTransport(carrier) && carrier.position && freeCargoSlots(view, carrier) > 0
              ? neighbours(carrier.position).filter((p) => Number.isFinite(unitMovementCost(view, p, u.kind)) && canUseLandingShore(view, carrier.kind, carrier.position!, p))
              : [],
          )
        : [];
    const defendingCapital = attackersNearHome.length > 0 && isGroundUnit(u.kind) && !captureUnit && u.kind !== 'apc';
    let rawTargets: Position[];
    if (shore.length) rawTargets = shore.filter((s) => s.d <= bestDrop + 1).map((s) => s.p);
    else if (pickup.length) rawTargets = pickup;
    else if (u === landingInfantry && landingFactory) rawTargets = [landingFactory];
    else if (defendingCapital) rawTargets = [...attackersNearHome.map((unit) => unit.position!), ...(protectCapital && !capitalGuard ? [home] : [])];
    else if (captureEconomy) rawTargets = economicTargets;
    else if (embarkTargets.length) rawTargets = embarkTargets;
    else if (captureUnit && preparingBeachhead) rawTargets = beachheads;
    else if (captureUnit && canAdvanceOnCapital) rawTargets = capitalTargets;
    else if (captureUnit && !routeToCapital && landingPorts.length) rawTargets = landingPorts;
    else if (captureUnit) rawTargets = improved ? combatGoals : goals;
    else rawTargets = [...enemies.map((enemy) => enemy.position!), ...(canAdvanceOnCapital ? capitalTargets : combatGoals)];
    const supplyTargets =
      u.kind === 'apc' && supplyStock(u) > 0
        ? frontNeedsSupplies
            .filter((unit) => manhattanDistance(unit.position!, u.position!) <= 8)
            .flatMap((unit) => neighbours(unit.position!).filter((p) => manhattanDistance(p, u.position!) === 0 || !occupied?.has(positionKey(p))))
        : [];
    if (supplyTargets.some((p) => manhattanDistance(p, u.position!) === 0)) add({ actor, type: 'wait', unitId: u.id }, 700, 'supply-rendezvous');
    const redirected = newAlliance && captureUnit && !cargo && !embarkTargets.length && !preparingBeachhead ? alliancePlan?.captureTargets(u, rawTargets) : undefined;
    const targets = supplyTargets.length
      ? supplyTargets
      : redirected
        ? redirected
        : improved && !cargo && unitStats[u.kind].capturePower === 0
          ? fourArmySupportTargets(view, u, rawTargets, supportRoster)
          : rawTargets;
    const service =
      cpuVersion === 'four-army-cpu-v3' || cpuVersion === 'four-army-cpu-v4' || cpuVersion === 'four-army-cpu-v5' || modernSix
        ? o.board.terrain.flatMap((row, y) => row.flatMap((_tile, x) => (isServiceTile(serviceView, { x, y }, u.kind, 'red') ? [{ x, y }] : [])))
        : [];
    if (isGroundUnit(u.kind) && u.kind !== 'apc' && u.hp >= 45) service.push(...frontSupplies);
    const homeDistances = service.length ? crossingDistances(view, u.kind, service) : undefined;
    const homeDistance = homeDistances?.get(positionKey(u.position)) ?? Infinity;
    // Finish a reachable drop before retreating to the distant home airport.
    const canFinishAirlift = airlift && bestFoot <= 4;
    // Begin the return while the observed route is still reachable. No hidden occupancy is consulted.
    const captureRoute =
      modernSix && unitStats[u.kind].capturePower > 0 && u.hp >= 50
        ? crossingDistances(
            view,
            u.kind,
            (improved && !canAdvanceOnCapital ? targets : properties).filter((p) => canServiceUnitAt(terrainAt(view.board, p)!.kind, u.kind)),
          )
        : undefined;
    const canRefuelAhead = (captureRoute?.get(positionKey(u.position)) ?? Infinity) <= fuel;
    const returning =
      Number.isFinite(homeDistance) &&
      homeDistance > 0 &&
      ((!canRefuelAhead && !canFinishAirlift && fuel <= homeDistance + unitStats[u.kind].movement * 2) ||
        (improved && needsFourArmyRecovery(view, u)) ||
        (stagingRepair && homeDistance <= 4) ||
        (homePressure && homeDistance <= 6 && u.hp < 60));
    const distance = returning ? homeDistances! : crossingDistances(view, u.kind, targets, Infinity, isGroundUnit(u.kind) ? traffic : undefined);
    const currentDistance = distance.get(positionKey(u.position)) ?? Infinity;
    // Once at the pickup, keep the capital bonus off neighbouring berths.
    const staging = embarkTargets.length > 0 && (frontierAssault || airPickup || (straitBoarding && currentDistance === 0));
    const clearingLane = alliancePlan?.occupiedLane(u, u.position) && !repairing && !returning && !cargo;
    const destinations = movesFor(u.id)
      .map((p) => ({ p, d: distance.get(positionKey(p)) ?? Infinity }))
      .sort((a, b) => a.d - b.d || (modern ? order.compare(a.p, b.p) : a.p.y - b.p.y || a.p.x - b.p.x))
      .slice(0, task ? undefined : 16);
    for (const { p, d } of u.hasMoved ? [] : destinations) {
      const threats = danger(u, p),
        retreating = u.hp < 45 || (u.fuel ?? unitStats[u.kind].fuel) < unitStats[u.kind].movement;
      let score = Number.isFinite(currentDistance) && Number.isFinite(d) ? 60 + (currentDistance - d) * 15 - d : -20;
      trace?.checkpoint('distance', score);
      if (
        unitStats[u.kind].capturePower > 0 &&
        isPropertyTerrainKind(terrainAt(view.board, p)!.kind) &&
        terrainAt(view.board, p)!.owner !== 'red' &&
        (!improved || captureEconomy || (!canAdvanceOnCapital && (threeWay || !assault) && o.round.round < 40) || !hostileHomes.length || d < currentDistance)
      )
        score += late ? 500 : 240;
      trace?.checkpoint('property', score);
      if (canAdvanceOnCapital && !redirected && !returning && captureUnit && Number.isFinite(d) && !staging) {
        score += 42 * (currentDistance - d);
        if (d === 0) score += straitCampaign || frontierAssault ? 6000 : 1450;
        else if ((straitCampaign || frontierAssault) && d <= 6 && currentDistance > d) score += 380;
      }
      trace?.checkpoint('capital-route', score);
      if (preparingBeachhead && !returning && d < currentDistance) score += secureLanding && d === 0 ? 2500 : 230;
      if (captureEconomy && !returning && d < currentDistance && threats < u.hp) score += d === 0 ? 380 : 42 * (currentDistance - d);
      if (revisedCoast && defendPass && !capitalGuard && isGroundUnit(u.kind) && manhattanDistance(p, home) === 0) score += 2500;
      if (defendingCapital && !returning && d < currentDistance) score += 45 * (currentDistance - d);
      if ((protectCapital || capitalThreat) && isGroundUnit(u.kind) && positionKey(p) === positionKey(home)) score += 1200;
      if (u === landingInfantry && !returning && d < currentDistance && threats < u.hp) score += d === 0 ? 700 : 65 * (currentDistance - d);
      // Keep the approach open for production unless immediate HQ defense takes priority.
      if ((minority || (coastalFollowup && northeastPass && !defendPass)) && own.length < rosterLimit && !returning && !repairing) {
        const destination = terrainAt(view.board, p);
        if (tile.kind === 'factory' && tile.owner === 'red') score += 100;
        if (destination?.kind === 'factory' && destination.owner === 'red') score -= 140;
      }
      trace?.checkpoint('approach-and-defense', score);
      if (pickup.length && !returning && Number.isFinite(d)) score += currentDistance > d ? 260 : -100;
      if (ferryRoutes && !returning && Number.isFinite(d) && d < currentDistance) score += 240;
      trace?.checkpoint('transport', score);
      // Keep a clear approach for the capturer even if another objective is closer.
      if ((frontierAssault || homelandAssault) && hostileHomes.some((home) => manhattanDistance(home, p) === 0)) {
        if (homelandAssault && captureUnit) score += 6500;
        if (!captureUnit && !cargo) score -= 700;
      }
      if ((centralPower || encirclement) && passAssault && unitStats[u.kind].capturePower > 0 && !returning && Number.isFinite(currentDistance) && d < currentDistance)
        score += (encirclement ? 110 : 220) * (currentDistance - d);
      if (wetlandPursuit && captureUnit && !returning && threats < u.hp && Number.isFinite(currentDistance) && d < currentDistance) score += 25 * (currentDistance - d);
      if (assaultTarget && !returning && Number.isFinite(currentDistance) && d < currentDistance) score += 60 * (currentDistance - d);
      if (assault && unitStats[u.kind].capturePower > 0 && hostileHomes.some((h) => h.x === p.x && h.y === p.y)) score += 1400;
      if (canal && hold && !returning && unitStats[u.kind].capturePower > 0 && d < currentDistance && Number.isFinite(currentDistance)) score += 35 * (currentDistance - d);
      if (hold && p.x === hold.x && p.y === hold.y && unitStats[u.kind].capturePower > 0 && terrainAt(view.board, p)?.owner !== 'red') score += 600;
      if (options.policy === 'defensive' && enemies.some((e) => e.position && manhattanDistance(e.position, o.capitals[actor]) <= 5))
        score += (manhattanDistance(u.position, o.capitals[actor]) - manhattanDistance(p, o.capitals[actor])) * 25;
      trace?.checkpoint('objective', score);
      if (retreating && isServiceTile(serviceView, p, u.kind, 'red')) score += 500;
      if (returning && Number.isFinite(d)) score += 550;
      score -= threats * cautious * (retreating ? 2 : 1);
      if (homePressure) score -= threats;
      if (repairing && !retreating) score -= 300;
      trace?.checkpoint('risk-and-recovery', score);
      if (options.difficulty !== 'easy') {
        const moved = { ...u, position: p, hasMoved: true };
        for (const target of enemies) {
          const shot = forecastCombat(view, moved, target);
          if (shot.ok && (options.difficulty === 'hard' || threatensClaim(target) || shot.value.outgoing.min >= target.hp))
            score = Math.max(
              score,
              200 +
                (shot.value.damageToDefender * unitStats[target.kind].cost) / 100 -
                ((shot.value.damageToAttacker * unitStats[u.kind].cost) / 100) * cautious -
                threats * cautious,
            );
        }
      }
      trace?.checkpoint('strike-opportunity', score);
      if (alliancePlan && !returning) {
        if (alliancePlan.blocksCapture(p)) score -= captureUnit ? 460 : 900;
        const blocksLane = alliancePlan.occupiedLane(u, p);
        if (blocksLane) score -= captureUnit && d === 0 ? 15 : 115;
        else if (clearingLane && !retreating && threats < 25 && d <= currentDistance + 2) score += 95;
        if (!repairing && !retreating && !cargo && threats < 50) score += alliancePlan.supportMove(u, u.position, p);
      }
      if (task && !returning && !repairing && !retreating && !holdingCapital && !cargo && threats < Math.min(u.hp, 50) && !alliancePlan?.blocksCapture(p)) score += task.move(p);
      trace?.checkpoint('alliance', score);
      // Entering under lethal projected fire risks resetting the entire claim.
      if (supporting && captureUnit && threats >= u.hp && coastalHomes.some((h) => manhattanDistance(p, h) === 0)) score -= 9000;
      trace?.checkpoint('capture-risk', score);
      if (holdingCapital) score -= 750;
      trace?.checkpoint('guard', score);
      add({ actor, type: 'move', unitId: u.id, destination: p }, score);
    }
    // Cargo stays tied to its actual army; unload near a capturable objective or from a naval transport onto land.
    if (cargo && footDistance) {
      for (const p of neighbours(u.position)) {
        if (occupied?.has(positionKey(p)) || !canUseLandingShore(view, u.kind, u.position, p)) continue;
        const d = footDistance.get(positionKey(p));
        if (d !== undefined && d <= bestFoot + 2 && Number.isFinite(unitMovementCost(view, p, cargo.kind)) && d <= Math.max(3, Number.isFinite(bestDrop) ? bestDrop + 1 : 3))
          add(
            { actor, type: 'disembark', transportId: u.id, destination: p },
            (straitCampaign || frontierAssault ? 880 : 400) +
              (transportSupport && u.kind === 'landingShip' && fixedSupplyAvailable(serviceView, p, cargo.kind, 'red') && danger(cargo, p) === 0 ? 14 : 0) +
              (timelyTransport &&
              u.kind === 'landingShip' &&
              d > 0 &&
              danger(cargo, p) === 0 &&
              hasOnwardSupply(serviceView, cargo.kind, p, d, footDistance, occupied, coordinatedTransport)
                ? 8
                : 0) -
              d * 10 -
              danger(cargo, p) * (supportedLanding ? 4 : coastalOrders ? 3 : 1) -
              (alliancePlan?.blocksCapture(p) ? 180 : 0),
          );
      }
    }
    if (!u.hasMoved && isEmbarkableUnit(u.kind) && (currentDistance > 6 || embarkTargets.length > 0)) {
      for (const carrier of ready)
        if (
          carrier.position &&
          !carrier.hasMoved &&
          carrier.kind !== 'carrier' &&
          freeCargoSlots(view, carrier) > 0 &&
          manhattanDistance(carrier.position, u.position) === 1 &&
          canUseLandingShore(view, carrier.kind, carrier.position, u.position)
        )
          add(
            { actor, type: 'embark', unitId: u.id, transportId: carrier.id },
            frontierAssault && carrier.kind === 'transportHelicopter' && embarkTargets.length ? 800 : embarkTargets.length ? 460 : 220,
          );
    }
  }
  const limit = fourArmyProductionTarget(rosterLimit, o.match?.participants.length ?? FOUR_ARMY_IDS.length, options.difficulty, cpuVersion, minority);
  const healthyCapturers = improved ? healthyFourArmyCapturers(own) : own.filter((u) => unitStats[u.kind].capturePower > 0).length;
  const captureReinforcement = improved && healthyCapturers < 2 && own.length < rosterLimit;
  const landApproach =
    straitRange ?? coalitionRange ?? (homelandCampaign || frontierAssault ? crossingDistances(view, 'infantry', frontierAssault ? hostileHomes : coastalHomes) : undefined);
  // Count troops close enough to the front to replace a lost landing unit in time.
  const forwardDistanceLimit = 12;
  const forwardReinforcement =
    own.length < rosterLimit &&
    landApproach &&
    healthyFourArmyCapturers(own.filter((unit) => unit.position && (landApproach.get(positionKey(unit.position)) ?? Infinity) <= forwardDistanceLimit)) < 2;
  const liftsInService = own.filter(troopTransport).length;
  const ferryNeeded = (coastalOffensive || (frontierAssault && o.round.round < 23)) && own.length < rosterLimit && liftsInService === 0 && stranded.length > 0;
  // Save for the first lift while there is still time to use it.
  const airliftBudget =
    frontierAssault &&
    ferryNeeded &&
    o.rules?.version === 2 &&
    o.round.round <= 12 &&
    healthyCapturers >= 2 &&
    o.board.terrain.some((row) => row.some((tile) => tile.kind === 'airport' && tile.owner === actor))
      ? unitCost('transportHelicopter', view.ruleVersion)
      : 0;
  // In the last Outpost round a new unit has no next turn. Avoid speculative
  // production there without consulting the hidden occupant of a factory.
  const lastOutpostTurn = improvedPickup && source === 'outpost' && o.round.round === o.match?.roundLimit;
  if ((own.length < limit || captureReinforcement || forwardReinforcement || ferryNeeded) && o.units.length < FOUR_ARMY_UNIT_CEILING)
    for (let y = 0; y < o.board.height; y++)
      for (let x = 0; x < o.board.width; x++) {
        const tile = o.board.terrain[y]![x]!;
        if ((lastOutpostTurn || coastal || canal || lateArrival || (o.rules?.version === 2 && straitCampaign)) && !visible.has(positionKey({ x, y }))) continue;
        if (tile.owner !== actor || view.units.some((u) => u.position?.x === x && u.position.y === y)) continue;
        const kinds = productionKindsForRule('facility-v2', o.rules?.version === 2 ? view.ruleVersion : 12)[tile.kind] ?? [];
        for (const kind of kinds) {
          const cost = unitCost(kind, view.ruleVersion);
          if (cost > o.player.gold) continue;
          if (airliftBudget && kind !== 'transportHelicopter' && o.player.gold - cost < airliftBudget) continue;
          if (kind === 'submarine' && (!o.rules?.tactics || !enemyShips || own.some((unit) => unit.kind === kind))) continue;
          if (kind === 'carrier' && (own.some((unit) => unit.kind === 'carrier') || aircraft === 0)) continue;
          if (coastalOffensive && kind === 'landingShip' && !hasSeaAccess({ x, y })) continue;
          const ferry = ferryNeeded && (kind === 'landingShip' || kind === 'transportHelicopter');
          const capitalDistance = landApproach?.get(positionKey({ x, y })) ?? Infinity;
          const forwardCapturer = unitStats[kind].capturePower > 0 && capitalDistance <= forwardDistanceLimit;
          if (own.length >= limit && !(captureReinforcement && unitStats[kind].capturePower > 0) && !(forwardReinforcement && forwardCapturer) && !ferry) continue;
          const capturers = healthyCapturers;
          let score = 80 + (kind === 'infantry' ? (capturers < 2 ? 180 : 10) : kind === 'tank' || kind === 'fighter' || kind === 'destroyer' ? 100 : 0) - cost / 1000;
          trace?.checkpoint('unit-cost-and-role', score);
          if (improved) score += fourArmyCounterProduction(kind, own, enemies);
          trace?.checkpoint('counter-production', score);
          if (ferry) score += frontierAssault ? 540 : 240;
          trace?.checkpoint('ferry', score);
          // Layout 28 connects this factory to the island bridge. Other factories
          // should remain available to produce escorts.
          if (southeastIsland && x === 11 && y === 11 && kind === 'infantry' && capturers < 4) score += 250;
          trace?.checkpoint('island-factory', score);
          if (forwardCapturer) score += 180 - capitalDistance * 9;
          if (minority && kind === 'infantry' && capturers < 3) score += 150;
          if (minority && kind === 'apc' && frontNeedsSupplies.length && !own.some((unit) => unit.kind === 'apc')) score += 220;
          if (kind === 'apc' && !own.some((u) => u.kind === 'apc') && own.some((u) => isGroundUnit(u.kind) && (u.fuel ?? unitStats[u.kind].fuel) < 10)) score += 200;
          if (kind === 'antiAir' && enemies.some((e) => e.kind === 'fighter' || e.kind === 'bomber' || e.kind === 'helicopter')) score += late ? 500 : 240;
          if (kind === 'longRangeAntiAir' && enemies.filter((unit) => unitCategory[unit.kind] === 'air').length >= 2 && !own.some((unit) => unit.kind === kind)) score += 540;
          if (kind === 'carrier') score += aircraft >= 2 ? 155 : 105;
          if (kind === 'submarine') score += 140;
          trace?.checkpoint('reinforcements', score);
          // Unobserved production can be rejected by a hidden occupant. Finish known unit actions first;
          // retain fog production without probing private occupancy or discarding those actions on rejection.
          if (modern && !visible.has(`${x},${y}`)) score -= 1000;
          trace?.checkpoint('unseen-factory', score);
          add({ actor, type: 'produce', factory: { x, y }, kind }, score);
        }
      }
  candidates.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key, 'en'));
  trace?.ranked(candidates);
  for (const c of candidates) if (isObservedFourArmyCommand(o, c.command)) return c.command;
  return { actor, type: 'endTurn' };
}
