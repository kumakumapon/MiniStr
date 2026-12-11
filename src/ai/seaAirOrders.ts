import { affordableRepair, REPAIR_HP_STEP } from '../game/logistics';
import { logisticsOrder } from '../game/logisticsOrders';
import { reachablePositionsForPlayer } from '../game/commands';
import { deployCargo, embarkCargo, isSeaAirTransport, knownCargoBoard, type CargoDeployment } from '../game/seaAirTransport';
import type { GameCommand } from '../game/session';
import { supplyStock } from '../game/supplyStock';
import { manhattanDistance, positionKey, terrainAt } from '../game/terrain';
import { isDeployedUnit, usesFiniteSupplyRules, type GameState, type Position, type Unit } from '../game/types';
import { unitStats } from '../game/units';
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

export function carrierOrder(
  state: GameState,
  carrier: Unit,
  targets: readonly Position[],
  ownIds?: ReadonlySet<string>,
): CargoOrder | Extract<GameCommand, { type: 'move' | 'wait' }> | undefined {
  if (carrier.kind !== 'carrier' || !isDeployedUnit(carrier) || carrier.hasActed) return;
  const own = state.units.filter((unit) => unit.owner === carrier.owner && (!ownIds || ownIds.has(unit.id)));
  const position = carrier.position;
  const cargo = own.filter((unit) => unit.embarkedIn === carrier.id);
  const distance = (point: Position, options: readonly Position[]) => Math.min(...options.map((target) => manhattanDistance(target, point)));
  const needsSupplies = (unit: Unit) =>
    (unit.fuel ?? unitStats[unit.kind].fuel) < unitStats[unit.kind].fuel / 2 || (!!weaponsForUnit(unit.kind, state).length && !hasUsableWeapon(state, unit, false));
  const repair =
    state.transportTrial === 'carrier-repair-v1' &&
    cargo.some(
      (plane) =>
        plane.hp < 90 &&
        logisticsOrder(state, plane).repair &&
        affordableRepair(plane.kind, REPAIR_HP_STEP, state.players[carrier.owner].gold - (state.repairReserve?.[carrier.owner] ?? 0), state.ruleVersion) > 0,
    );
  if (repair || (cargo.some(needsSupplies) && usesFiniteSupplyRules(state) && supplyStock(carrier) < 20 && !carrier.hasMoved)) {
    const ports = state.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === 'port' && tile.owner === carrier.owner ? [{ x, y }] : [])));
    const portDistance = distance(position, ports);
    if (repair && portDistance === 0) return { type: 'wait', unitId: carrier.id };
    const destination = (carrier.hasMoved ? [] : reachablePositionsForPlayer(state, carrier.id, carrier.owner))
      .filter((p) => distance(p, ports) < portDistance)
      .sort((a, b) => distance(a, ports) - distance(b, ports))[0];
    if (destination) return { type: 'move', unitId: carrier.id, destination };
  }
  const deployments: CargoDeployment[] = [];
  const preview = knownCargoBoard(state, carrier.owner);
  for (const plane of cargo) {
    if (needsSupplies(plane)) continue;
    const destination = neighbors(position)
      .filter((p) => distance(p, targets) <= unitStats[plane.kind].movement + 2)
      .sort((a, b) => distance(a, targets) - distance(b, targets))
      .find((destination) => deployCargo(preview, carrier.id, [...deployments, { unitId: plane.id, destination }]).ok);
    if (destination) deployments.push({ unitId: plane.id, destination });
  }
  if (deployments.length) return { type: 'deployCargo', transportId: carrier.id, deployments };
  const port = terrainAt(state.board, position);
  if (!cargo.length && port?.kind !== 'port' && usesFiniteSupplyRules(state) && supplyStock(carrier) < 20) return;
  const unitIds: string[] = [];
  for (const unit of own) {
    if (needsSupplies(unit) && embarkCargo(state, carrier.id, [...unitIds, unit.id]).ok) unitIds.push(unit.id);
  }
  if (unitIds.length) return { type: 'embarkCargo', transportId: carrier.id, unitIds };
}
