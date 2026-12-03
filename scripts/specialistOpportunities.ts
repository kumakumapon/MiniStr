import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import type { FourArmyObservation } from '../src/game/fourArmyEngine';
import { fourArmyRuleVersion } from '../src/game/fourArmyRules';
import { alliedArmies } from '../src/game/smallBattle';
import { positionKey } from '../src/game/terrain';
import { unitCost, unitStats, unitCategory, unitDefinitions } from '../src/game/units';

export const specialists = ['carrier', 'transportHelicopter', 'longRangeAntiAir'] as const;
export type Specialist = (typeof specialists)[number];
export function specialistOpportunity(view: FourArmyObservation, kind: Specialist) {
  const own = view.units.filter((u) => u.owner === view.viewer);
  const need =
    kind === 'carrier'
      ? own.filter((u) => unitCategory[u.kind] === 'air').length >= 2
      : kind === 'longRangeAntiAir'
        ? view.units.filter((u) => !alliedArmies(view.match, u.owner, view.viewer) && unitCategory[u.kind] === 'air').length >= 2
        : own.some((u) => unitStats[u.kind].capturePower > 0) && !own.some((u) => u.kind === 'landingShip');
  const sites = view.board.terrain.flatMap((row, y) => row.flatMap((t, x) => (t.kind === unitDefinitions[kind].productionTerrain && t.owner === view.viewer ? [{ x, y }] : [])));
  const funded = sites.length > 0 && view.player.gold >= unitCost(kind, fourArmyRuleVersion(view.rules));
  const visible = new Set(view.visible.map(positionKey));
  const orders = funded ? sites.filter((p) => visible.has(positionKey(p))).map((factory) => ({ type: 'produce', actor: view.viewer, kind, factory }) as const) : [];
  const purchase = orders.find((cmd) => isObservedFourArmyCommand(view, cmd));
  return { facility: sites.length > 0, funded, legal: !!purchase, role: !!purchase && need && !own.some((u) => u.kind === kind), purchase };
}
