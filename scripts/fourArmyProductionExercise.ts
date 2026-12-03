import { reachablePositions } from '../src/game/commands';
import { observeFourArmy, type FourArmyCommand, type FourArmyState } from '../src/game/fourArmyEngine';
import type { FourArmyId } from '../src/game/fourArmyFoundation';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { manhattanDistance, samePosition } from '../src/game/terrain';
import { unitStats } from '../src/game/units';

/** Fill a real opening using normal move and production commands, keeping new units near their own factory. */
export function productionExercise(state: FourArmyState, actor: FourArmyId, allFactories = false): FourArmyCommand | undefined {
  if (state.units.filter((unit) => unit.owner === actor).length >= state.setup!.unitLimitPerArmy) return undefined;
  const factories = state.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === 'factory' && tile.owner === actor ? [{ x, y }] : [])));
  if (!factories.length && !allFactories) throw Error('Production exercise requires a starting factory');
  const facilities = allFactories ? factories : factories.slice(0, 1);
  const occupied = facilities.map((factory) => ({ factory, occupant: state.units.find((unit) => unit.position && samePosition(unit.position, factory)) }));
  const empty = occupied.find((site) => !site.occupant);
  if (empty && state.players[actor].gold >= unitStats.infantry.cost) return { actor, type: 'produce', kind: 'infantry', factory: empty.factory };
  const blocked = occupied.find((site) => site.occupant?.owner === actor && !site.occupant.hasActed && !site.occupant.hasMoved);
  if (!blocked?.occupant) return;
  const { factory, occupant } = blocked;
  const observed = observeFourArmy(state, actor);
  if (!observed.ok) throw Error(observed.error);
  const view = fourArmyPlanningView(observed.value);
  const destination = reachablePositions(view, occupant.id)
    .filter((point) => !samePosition(point, factory))
    .sort((a, b) => manhattanDistance(b, factory) - manhattanDistance(a, factory))[0];
  if (destination) return { actor, type: 'move', unitId: occupant.id, destination };
  // When a late formation surrounds the factory, free an adjacent exit before moving the new infantry.
  if (allFactories)
    for (const neighbor of state.units.filter((u) => u.owner === actor && u.position && !u.hasActed && !u.hasMoved && manhattanDistance(u.position, factory) === 1)) {
      const space = reachablePositions(view, neighbor.id)
        .filter((p) => manhattanDistance(p, factory) > 1)
        .sort((a, b) => manhattanDistance(b, factory) - manhattanDistance(a, factory))[0];
      if (space) return { actor, type: 'move', unitId: neighbor.id, destination: space };
    }
}
