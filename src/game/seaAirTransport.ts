import { canUseLandingShore } from './transportTrial';
import { finishDeployment } from './deploymentStep';
import { removeEnteredFortifications } from './engineering';
import { visibleEnemies } from './fog';
import { unitAt } from './state';
import { revealContact } from './tactics';
import { manhattanDistance, positionKey, unitMovementCost } from './terrain';
import { isDeployedUnit, isGameOver, usesSeaAirRules, type GameResult, type GameState, type PlayerId, type Position, type Unit } from './types';
import { canCarryUnit, transportCapacity } from './units';

export interface CargoDeployment {
  unitId: string;
  destination: Position;
}

export const isSeaAirTransport = (state: Pick<GameState, 'ruleVersion' | 'transportTrial'>, transport: Pick<Unit, 'kind'>) =>
  usesSeaAirRules(state) &&
  (transport.kind === 'landingShip' || transport.kind === 'carrier' || (transport.kind === 'transportHelicopter' && state.transportTrial === 'helicopter-slots-v1'));

const spent = (unit: Unit): Unit => ({ ...unit, hasMoved: true, hasActed: true });
const fail = (error: string): GameResult => ({ ok: false, error });

export function knownCargoBoard(state: GameState, viewer: PlayerId): GameState {
  const knownEnemies = new Set(visibleEnemies(state, viewer).map((unit) => unit.id));
  return { ...state, units: state.units.filter((unit) => unit.owner === viewer || knownEnemies.has(unit.id)) };
}

export function freeCargoSlots(state: Pick<GameState, 'units' | 'ruleVersion' | 'transportTrial'>, transport: Pick<Unit, 'id' | 'kind'>): number {
  return transportCapacity(transport.kind, state.ruleVersion, state.transportTrial) - state.units.filter((unit) => unit.embarkedIn === transport.id).length;
}

export function embarkCargo(state: GameState, transportId: string, unitIds: readonly string[]): GameResult {
  const transport = state.units.find((unit) => unit.id === transportId);
  if (isGameOver(state) || !transport || !isDeployedUnit(transport) || !isSeaAirTransport(state, transport) || transport.owner !== state.activePlayer)
    return fail('An active cargo transport is required');
  if (transport.hasMoved || transport.hasActed) return fail('Transport has already acted');
  const available = freeCargoSlots(state, transport);
  const passengers = new Set(unitIds);
  if (!unitIds.length || unitIds.length > available || passengers.size !== unitIds.length) return fail('Invalid cargo selection or transport capacity');
  for (const id of passengers) {
    const unit = state.units.find((candidate) => candidate.id === id);
    if (
      !unit ||
      !isDeployedUnit(unit) ||
      unit.owner !== transport.owner ||
      unit.hasActed ||
      !canCarryUnit(transport.kind, unit.kind, state.ruleVersion, state.transportTrial) ||
      state.units.some((candidate) => candidate.embarkedIn === unit.id) ||
      manhattanDistance(unit.position, transport.position) !== 1 ||
      !canUseLandingShore(state, transport.kind, transport.position, unit.position) ||
      !Number.isFinite(unitMovementCost(state, unit.position, unit.kind))
    )
      return fail('Only eligible adjacent units without passengers may embark');
  }
  return {
    ok: true,
    value: {
      ...state,
      units: state.units.map((unit) => (passengers.has(unit.id) ? { ...spent(unit), position: undefined, embarkedIn: transportId } : unit.id === transportId ? spent(unit) : unit)),
    },
  };
}

/** Validate every slot first. Unknown contact consumes the action without moving any passenger. */
export function deployCargo(state: GameState, transportId: string, deployments: readonly CargoDeployment[]): GameResult {
  const transport = state.units.find((unit) => unit.id === transportId);
  if (isGameOver(state) || !transport || !isDeployedUnit(transport) || !isSeaAirTransport(state, transport) || transport.owner !== state.activePlayer)
    return fail('An active cargo transport is required');
  if (transport.hasActed) return fail('Transport has already acted');
  const destinations = new Map(deployments.map(({ unitId, destination }) => [unitId, destination]));
  if (
    deployments.length < 1 ||
    deployments.length > transportCapacity(transport.kind, state.ruleVersion, state.transportTrial) ||
    destinations.size !== deployments.length ||
    new Set(deployments.map(({ destination }) => positionKey(destination))).size !== deployments.length
  )
    return fail('Cargo requires distinct adjacent destinations');
  const seen = new Set(visibleEnemies(state, transport.owner).map((enemy) => enemy.id));
  const contacts: string[] = [];
  const passengers: Unit[] = [];
  for (const [id, destination] of destinations) {
    const unit = state.units.find((candidate) => candidate.id === id);
    if (
      !unit ||
      unit.embarkedIn !== transportId ||
      unit.owner !== transport.owner ||
      !canCarryUnit(transport.kind, unit.kind, state.ruleVersion, state.transportTrial) ||
      !Number.isSafeInteger(destination.x) ||
      !Number.isSafeInteger(destination.y) ||
      manhattanDistance(destination, transport.position) !== 1 ||
      !canUseLandingShore(state, transport.kind, transport.position, destination) ||
      !Number.isFinite(unitMovementCost(state, destination, unit.kind))
    )
      return fail('Cargo requires a compatible adjacent destination');
    const occupant = unitAt(state, destination);
    if (occupant) {
      if (!state.tactics || occupant.owner === transport.owner || seen.has(occupant.id)) return fail('Cargo destination is occupied');
      contacts.push(occupant.id);
    }
    passengers.push(unit);
  }
  if (contacts.length) {
    const revealed = contacts.reduce((next, id) => revealContact(next, transport.owner, id), state);
    return { ok: true, value: { ...revealed, units: state.units.map((unit) => (unit.id === transportId || destinations.has(unit.id) ? spent(unit) : unit)) } };
  }
  let next: GameState = {
    ...state,
    units: state.units.map((unit) => {
      const destination = destinations.get(unit.id);
      return destination ? finishDeployment(state, unit, destination) : unit.id === transportId ? spent(unit) : unit;
    }),
  };
  for (const passenger of passengers) next = removeEnteredFortifications(next, passenger, [destinations.get(passenger.id)!]);
  return { ok: true, value: next };
}
