import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import type { FourArmyCommand, FourArmyObservation } from '../game/fourArmyEngine';
import { transportLoadingCompanions, transportLoadingOrders } from '../game/transportOrders';
import type { GameState, Position } from '../game/types';

export interface FourArmyLoadingOrder {
  command: Extract<FourArmyCommand, { type: 'embark' | 'embarkCargo' }>;
  move?: Extract<FourArmyCommand, { type: 'move' }>;
  target: Position;
}

/** Coalition allies stay on the known board as blockers. Only the actual owner can board a transport. */
export function fourArmyLoadingOrders(o: FourArmyObservation, passengerId: string, view: GameState = fourArmyPlanningView(o)): FourArmyLoadingOrder[] {
  const actor = o.viewer;
  if (o.outcome.type !== 'ongoing' || o.round.phase !== 'active' || o.round.order[o.round.index] !== actor || !o.alive.includes(actor)) return [];
  const own = o.units.filter((unit) => unit.owner === actor);
  if (!own.some((unit) => unit.id === passengerId)) return [];
  const passenger = view.units.find((unit) => unit.id === passengerId)!;
  return transportLoadingOrders(view, passenger, { ownUnitIds: new Set(own.map((unit) => unit.id)) }).map(({ move, command }) => ({
    command: { ...command, actor },
    ...(move ? { move: { ...move, actor } } : {}),
    target: own.find((u) => u.id === command.transportId)!.position!,
  }));
}

export function fourArmyLoadingCompanions(o: FourArmyObservation, order: FourArmyLoadingOrder, view: GameState = fourArmyPlanningView(o)) {
  return transportLoadingCompanions(view, order, new Set(o.units.filter((unit) => unit.owner === o.viewer).map((unit) => unit.id)));
}
