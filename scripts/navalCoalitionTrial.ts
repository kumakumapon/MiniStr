import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import type { FourArmyCommand, FourArmyObservation } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';

/** Paired experimental intervention, applied only by the assessment runner. */
export function convoyEscortTrial(view: FourArmyObservation, chosen: FourArmyCommand): FourArmyCommand {
  if (chosen.type !== 'produce' || chosen.kind !== 'submarine') return chosen;
  const own = view.units.filter((unit) => unit.owner === view.viewer);
  if (
    !own.some((unit) => unit.kind === 'landingShip') ||
    own.some((unit) => unit.kind === 'destroyer') ||
    !view.units.some((unit) => unit.kind === 'submarine' && !alliedArmies(view.match, unit.owner, view.viewer))
  )
    return chosen;
  const escort = { ...chosen, kind: 'destroyer' } as const;
  return isObservedFourArmyCommand(view, escort) ? escort : chosen;
}
