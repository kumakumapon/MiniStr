import { productionKindsForRule } from '../game/facilities';
import { isObservedFourArmyCommand } from '../ai/fourArmyCpu';
import type { FourArmyObservation } from '../game/fourArmyEngine';
import { fourArmyUnitLimit } from '../game/smallBattle';
import type { Position } from '../game/types';
import { unitCost } from '../game/units';
import { fourArmyRuleVersion } from '../game/fourArmyRules';

const production = (o: FourArmyObservation, kind: Parameters<typeof productionKindsForRule>[0] = 'facility-v2') => productionKindsForRule(kind, fourArmyRuleVersion(o.rules));
const submarineAvailable = (o: FourArmyObservation) => o.rules?.version === 2 && o.rules.tactics;

/** The queue and end-turn confirmation use exactly the same deployed-unit set. */
export const fourArmyReadyUnits = (o: FourArmyObservation) => o.units.filter((u) => u.owner === o.viewer && u.position && !u.hasActed);

export function fourArmyProductionFacilities(o: FourArmyObservation): Position[] {
  return o.board.terrain.flatMap((row, y) =>
    row.flatMap((tile, x) =>
      tile.owner === o.viewer &&
      production(o)[tile.kind]?.some((kind) => kind !== 'submarine' || submarineAvailable(o)) &&
      !o.units.some((u) => u.position?.x === x && u.position.y === y)
        ? [{ x, y }]
        : [],
    ),
  );
}

export function fourArmyProductionOptions(o: FourArmyObservation, factory: Position) {
  const tile = o.board.terrain[factory.y]?.[factory.x];
  const full = o.units.filter((u) => u.owner === o.viewer).length >= fourArmyUnitLimit(o.match, o.unitLimitPerArmy ?? 16, o.viewer, o.setupVersion);
  return (production(o)[tile?.kind ?? 'plain'] ?? [])
    .filter((kind) => kind !== 'submarine' || submarineAvailable(o))
    .map((kind) => ({
      kind,
      cost: unitCost(kind, fourArmyRuleVersion(o.rules)),
      reason: full
        ? ('limit' as const)
        : o.player.gold < unitCost(kind, fourArmyRuleVersion(o.rules))
          ? ('funds' as const)
          : !isObservedFourArmyCommand(o, { type: 'produce', actor: o.viewer, factory, kind })
            ? ('facility' as const)
            : undefined,
    }));
}
