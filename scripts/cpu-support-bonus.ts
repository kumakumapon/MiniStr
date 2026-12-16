import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { forecastCombat } from '../src/game/combat';
import type { FourArmyCommand, FourArmyObservation } from '../src/game/fourArmyEngine';
import { applyGameCommand } from '../src/game/session';
import { alliedArmies } from '../src/game/smallBattle';
import { samePosition } from '../src/game/terrain';
import type { Unit } from '../src/game/types';
import { unitStats } from '../src/game/units';

export interface SupportTarget {
  claimant: string;
  enemy: string;
}

// Use only visible units. An enemy may attack from its current tile next turn,
// irrespective of whether it moved last turn. Do not predict an enemy move.
export function supportDestinations(o: FourArmyObservation) {
  const claimants = o.units.filter(
    (u) =>
      u.owner === o.viewer &&
      u.position &&
      unitStats[u.kind].capturePower > 0 &&
      o.alive.some((a) => !alliedArmies(o.match, a, o.viewer) && samePosition(o.capitals[a], u.position!) && o.board.terrain[u.position!.y]?.[u.position!.x]?.owner === a),
  );
  if (!claimants.length) return;
  const view = fourArmyPlanningView(o);
  const units = new Map(view.units.map((u) => [u.id, u]));
  const canHit = (a: Unit, b: Unit) => {
    const shot = forecastCombat(view, a, b);
    return shot.ok && shot.value.damageToDefender > 0;
  };
  const threats = claimants.flatMap((c) =>
    view.units.filter((e) => e.owner === 'blue' && canHit({ ...e, hasMoved: false }, units.get(c.id)!)).map((e) => ({ claimant: c.id, enemy: e.id })),
  );
  if (!threats.length) return;
  return (command: FourArmyCommand): SupportTarget[] => {
    if (command.type !== 'move' || claimants.some((c) => c.id === command.unitId)) return [];
    const unit = units.get(command.unitId);
    if (!unit || !o.units.some((u) => u.id === unit.id && u.owner === o.viewer)) return [];
    const moved = { ...unit, position: command.destination, hasMoved: true };
    const possible = threats.filter(({ enemy }) => !canHit(unit, units.get(enemy)!) && canHit(moved, units.get(enemy)!));
    if (!possible.length) return [];
    // Validate the two orders against the observed board. The next CPU choice
    // remains independent and may actually attack a different unit.
    const next = applyGameCommand(view, { type: 'move', unitId: unit.id, destination: command.destination });
    if (!next.ok) return [];
    return possible.filter(({ enemy }) => applyGameCommand(next.value, { type: 'attack', unitId: unit.id, targetId: enemy }).ok);
  };
}
