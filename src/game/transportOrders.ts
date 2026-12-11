import { movementCosts } from './commands';
import { isSeaAirTransport, knownCargoBoard } from './seaAirTransport';
import { applyGameCommand, type GameCommand } from './session';
import { positionKey, samePosition } from './terrain';
import { isDeployedUnit, isGameOver, type GameResult, type GameState, type Position, type Unit } from './types';
import { canCarryUnit } from './units';

type Move = Extract<GameCommand, { type: 'move' }>;
export type LoadingCommand = Extract<GameCommand, { type: 'embark' | 'embarkCargo' }>;
export type UnloadingCommand = Extract<GameCommand, { type: 'disembark' | 'deployCargo' }>;

export interface TransportLoadingOrder {
  command: LoadingCommand;
  move?: Move;
}

type Step = { command: GameCommand; after: GameState };

/** The first passenger may move. A second passenger must already be next to the transport. */
export function transportLoadingCompanions(state: GameState, order: TransportLoadingOrder, ownIds?: ReadonlySet<string>): Unit[] {
  const { command, move } = order;
  if (!move || command.type !== 'embarkCargo' || command.unitIds.length !== 1) return [];
  const observed = ownIds ? state : knownCargoBoard(state, state.activePlayer);
  const moved = applyGameCommand(observed, move);
  if (!moved.ok) return [];
  return moved.value.units.filter(
    (unit) =>
      unit.id !== move.unitId &&
      unit.owner === state.activePlayer &&
      (!ownIds || ownIds.has(unit.id)) &&
      applyGameCommand(moved.value, { ...command, unitIds: [...command.unitIds, unit.id] }).ok,
  );
}

export function withLoadingCompanion<T extends LoadingCommand>(command: T, companion: string): T {
  return companion && command.type === 'embarkCargo' ? { ...command, unitIds: [...command.unitIds, companion] } : command;
}

const surroundings = ({ x, y }: Position): Position[] => [
  { x: x - 1, y },
  { x: x + 1, y },
  { x, y: y - 1 },
  { x, y: y + 1 },
];

/** Offer only destinations available on the player's observed board. Prefer the least-cost boarding tile. */
export function transportLoadingOrders(state: GameState, passenger: Unit, knownBoard?: { ownUnitIds: ReadonlySet<string> }): TransportLoadingOrder[] {
  if (!isDeployedUnit(passenger) || passenger.owner !== state.activePlayer || passenger.hasActed || isGameOver(state)) return [];
  const transports = state.units.filter(
    (unit) =>
      isDeployedUnit(unit) &&
      unit.owner === passenger.owner &&
      (!knownBoard || knownBoard.ownUnitIds.has(unit.id)) &&
      !unit.hasActed &&
      !unit.hasMoved &&
      canCarryUnit(unit.kind, passenger.kind, state.ruleVersion, state.transportTrial),
  );
  if (!transports.length) return [];
  const observed = knownBoard ? state : knownCargoBoard(state, passenger.owner);
  let costs: ReadonlyMap<string, number> | undefined;
  return transports.flatMap((transport) => {
    const command: LoadingCommand = isSeaAirTransport(state, transport)
      ? { type: 'embarkCargo', transportId: transport.id, unitIds: [passenger.id] }
      : { type: 'embark', unitId: passenger.id, transportId: transport.id };
    if (applyGameCommand(observed, command).ok) return [{ command }];
    if (passenger.hasMoved) return [];
    costs ??= movementCosts(observed, passenger.id);
    const candidates = surroundings(transport.position!)
      .flatMap((position) => {
        const cost = costs!.get(positionKey(position));
        return cost === undefined || cost === 0 ? [] : [{ position, cost }];
      })
      .sort((a, b) => a.cost - b.cost || a.position.y - b.position.y || a.position.x - b.position.x);
    for (const { position: destination } of candidates) {
      const move: Move = { type: 'move', unitId: passenger.id, destination };
      const moved = applyGameCommand(observed, move);
      if (moved.ok && applyGameCommand(moved.value, command).ok) return [{ command, move }];
    }
    return [];
  });
}

/** Check both orders before committing either. A genuine movement encounter still resolves normally. */
export function resolveTransportLoading(state: GameState, order: TransportLoadingOrder): GameResult<{ steps: Step[]; loaded: boolean }> {
  const { command, move } = order;
  const steps: Step[] = [];
  let current = state;
  if (move) {
    const observed = applyGameCommand(knownCargoBoard(state, state.activePlayer), move);
    if (!observed.ok) return observed;
    const legal = applyGameCommand(observed.value, command);
    if (!legal.ok) return legal;
    const moved = applyGameCommand(state, move);
    if (!moved.ok) return moved;
    current = moved.value;
    const passenger = current.units.find(({ id }) => id === move.unitId);
    steps.push({ command: move, after: current });
    if (!passenger || !isDeployedUnit(passenger) || !samePosition(passenger.position, move.destination)) return { ok: true, value: { steps, loaded: false } };
  }
  const boarded = applyGameCommand(current, command);
  if (!boarded.ok) return boarded;
  steps.push({ command, after: boarded.value });
  return { ok: true, value: { steps, loaded: true } };
}

export function transportUnloadingOrders(state: GameState, transport: Unit, passenger: Unit): { position: Position; command: UnloadingCommand }[] {
  if (!isDeployedUnit(transport) || passenger.embarkedIn !== transport.id || transport.owner !== state.activePlayer || transport.hasActed || isGameOver(state)) return [];
  const observed = knownCargoBoard(state, transport.owner);
  return surroundings(transport.position).flatMap((position) => {
    const command: UnloadingCommand = isSeaAirTransport(state, transport)
      ? { type: 'deployCargo', transportId: transport.id, deployments: [{ unitId: passenger.id, destination: position }] }
      : { type: 'disembark', transportId: transport.id, destination: position };
    return applyGameCommand(observed, command).ok ? [{ position, command }] : [];
  });
}
