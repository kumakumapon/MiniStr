import type { FourArmyObservation } from '../game/fourArmyEngine';
import type { Position } from '../game/types';
import { fourArmyHumanChoices } from './fourArmyHuman';
import { fourArmyLoadingOrders } from './fourArmyTransport';

/** A paused observer can try a move for the viewed army, without starting a turn or revealing new tiles. */
export function inspectFourArmyMoves(view: FourArmyObservation, source: Position) {
  const { viewer, round } = view;
  const index = round.order.indexOf(viewer);
  const own = view.units.find((u) => u.owner === viewer && u.position?.x === source.x && u.position.y === source.y);
  if (!own || index < 0 || !view.alive.includes(viewer) || view.outcome.type !== 'ongoing') return;
  // Respect actions already taken in the current turn. Elsewhere, model a fresh
  // movement allowance only, without simulating income, upkeep or reconnaissance.
  const observation: FourArmyObservation =
    round.phase === 'active' && round.index === index
      ? view
      : {
          ...view,
          round: { ...round, index, phase: 'active' },
          units: view.units.map((unit) => {
            if (unit.owner !== viewer) return unit;
            const next = { ...unit, hasMoved: false, hasActed: false };
            delete next.deploymentStep;
            return next;
          }),
        };
  return {
    observation,
    source,
    id: own.id,
    choices: fourArmyHumanChoices(observation, source).filter((c) => c.action === 'move'),
    loading: fourArmyLoadingOrders(observation, own.id),
  };
}
