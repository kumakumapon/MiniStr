import { fixedSupplyAvailable, affordableRepair, isServiceTile, repairCost, REPAIR_HP_STEP } from '../game/logistics';
import { logisticsOrder } from '../game/logisticsOrders';
import { reachablePositionsForPlayer } from '../game/commands';
import { deployCargo, embarkCargo, freeCargoSlots, isSeaAirTransport, knownCargoBoard, type CargoDeployment } from '../game/seaAirTransport';
import type { GameCommand } from '../game/session';
import { supplyStock } from '../game/supplyStock';
import { manhattanDistance, positionKey, terrainAt } from '../game/terrain';
import { isDeployedUnit, usesFiniteSupplyRules, type GameState, type Position, type Unit } from '../game/types';
import { canCarryUnit, unitStats } from '../game/units';
import { crossingDistances } from './crossing';
import { hasUsableWeapon, weaponsForUnit } from '../game/weapons';

const neighbors = ({ x, y }: Position): Position[] => [
  { x: x - 1, y },
  { x: x + 1, y },
  { x, y: y - 1 },
  { x, y: y + 1 },
];
type CargoOrder = Extract<GameCommand, { type: 'embarkCargo' | 'deployCargo' }>;

/** Extend an existing landing decision using the same observation as the CPU. */
export function withCargoManifest<T extends GameCommand>(state: GameState, order: T, ownIds?: ReadonlySet<string>): T | CargoOrder {
  if (order.type !== 'embark' && order.type !== 'disembark') return order;
  const transport = state.units.find((unit) => unit.id === order.transportId);
  if (!transport || !isDeployedUnit(transport) || !isSeaAirTransport(state, transport)) return order;
  const own = state.units.filter((unit) => unit.owner === transport.owner && (!ownIds || ownIds.has(unit.id)));
  if (order.type === 'embark') {
    const unitIds = [order.unitId];
    const companion = own.find((unit) => unit.id !== order.unitId && embarkCargo(state, transport.id, [order.unitId, unit.id]).ok);
    if (companion) unitIds.push(companion.id);
    return { type: 'embarkCargo', transportId: transport.id, unitIds };
  }
  const cargo = own.filter((unit) => unit.embarkedIn === transport.id);
  const preview = knownCargoBoard(state, transport.owner);
  const deployments: CargoDeployment[] = [];
  for (const unit of cargo) {
    const cells = deployments.length ? neighbors(transport.position).filter((p) => positionKey(p) !== positionKey(order.destination)) : [order.destination];
    const destination = cells.find((destination) => deployCargo(preview, transport.id, [...deployments, { unitId: unit.id, destination }]).ok);
    if (destination) deployments.push({ unitId: unit.id, destination });
  }
  return deployments.length ? { type: 'deployCargo', transportId: transport.id, deployments } : order;
}

function ownedPorts(state: GameState, carrier: Unit): Position[] {
  return state.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === 'port' && tile.owner === carrier.owner ? [{ x, y }] : [])));
}

function needsDeckRepair(state: GameState, plane: Unit): boolean {
  const available = state.players[plane.owner].gold - (state.repairReserve?.[plane.owner] ?? 0);
  return plane.hp < 90 && logisticsOrder(state, plane).repair && affordableRepair(plane.kind, REPAIR_HP_STEP, available, state.ruleVersion) > 0;
}

/** Reserve both actions before the ship sails or a damaged aircraft attacks. */
export function carrierRecoveryOrder(
  state: GameState,
  carrier: Unit,
  ownIds?: ReadonlySet<string>,
  budgetRecovery = false,
  turnsLeft = Infinity,
): CargoOrder | Extract<GameCommand, { type: 'move' | 'wait' }> | undefined {
  if (state.transportTrial !== 'carrier-repair-v1' || carrier.kind !== 'carrier' || carrier.hasActed || !isDeployedUnit(carrier)) return;
  const aircraft = state.units.filter(
    (unit) => unit.owner === carrier.owner && (!ownIds || ownIds.has(unit.id)) && canCarryUnit(carrier.kind, unit.kind, state.ruleVersion) && needsDeckRepair(state, unit),
  );
  if (!aircraft.length) return;
  const ports = ownedPorts(state, carrier);
  const route = crossingDistances(state, carrier.kind, ports);
  const range = (p: Position) => route.get(positionKey(p)) ?? Infinity;
  const remaining = range(carrier.position);
  if (remaining > (carrier.fuel ?? unitStats.carrier.fuel)) return;
  if (aircraft.some((unit) => unit.embarkedIn === carrier.id)) {
    // A move does not end the carrier's turn. Keep the damaged aircraft aboard in transit.
    if (carrier.hasMoved || remaining === 0) return { type: 'wait', unitId: carrier.id };
    const destination = reachablePositionsForPlayer(state, carrier.id, carrier.owner)
      .filter((p) => range(p) < remaining)
      .sort((a, b) => range(a) - range(b))[0];
    if (destination) return { type: 'move', unitId: carrier.id, destination };
    return;
  }
  if (carrier.hasMoved || freeCargoSlots(state, carrier) < 1) return;
  const position = carrier.position;
  // Boarding uses this turn. A ship that sails on the next turn gets
  // its first repair at the following upkeep. Already embarked units stay safe.
  const sailing = Math.ceil(remaining / unitStats.carrier.movement);
  const ready = aircraft
    .filter(isDeployedUnit)
    .filter((plane) => sailing + Math.ceil((90 - plane.hp) / REPAIR_HP_STEP) <= turnsLeft)
    .filter((plane) => !plane.hasActed && !isServiceTile(state, plane.position, plane.kind, carrier.owner) && !state.units.some((u) => u.embarkedIn === plane.id))
    .sort((a, b) => a.hp - b.hp);
  // Each turn buys one full repair step. Estimate the entire trip to the
  // relaunch threshold before diverting a plane, without locking future funds.
  let available = state.players[carrier.owner].gold - (state.repairReserve?.[carrier.owner] ?? 0);
  const cost = (plane: Unit) => (budgetRecovery ? repairCost(plane.kind, Math.ceil((90 - plane.hp) / REPAIR_HP_STEP) * REPAIR_HP_STEP, state.ruleVersion) : 0);
  const unitIds: string[] = [];
  for (const plane of ready) {
    if (cost(plane) <= available && embarkCargo(state, carrier.id, [...unitIds, plane.id]).ok) {
      unitIds.push(plane.id);
      available -= cost(plane);
    }
  }
  if (unitIds.length) return { type: 'embarkCargo', transportId: carrier.id, unitIds };
  for (const plane of ready) {
    if (plane.hasMoved || cost(plane) > available) continue;
    const destination = reachablePositionsForPlayer(state, plane.id, plane.owner)
      .filter((p) => manhattanDistance(p, position) === 1)
      .sort((a, b) => manhattanDistance(a, plane.position) - manhattanDistance(b, plane.position))[0];
    if (destination) return { type: 'move', unitId: plane.id, destination };
  }
}

export function carrierOrder(
  state: GameState,
  carrier: Unit,
  targets: readonly Position[],
  ownIds?: ReadonlySet<string>,
  relaunch = false,
  partialLaunch = false,
): CargoOrder | Extract<GameCommand, { type: 'move' | 'wait' }> | undefined {
  if (carrier.kind !== 'carrier' || !isDeployedUnit(carrier) || carrier.hasActed) return;
  const own = state.units.filter((unit) => unit.owner === carrier.owner && (!ownIds || ownIds.has(unit.id)));
  const position = carrier.position;
  const cargo = own.filter((unit) => unit.embarkedIn === carrier.id);
  const distance = (point: Position, options: readonly Position[]) => Math.min(...options.map((target) => manhattanDistance(target, point)));
  const needsSupplies = (unit: Unit) =>
    (unit.fuel ?? unitStats[unit.kind].fuel) < unitStats[unit.kind].fuel / 2 || (!!weaponsForUnit(unit.kind, state).length && !hasUsableWeapon(state, unit, false));
  const repair = state.transportTrial === 'carrier-repair-v1' && cargo.some((plane) => needsDeckRepair(state, plane));
  let hold = false;
  if (repair || (cargo.some(needsSupplies) && usesFiniteSupplyRules(state) && supplyStock(carrier) < 20 && !carrier.hasMoved)) {
    const ports = ownedPorts(state, carrier);
    const portDistance = distance(position, ports);
    hold = repair && portDistance === 0;
    if (hold && !partialLaunch) return { type: 'wait', unitId: carrier.id };
    const destination = (carrier.hasMoved ? [] : reachablePositionsForPlayer(state, carrier.id, carrier.owner))
      .filter((p) => distance(p, ports) < portDistance)
      .sort((a, b) => distance(a, ports) - distance(b, ports))[0];
    if (destination) return { type: 'move', unitId: carrier.id, destination };
  }
  const deployments: CargoDeployment[] = [];
  const preview = knownCargoBoard(state, carrier.owner);
  for (const plane of cargo) {
    if (needsSupplies(plane) || (hold && plane.hp < 90)) continue;
    const range = unitStats[plane.kind].movement;
    const extended = relaunch && state.transportTrial === 'carrier-repair-v1' && plane.hp >= 90 && ownedPorts(state, carrier).some((p) => manhattanDistance(p, position) === 0);
    const radius = extended ? Math.max(range + 2, Math.min(2 * range + 2, Math.floor((plane.fuel ?? unitStats[plane.kind].fuel) / 2))) : range + 2;
    const destination = neighbors(position)
      .filter((p) => distance(p, targets) <= radius)
      .sort((a, b) => distance(a, targets) - distance(b, targets))
      .find((destination) => deployCargo(preview, carrier.id, [...deployments, { unitId: plane.id, destination }]).ok);
    if (destination) deployments.push({ unitId: plane.id, destination });
  }
  if (deployments.length) return { type: 'deployCargo', transportId: carrier.id, deployments };
  if (hold) return { type: 'wait', unitId: carrier.id };
  const port = terrainAt(state.board, position);
  if (!cargo.length && port?.kind !== 'port' && usesFiniteSupplyRules(state) && supplyStock(carrier) < 20) return;
  const unitIds: string[] = [];
  for (const unit of own) {
    if (needsSupplies(unit) && embarkCargo(state, carrier.id, [...unitIds, unit.id]).ok) unitIds.push(unit.id);
  }
  if (unitIds.length) return { type: 'embarkCargo', transportId: carrier.id, unitIds };
}

/** Only a free, supplied step on a shorter known route helps the landing. */
export function hasOnwardSupply(
  view: GameState,
  kind: Unit['kind'],
  beach: Position,
  distance: number,
  route: ReadonlyMap<string, number>,
  occupied?: ReadonlySet<string>,
  secondStep = false,
): boolean {
  return neighbors(beach).some((next) => {
    const key = positionKey(next),
      left = route.get(key) ?? Infinity;
    if (occupied?.has(key) || left >= distance) return false;
    return fixedSupplyAvailable(view, next, kind, 'red') || (secondStep && hasOnwardSupply(view, kind, next, left, route, occupied));
  });
}
