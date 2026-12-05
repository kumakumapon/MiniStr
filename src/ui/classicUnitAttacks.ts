import { forecastCombat, type CombatForecast } from '../game/combat';
import { observedEnemy, visibleEnemies } from '../game/fog';
import { isDeployedUnit, usesDualWeapons, type GameState, type Unit } from '../game/types';
import { unitStats } from '../game/units';
import { weaponsForUnit } from '../game/weapons';

/** Produce the same observed forecasts for the inspector and the action menu. Auto is first. */
export function classicUnitAttacks(state: GameState, unit: Unit | undefined) {
  if (
    !unit ||
    unit.owner !== state.activePlayer ||
    !isDeployedUnit(unit) ||
    unit.hasActed ||
    unitStats[unit.kind].attack <= 0 ||
    (!usesDualWeapons(state) && unitStats[unit.kind].indirect && unit.hasMoved)
  )
    return [];
  return visibleEnemies(state, unit.owner)
    .filter(isDeployedUnit)
    .flatMap((enemy) => {
      const observed = observedEnemy(enemy);
      const best = forecastCombat(state, unit, observed);
      if (!best.ok) return [];
      const other = best.value.attackWeapon === 0 ? 1 : 0;
      const forecasts: CombatForecast[] = [best.value];
      if (weaponsForUnit(unit.kind, state)[other]) {
        const alternative = forecastCombat(state, unit, observed, other);
        if (alternative.ok) forecasts.push(alternative.value);
      }
      return [{ enemy, forecasts }];
    });
}
