import { clearDeploymentStep, deploymentStepAvailable, finishDeployment } from './deploymentStep';
import { groundUnit, tacticalEnabled, tacticalTurnStart, revealContact, zocTiles } from './tactics';
import { isGameOver, TACTICAL_RULE_VERSION } from './types';
import { removeEnteredFortifications } from './engineering';
import { manhattanDistance, unitMovementCost, positionKey, samePosition, terrainAt } from './terrain';
import { incomePropertyCount, unitAt } from './state';
import { isEmbarkableUnit, isMergeableUnit, remainingAmmo, transportCapacity, unitCost, unitStats } from './units';
import { isSeaAirTransport } from './seaAirTransport';
import { applyDamageVariance, forecastCombat } from './combat';
import { consumeWeaponAmmo, rearmUnit, weaponAmmo, weaponsForUnit } from './weapons';
import type { WeaponSlot } from './units';
import { nextRandom } from './rng';
import { canProduceUnit, hasProductionCapacity, isPropertyTerrainKind } from './facilities';
import { visibleEnemies, visiblePositions } from './fog';
import { scenarioForState } from './maps';
import { decisionRound, decisionWinner, updateScenarioProgress, updateScenarioScores, withEvaluatedWinner } from './victory';
import { experienceAfterCombat } from './experience';
import { applyModernUpkeep } from './logistics';
import { canEvacuateUnit, isEvacuationTarget } from './evacuation';
import { updateControlScores } from './control';
import { BALANCED_RULE_VERSION, isDeployedUnit, otherPlayer, usesModernRules, usesDualWeapons, type GameResult, type GameState, type PlayerId, type Position, type Terrain, type Unit, type UnitKind } from './types';

const fail = <T = GameState>(error: string): GameResult<T> => ({ ok: false, error });
const succeed = <T>(value: T): GameResult<T> => ({ ok: true, value });

/** Removes a designated unit only after it reaches an exit and keeps its actual surviving state. */
export function evacuateUnit(state: GameState, unitId: string): GameResult {
  if (!canEvacuateUnit(state, unitId)) return fail('Only an unacted mission unit at an exit with no cargo can evacuate');
  const unit = state.units.find(candidate => candidate.id === unitId)!;
  return succeed(withEvaluatedWinner({
    ...state,
    board: releaseCaptureProgress(state.board, unit),
    units: state.units.filter(candidate => candidate.id !== unitId),
    evacuatedUnits: [...(state.evacuatedUnits ?? []), { ...unit, hasMoved: true, hasActed: true }],
  }));
}

/** Ends a deployed active unit's remaining turn without moving, attacking, or capturing. */
export function waitUnit(state: GameState, unitId: string): GameResult {
  if (isGameOver(state)) return fail('Game has finished');
  const next = waitUnitInRoster(state.units, unitId, state.activePlayer);
  return next.ok ? succeed({ ...state, units: next.value }) : next;
}

type WaitingUnit = Pick<Unit, 'id' | 'position' | 'embarkedIn' | 'hasMoved' | 'hasActed'> & { owner: string };

/** Waiting changes only the identified unit's turn flags, in both game modes. */
export function waitUnitInRoster<T extends WaitingUnit>(units: readonly T[], unitId: string, actor: T['owner']): GameResult<T[]> {
  const unit = units.find(candidate => candidate.id === unitId);
  if (!unit) return fail('Unit not found');
  if (unit.position === undefined || unit.embarkedIn !== undefined) return fail('Embarked units cannot wait');
  if (unit.owner !== actor) return fail('Unit belongs to the other player');
  if (unit.hasActed) return fail('Unit has already acted');
  return succeed(units.map(candidate => candidate.id === unitId ? { ...candidate, hasMoved: true, hasActed: true } : candidate));
}

export function moveUnit(state: GameState, unitId: string, destination: Position, comparePath?: (a: Position, b: Position) => number): GameResult {
  if (isGameOver(state)) return fail('Game has finished');
  const unit = state.units.find(candidate => candidate.id === unitId);
  if (!unit) return fail('Unit not found');
  if (!isDeployedUnit(unit)) return fail('Embarked units cannot move');
  if (unit.owner !== state.activePlayer) return fail('Unit belongs to the other player');
  const deployment = deploymentStepAvailable(state, unit);
  if (deployment && manhattanDistance(unit.position, destination) !== 1) return fail('Use an adjacent deployment step');
  if (unit.hasMoved && !deployment) return fail('Unit has already moved');
  if (unit.hasActed && !deployment) return fail('Unit has already acted');
  if ((unit.fuel ?? unitStats[unit.kind].fuel) <= 0) return fail('Unit is out of fuel');
  if (state.tactics) {
    const moved = moveTacticalUnit(state, unit, destination, comparePath);
    return moved.ok && deployment ? succeed({ ...moved.value, units: moved.value.units.map(candidate => candidate.id === unitId ? { ...candidate, deploymentStep: false } : candidate) }) : moved;
  }
  const costs = movementCosts(state, unitId);
  let finalDestination = destination;
  let spent = costs.get(positionKey(destination));
  if (spent === undefined) {
    const encounter = hiddenEnemyEncounter(state, unit, destination, costs, comparePath);
    if (!encounter) return fail(unitAt(state, destination) ? 'Destination is occupied' : 'Destination is out of range');
    finalDestination = encounter.destination;
    spent = encounter.spent;
  }
  const occupant = unitAt(state, finalDestination);
  if (occupant && occupant.id !== unit.id) return fail('Destination is occupied');
  const fuel = (unit.fuel ?? unitStats[unit.kind].fuel) - spent;
  const board = samePosition(unit.position, finalDestination)
    ? state.board
    : restoreCaptureProgressAt(releaseCaptureProgress(state.board, unit), finalDestination);
  return succeed(removeEnteredFortifications({ ...state, board, units: state.units.map(candidate => candidate.id === unitId ? { ...candidate, position: { ...finalDestination }, hasMoved: true, fuel, ...(deployment ? { deploymentStep: false } : {}) } : candidate) }, unit, pathFromMovementCosts(state, unit, finalDestination, costs, comparePath) ?? [finalDestination]));
}

/**
 * Least movement cost to every tile reachable through unoccupied orthogonal tiles,
 * keyed by "x,y". Uses Dijkstra because terrain costs vary (forest/mountain = 2), and
 * caps the budget at the unit's remaining fuel so a near-empty tank cannot outrun it.
 * The unit's own tile is included at cost 0.
 */
export function movementCosts(state: GameState, unitId: string): Map<string, number> {
  return movementSearch(state, unitId);
}
function movementSearch(state: GameState, unitId: string, contacts?: readonly Unit[]): Map<string, number> {
  const unit = state.units.find(candidate => candidate.id === unitId);
  if (!unit || !isDeployedUnit(unit)) return new Map();
  const budget = Math.min(unitStats[unit.kind].movement, unit.fuel ?? unitStats[unit.kind].fuel);
  const deployment = deploymentStepAvailable(state, unit);
  const occupied = new Set(state.units.filter((candidate): candidate is Unit & { position: Position } => candidate.id !== unitId && isDeployedUnit(candidate)).map(candidate => positionKey(candidate.position)));
  const zones = tacticalEnabled(state, 'zoc') && groundUnit(unit) ? zocTiles(state, unit, contacts ?? visibleEnemies(state, unit.owner)) : new Set<string>();
  const costs = new Map<string, number>([[positionKey(unit.position), 0]]);
  // Small frontier, so a linear-scan priority queue keeps the code simple without hurting performance.
  const frontier = new Map<string, { position: Position; cost: number }>([[positionKey(unit.position), { position: { ...unit.position }, cost: 0 }]]);
  while (frontier.size) {
    let bestKey = '';
    let best: { position: Position; cost: number } | undefined;
    for (const [candidateKey, entry] of frontier) if (!best || entry.cost < best.cost) { best = entry; bestKey = candidateKey; }
    frontier.delete(bestKey);
    const current = best!;
    if (current.cost > 0 && (deployment || zones.has(positionKey(current.position)))) continue;
    for (const next of [{ x: current.position.x + 1, y: current.position.y }, { x: current.position.x - 1, y: current.position.y }, { x: current.position.x, y: current.position.y + 1 }, { x: current.position.x, y: current.position.y - 1 }]) {
      const key = positionKey(next);
      if (occupied.has(key)) continue;
      const step = unitMovementCost(state, next, unit.kind);
      const total = current.cost + step;
      if (!Number.isFinite(step) || total > budget || total >= (costs.get(key) ?? Infinity)) continue;
      costs.set(key, total);
      frontier.set(key, { position: next, cost: total });
    }
  }
  return costs;
}

/**
 * Reconstructs one lowest-cost route from the Dijkstra result.  The route is
 * stable so replaying an encounter always stops at the same tile.
 */
export function pathFromMovementCosts(
  state: GameState,
  unit: Unit & { position: Position },
  destination: Position,
  costs: ReadonlyMap<string, number>,
  comparePath?: (a: Position, b: Position) => number,
): Position[] | undefined {
  const route = [{ ...destination }];
  const zones = tacticalEnabled(state, 'zoc') && groundUnit(unit) ? zocTiles(state, unit, visibleEnemies(state, unit.owner)) : new Set<string>();
  while (!samePosition(route[route.length - 1]!, unit.position)) {
    const current = route[route.length - 1]!;
    const currentCost = costs.get(positionKey(current));
    if (currentCost === undefined) return undefined;
    const step = unitMovementCost(state, current, unit.kind);
    const previous = [
      { x: current.x - 1, y: current.y }, { x: current.x + 1, y: current.y },
      { x: current.x, y: current.y - 1 }, { x: current.x, y: current.y + 1 },
    ].filter(candidate => costs.get(positionKey(candidate)) === currentCost - step && (samePosition(candidate, unit.position) || !zones.has(positionKey(candidate))))
      .sort(comparePath ?? ((a, b) => a.y - b.y || a.x - b.x))[0];
    if (!previous) return undefined;
    route.push(previous);
  }
  return route.reverse();
}

/**
 * A player may plan through enemies outside their current vision.  On first
 * contact, complete the move at the tile immediately before that enemy instead
 * of reporting a failed destination (which would leak hidden information).
 */
function hiddenEnemyEncounter(
  state: GameState,
  unit: Unit & { position: Position },
  destination: Position,
  actualCosts: ReadonlyMap<string, number>,
  comparePath?: (a: Position, b: Position) => number,
): { destination: Position; spent: number } | undefined {
  const visible = new Set(visiblePositions(state, unit.owner).map(positionKey));
  const preview = {
    ...state,
    units: state.units.filter(candidate => candidate.owner === unit.owner || !isDeployedUnit(candidate) || visible.has(positionKey(candidate.position))),
  };
  const previewCosts = movementCosts(preview, unit.id);
  if (!previewCosts.has(positionKey(destination))) return undefined;
  const route = pathFromMovementCosts(preview, unit, destination, previewCosts, comparePath);
  if (!route) return undefined;
  const encounterIndex = route.findIndex((position, index) => {
    if (index === 0) return false;
    const blocker = unitAt(state, position);
    return !!blocker && blocker.owner !== unit.owner && !visible.has(positionKey(position));
  });
  if (encounterIndex < 1) return undefined;
  const stop = route[encounterIndex - 1]!;
  const spent = actualCosts.get(positionKey(stop));
  return spent === undefined ? undefined : { destination: stop, spent };
}

/** Tiles the unit can move to (excludes its current tile), for UI highlighting and AI planning. */
export function reachablePositions(state: GameState, unitId: string): Position[] {
  const unit = state.units.find(candidate => candidate.id === unitId);
  if (!unit || !isDeployedUnit(unit)) return [];
  const origin = positionKey(unit.position);
  return destinations(movementCosts(state, unitId), origin);
}
function destinations(costs: Map<string, number>, origin: string): Position[] {
  return [...costs.keys()].filter(key => key !== origin).map(key => {
    const [x, y] = key.split(',').map(Number);
    return { x: x!, y: y! };
  });
}

// A single CPU decision evaluates many units on the same immutable observation.
// Keep the filtered roster and destinations local to this decision.
export function movementPreview(state: GameState, viewer: PlayerId) {
  const visible = new Set(visibleEnemies(state, viewer).map(unit => unit.id));
  const preview = { ...state, units: state.units.filter(unit => unit.owner === viewer || !isDeployedUnit(unit) || visible.has(unit.id)) };
  const known = visibleEnemies(preview, viewer);
  const cache = new Map<string, Position[]>();
  return (unitId: string) => {
    const cached = cache.get(unitId);
    if (cached) return cached.slice();
    const unit = preview.units.find(u => u.id === unitId);
    if (!unit || !isDeployedUnit(unit)) return [];
    const result = destinations(movementSearch(preview, unitId, unit.owner === viewer ? known : undefined), positionKey(unit.position));
    cache.set(unitId, result);
    return result.slice();
  };
}

/** Player-facing preview that omits enemies outside the viewer's reconnaissance range. */
export function reachablePositionsForPlayer(state: GameState, unitId: string, viewer: PlayerId): Position[] {
  const visible = new Set(visibleEnemies(state, viewer).map(unit => unit.id));
  const preview = {
    ...state,
    units: state.units.filter(unit => unit.owner === viewer || !isDeployedUnit(unit) || visible.has(unit.id)),
  };
  return reachablePositions(preview, unitId);
}

/** Restores a property whenever the unit that was working on it leaves, is removed, or is displaced. */
function restoreCaptureProgressAt(board: GameState['board'], position: Position) {
  const tile = terrainAt(board, position);
  if (!tile || !isPropertyTerrainKind(tile.kind) || tile.capturePoints === undefined || tile.capturePoints >= 20) return board;
  return { ...board, terrain: board.terrain.map((row, y) => row.map((cell, x) => samePosition({ x, y }, position) ? { ...cell, capturePoints: 20 } : cell)) };
}

/** When a unit leaves a property it was partway through capturing, the property recovers to full. */
function releaseCaptureProgress(board: GameState['board'], unit: GameState['units'][number]) {
  return isDeployedUnit(unit) ? restoreCaptureProgressAt(board, unit.position) : board;
}

export function collectIncome(state: GameState): GameState {
  const player = state.activePlayer;
  const income = incomePropertyCount(state, player) * 1000;
  return {
    ...state,
    players: {
      ...state.players,
      [player]: { gold: state.players[player].gold + income, income },
    },
  };
}

export function produceUnit(state: GameState, facility: Position, kind: UnitKind): GameResult {
  if (isGameOver(state)) return fail('Game has finished');
  if (kind === 'submarine' && !tacticalEnabled(state, 'submarines')) return fail('Submarines require tactical rules');
  const terrain = terrainAt(state.board, facility);
  // Generic test/replay states without a scenario ID predate the airport
  // field, so retain their historical factory-air behavior. Built-in and
  // newly saved scenarios always carry an explicit facility rule.
  const productionRule = scenarioForState(state)?.productionRules ?? 'legacy-factory-air';
  if (!terrain || terrain.owner !== state.activePlayer || !canProduceUnit(terrain.kind, kind, productionRule, state.ruleVersion))
    return fail('An owned compatible production facility is required');
  if (unitAt(state, facility)) return fail('Production facility is occupied');
  if (!hasProductionCapacity(state, state.activePlayer)) return fail('Unit limit reached');
  const stats = unitStats[kind];
  const cost = unitCost(kind, state.ruleVersion);
  if (state.players[state.activePlayer].gold < cost) return fail('Insufficient funds');
  const id = `u${state.nextUnitId}`;
  return succeed({ ...state, nextUnitId: state.nextUnitId + 1,
    players: { ...state.players, [state.activePlayer]: { ...state.players[state.activePlayer], gold: state.players[state.activePlayer].gold - cost } },
    units: [...state.units, { id, kind, owner: state.activePlayer, position: { ...facility }, hp: 100, fuel: stats.fuel, ammo: stats.ammo, hasMoved: true, hasActed: true }],
  });
}

export function propertyCaptureProgress(terrain: Pick<Terrain, 'capturePoints'>, unit: Pick<Unit, 'kind' | 'hp'>) {
  const before = terrain.capturePoints ?? 20;
  const power = unitStats[unit.kind].capturePower * unit.hp / 100;
  return { before, power, remaining: before - power };
}

export function captureProperty(state: GameState, unitId: string): GameResult {
  if (isGameOver(state)) return fail('Game has finished');
  const unit = state.units.find(candidate => candidate.id === unitId);
  if (!unit || !isDeployedUnit(unit) || unit.owner !== state.activePlayer) return fail('An active player unit is required');
  if (unit.hasActed) return fail('Unit has already acted');
  const terrain = terrainAt(state.board, unit.position);
  if (!terrain || !isPropertyTerrainKind(terrain.kind) || terrain.owner === unit.owner) return fail('No enemy property to capture');
  const { power, remaining } = propertyCaptureProgress(terrain, unit);
  if (!power) return fail('Unit cannot capture');
  const board = { ...state.board, terrain: state.board.terrain.map((row, y) => row.map((tile, x) => samePosition({ x, y }, unit.position) ? (remaining <= 0 ? { ...tile, owner: unit.owner, capturePoints: 20 } : { ...tile, capturePoints: remaining }) : tile)) };
  const next = updateScenarioScores(state, { ...state, board, units: state.units.map(candidate => candidate.id === unitId ? { ...candidate, hasActed: true } : candidate) });
  return succeed(withEvaluatedWinner(next, [{ type: 'captureCapital' }]));
}

export function attackUnit(state: GameState, attackerId: string, defenderId: string, weaponSlot?: WeaponSlot): GameResult {
  if (isGameOver(state)) return fail('Game has finished');
  const attacker = state.units.find(unit => unit.id === attackerId);
  const defender = state.units.find(unit => unit.id === defenderId);
  if (!attacker || !defender || !isDeployedUnit(attacker) || !isDeployedUnit(defender) || attacker.owner !== state.activePlayer || attacker.hasActed) return fail('Unit cannot attack');
  if (unitStats[attacker.kind].attack <= 0) return fail('Unit has no attack capability');
  if (!usesDualWeapons(state) && unitStats[attacker.kind].indirect && attacker.hasMoved) return fail('Indirect units cannot attack after moving');
  if (defender.owner !== attacker.owner && !visibleEnemies(state, attacker.owner).some(unit => unit.id === defender.id)) return fail('Target is not visible');
  return resolveAttack(state, attacker, defender, weaponSlot);
}

function resolveAttack(state: GameState, attacker: Unit, defender: Unit, weaponSlot?: WeaponSlot, reaction = false): GameResult {
  const forecast = forecastCombat(state, attacker, defender, weaponSlot, reaction);
  if (!forecast.ok) return forecast;
  const attackRoll = nextRandom(state.rngSeed);
  const damageToDefender = applyDamageVariance(forecast.value.damageToDefender, attackRoll.value);
  // Counterattack damage must use the defender's actual post-roll HP.  A unit
  // that the expected forecast destroys can still survive a low damage roll.
  const counterForecast = !reaction && !forecast.value.simultaneous && forecast.value.counterWeapon !== undefined && defender.hp > damageToDefender
    ? forecastCombat(state, { ...defender, hp: defender.hp - damageToDefender, hasMoved: false }, attacker, forecast.value.counterWeapon)
    : undefined;
  const simultaneousCounter = !reaction && forecast.value.simultaneous === true && forecast.value.counterWeapon !== undefined;
  const canCounter = simultaneousCounter || (counterForecast?.ok ?? false);
  const counterRoll = canCounter ? nextRandom(attackRoll.seed) : undefined;
  const damageToAttacker = counterRoll ? applyDamageVariance(simultaneousCounter ? forecast.value.damageToAttacker : counterForecast?.ok ? counterForecast.value.damageToDefender : 0, counterRoll.value) : 0;
  const rngSeed = counterRoll?.seed ?? attackRoll.seed;
  const modern = usesModernRules(state);
  const attackerDestroyed = attacker.hp - damageToAttacker <= 0;
  const defenderDestroyed = defender.hp - damageToDefender <= 0;
  const damagedUnits = state.units.map(unit => {
    if (unit.id === attacker.id) return {
      ...consumeWeaponAmmo(unit, forecast.value.attackWeapon), ambush: undefined, hp: Math.max(0, unit.hp - damageToAttacker), hasActed: true,
      ...(modern ? { experience: experienceAfterCombat(unit, damageToDefender, defenderDestroyed) } : {}),
    };
    if (unit.id === defender.id) return {
      ...(canCounter ? consumeWeaponAmmo(unit, forecast.value.counterWeapon!) : { ...unit, ammo: unit.ammo }), ...(canCounter ? { ambush: undefined } : {}), hp: Math.max(0, unit.hp - damageToDefender),
      ...(modern ? { experience: experienceAfterCombat(unit, damageToAttacker, attackerDestroyed) } : {}),
    };
    if (state.transportTrial === 'cargo-damage-v1') {
      const hit = unit.embarkedIn === attacker.id ? damageToAttacker : unit.embarkedIn === defender.id ? damageToDefender : 0;
      if (hit > 0) return { ...unit, hp: Math.max(0, unit.hp - Math.ceil(hit / 2)) };
    }
    return unit;
  });
  const destroyedUnitIds = new Set(damagedUnits.filter(unit => unit.hp <= 0).map(unit => unit.id));
  const nextUnits = damagedUnits.filter(unit => unit.hp > 0 && (!unit.embarkedIn || !destroyedUnitIds.has(unit.embarkedIn)));
  const board = state.units
    .filter((unit): unit is Unit & { position: Position } => destroyedUnitIds.has(unit.id) && isDeployedUnit(unit))
    .reduce((currentBoard, unit) => restoreCaptureProgressAt(currentBoard, unit.position), state.board);
  let next = updateScenarioScores(state, { ...state, board, units: nextUnits, rngSeed });
  if (state.tactics) {
    next = revealContact(revealContact(next, attacker.owner, defender.id), defender.owner, attacker.id);
    next = { ...next, tactics: { ...next.tactics!, lastCombat: { attackerId: attacker.id, defenderId: defender.id, ambush: reaction, simultaneous: !reaction && forecast.value.simultaneous === true, attackerPosition: { ...attacker.position! }, defenderPosition: { ...defender.position! }, attackWeapon: forecast.value.attackWeapon, ...(canCounter ? { counterWeapon: forecast.value.counterWeapon! } : {}) } } };
  }
  return succeed(withEvaluatedWinner(next, [{ type: 'eliminate' }]));
}

function adjacent(first: Position, second: Position): boolean {
  return Math.abs(first.x - second.x) + Math.abs(first.y - second.y) === 1;
}

/** Combines two adjacent allied units while preserving the stronger unit's identity. */
export function mergeUnits(state: GameState, unitId: string, targetId: string): GameResult {
  if (isEvacuationTarget(state, unitId, state.activePlayer)) return fail('Mission targets cannot merge into another unit');
  if (isGameOver(state)) return fail('Game has finished');
  const unit = state.units.find(candidate => candidate.id === unitId);
  const target = state.units.find(candidate => candidate.id === targetId);
  if (!unit || !target) return fail('Unit not found');
  if (unit.id === target.id) return fail('A unit cannot merge with itself');
  if (!isDeployedUnit(unit) || !isDeployedUnit(target)) return fail('Embarked units cannot merge');
  if (unit.owner !== state.activePlayer) return fail('Unit belongs to the other player');
  if (target.owner !== unit.owner) return fail('Units must belong to the same player');
  if (unit.hasActed || target.hasActed) return fail('Unit has already acted');
  if (!adjacent(unit.position, target.position)) return fail('Units must be adjacent');
  if (unit.kind !== target.kind) return fail('Units must be the same kind');
  if (!isMergeableUnit(unit.kind)) return fail('This unit type cannot merge');

  // Equal HP is intentionally resolved in command argument order. This keeps
  // the result stable for replay without inventing a second notion of strength.
  const survivor = unit.hp >= target.hp ? unit : target;
  const removed = survivor.id === unit.id ? target : unit;
  const stats = unitStats[survivor.kind];
  const hp = Math.min(100, unit.hp + target.hp);
  const ammo = Math.min(stats.ammo, remainingAmmo(unit) + remainingAmmo(target));
  const secondary = weaponsForUnit(unit.kind, state)[1];
  const secondaryAmmo = secondary ? { secondaryAmmo: Math.min(secondary.ammo, weaponAmmo(unit, 1) + weaponAmmo(target, 1)) } : {};
  const fuel = Math.min(stats.fuel, (unit.fuel ?? stats.fuel) + (target.fuel ?? stats.fuel));
  // The merged unit keeps the more experienced crew. Classic units never carry experience.
  const experience = Math.max(unit.experience ?? 0, target.experience ?? 0);
  const units = state.units
    .filter(candidate => candidate.id !== removed.id)
    .map(candidate => candidate.id === survivor.id
      ? { ...candidate, hp, ammo, ...secondaryAmmo, fuel, hasMoved: true, hasActed: true, ...(experience > 0 ? { experience } : {}) }
      : candidate);
  return succeed({ ...state, units });
}

/** Singular alias matching the naming of the other unit action commands. */
export const mergeUnit = mergeUnits;

function canDeployEmbarkableUnit(state: GameState, destination: Position, kind: UnitKind): boolean {
  const terrain = terrainAt(state.board, destination);
  return !!terrain && Number.isFinite(unitMovementCost(state, destination, kind));
}

/** Boards an adjacent allied transport. Both units are spent to prevent a same-turn crossing. */
export function embarkUnit(state: GameState, unitId: string, transportId: string): GameResult {
  if (isGameOver(state)) return fail('Game has finished');
  const unit = state.units.find(candidate => candidate.id === unitId);
  const transport = state.units.find(candidate => candidate.id === transportId);
  if (!unit || !transport || !isDeployedUnit(unit) || !isDeployedUnit(transport)) return fail('A deployed embarkable unit and transport are required');
  if (isSeaAirTransport(state, transport)) return fail('Select the passengers for this transport');
  if (unit.owner !== state.activePlayer || transport.owner !== unit.owner) return fail('An active player transport is required');
  if (!isEmbarkableUnit(unit.kind)) return fail('This unit cannot embark');
  if (transportCapacity(transport.kind) === 0) return fail('A transport unit is required');
  if (unit.hasActed || transport.hasMoved || transport.hasActed) return fail('Unit or transport has already acted');
  if (!canDeployEmbarkableUnit(state, unit.position, unit.kind) || !adjacent(unit.position, transport.position)) return fail('Unit must embark from an adjacent traversable tile');
  if (state.units.filter(candidate => candidate.embarkedIn === transport.id).length >= transportCapacity(transport.kind)) return fail('Transport is already at capacity');
  return succeed({ ...state, units: state.units.map(candidate => candidate.id === unit.id
    ? { ...candidate, position: undefined, embarkedIn: transport.id, hasMoved: true, hasActed: true }
    : candidate.id === transport.id ? { ...candidate, hasMoved: true, hasActed: true } : candidate) });
}

/** Deploys carried cargo onto an adjacent, vacant land tile. */
export function disembarkUnit(state: GameState, transportId: string, destination: Position): GameResult {
  if (isGameOver(state)) return fail('Game has finished');
  const transport = state.units.find(candidate => candidate.id === transportId);
  if (!transport || !isDeployedUnit(transport) || transportCapacity(transport.kind) === 0) return fail('A deployed transport unit is required');
  if (isSeaAirTransport(state, transport)) return fail('Select the cargo and its destination');
  if (transport.owner !== state.activePlayer) return fail('Unit belongs to the other player');
  if (transport.hasActed || transport.hasMoved && (state.ruleVersion ?? 0) < TACTICAL_RULE_VERSION) return fail('Transport has already acted');
  const cargo = state.units.find(candidate => candidate.embarkedIn === transport.id);
  if (!cargo || !isEmbarkableUnit(cargo.kind) || cargo.owner !== transport.owner) return fail('Transport has no valid cargo');
  if (!adjacent(transport.position, destination) || !canDeployEmbarkableUnit(state, destination, cargo.kind)) return fail('Destination must be an adjacent vacant land tile');
  const occupant = unitAt(state, destination);
  if (occupant) {
    if (!state.tactics || occupant.owner === transport.owner || visibleEnemies(state, transport.owner).some(u => u.id === occupant.id)) return fail('Destination must be an adjacent vacant land tile');
    const revealed = revealContact(state, transport.owner, occupant.id);
    return succeed({ ...revealed, units: revealed.units.map(u => u.id === transport.id || u.id === cargo.id ? { ...u, hasMoved: true, hasActed: true } : u) });
  }
  return succeed(removeEnteredFortifications({ ...state, units: state.units.map(candidate => candidate.id === cargo.id
    ? finishDeployment(state, candidate, destination)
    : candidate.id === transport.id ? { ...candidate, hasMoved: true, hasActed: true } : candidate) }, cargo, [destination]));
}

export function endTurn(state: GameState): GameState {
  if (isGameOver(state)) return state;
  const actor = state.activePlayer;
  const scenario = scenarioForState(state);
  const scored = scenario ? updateControlScores(state, scenario) : state;
  const progressed = { ...(scenario ? updateScenarioProgress(scored, scenario, actor) : scored), ...(state.recon ? { recon: { remaining: { ...state.recon.remaining }, centers: [] } } : {}) };
  const activePlayer = otherPlayer(state.activePlayer);
  if (usesModernRules(state)) {
    // Modern order: income, fuel use, supply-vehicle resupply, paid repairs, then fuel exhaustion.
    const ready = collectIncome({
      ...progressed,
      activePlayer,
      turn: state.turn + (activePlayer === 'red' ? 1 : 0),
      units: progressed.units.map(unit => unit.owner === activePlayer ? { ...clearDeploymentStep(unit), hasMoved: false, hasActed: false } : clearDeploymentStep(unit)),
    });
    // Both armies enter their first turn with full fuel. Older matches retain
    // blue's historical opening fuel charge so their command history replays.
    const consumeFuel = (state.ruleVersion ?? 0) < BALANCED_RULE_VERSION || state.turn !== 1 || activePlayer !== 'blue';
    const upkept = applyModernUpkeep(tacticalTurnStart(ready, actor), activePlayer, consumeFuel);
    const settled = withEvaluatedWinner({ ...upkept, units: withoutExhaustedUnits(upkept.units, activePlayer) }, [], actor, actor === 'blue');
    // Decision victory at the end of the decision round (blue closes each round).
    // It is judged on the board as blue left it, before red's income and repairs,
    // so the first player's start-of-turn upkeep cannot tip the result. Aircraft
    // and ships that would run out of fuel at red's turn start still count.
    const round = decisionRound(state, scenario);
    if (settled.winner || actor !== 'blue' || round === undefined || state.turn < round) return settled;
    const winner = decisionWinner(progressed);
    return winner ? { ...settled, winner } : settled;
  }
  const refreshed = progressed.units.map(unit => {
    if (unit.owner !== activePlayer) return unit;
    if (!isDeployedUnit(unit)) return { ...unit, hasMoved: false, hasActed: false };
    const terrain = terrainAt(progressed.board, unit.position);
    const onOwnedProperty = !!terrain && isPropertyTerrainKind(terrain.kind) && terrain.owner === activePlayer;
    const stats = unitStats[unit.kind];
    if (onOwnedProperty) {
      return { ...rearmUnit(unit, state), hasMoved: false, hasActed: false, fuel: stats.fuel, hp: Math.min(100, unit.hp + 20) };
    }
    // Aircraft and ships consume fuel even while stationary. Ground units have
    // a zero rate, so they retain the established "immobile but present" rule.
    return { ...unit, hasMoved: false, hasActed: false, fuel: Math.max(0, (unit.fuel ?? stats.fuel) - stats.fuelPerTurn) };
  });
  return withEvaluatedWinner(collectIncome({
    ...progressed,
    activePlayer,
    turn: state.turn + (activePlayer === 'red' ? 1 : 0),
    units: withoutExhaustedUnits(refreshed, activePlayer),
  }), [], actor);
}

/** Aircraft and ships with no fuel left are lost, together with any cargo they carry. */
function withoutExhaustedUnits(units: Unit[], player: PlayerId): Unit[] {
  const exhaustedTransportIds = new Set(units
    .filter((unit): unit is Unit & { position: Position } => unit.owner === player
      && isDeployedUnit(unit) && unitStats[unit.kind].fuelPerTurn > 0
      && (unit.fuel ?? unitStats[unit.kind].fuel) === 0)
    .map(unit => unit.id));
  return units.filter(unit => !exhaustedTransportIds.has(unit.id)
    && (!unit.embarkedIn || !exhaustedTransportIds.has(unit.embarkedIn)));
}

/** Fix the observed route first; resolve real occupancy without omniscient rerouting. */
function moveTacticalUnit(state: GameState, unit: Unit & { position: Position }, destination: Position, comparePath?: (a: Position, b: Position) => number): GameResult {
  const enemies = visibleEnemies(state, unit.owner);
  const known = new Set(enemies.map(u => u.id));
  const observed = { ...state, units: state.units.filter(u => u.owner === unit.owner || known.has(u.id)) };
  const costs = movementCosts(observed, unit.id);
  if (!costs.has(positionKey(destination))) return fail('Destination is out of range');
  const route = pathFromMovementCosts(observed, unit, destination, costs, comparePath);
  if (!route) return fail('Destination is out of range');
  let stop = unit.position, spent = 0;
  let contact: Unit | undefined;
  const travelled: Position[] = [unit.position];
  for (const step of route.slice(1)) {
    const occupant = unitAt(state, step);
    if (occupant && occupant.id !== unit.id) { contact = occupant; break; }
    spent += unitMovementCost(state, step, unit.kind);
    stop = step; travelled.push(step);
  }
  const board = samePosition(stop, unit.position) ? state.board : restoreCaptureProgressAt(releaseCaptureProgress(state.board, unit), stop);
  let next = removeEnteredFortifications({ ...state, board, units: state.units.map(u => u.id === unit.id ? { ...u, position: { ...stop }, hasMoved: true, fuel: (u.fuel ?? unitStats[u.kind].fuel) - spent,
    ...(u.kind === 'submarine' && terrainAt(state.board, stop)?.kind === 'port' ? { submerged: false, diveTurns: 0 } : {}) } : u) }, unit, travelled);
  if (!contact || contact.owner === unit.owner) return succeed(next);
  const unseen = !known.has(contact.id);
  const reserved = contact.ambush;
  next = revealContact(next, unit.owner, contact.id);
  const mover = next.units.find(u => u.id === unit.id)!;
  if (unseen && tacticalEnabled(state, 'ambush') && reserved !== undefined
    && visibleEnemies(next, contact.owner).some(u => u.id === mover.id)) {
    const shot = forecastCombat(next, contact, mover, reserved);
    if (shot.ok) return resolveAttack(next, contact, mover, reserved, true);
  }
  return succeed(next);
}
