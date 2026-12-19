import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { moveUnit } from '../src/game/commands';
import type { FourArmyCommand, FourArmyObservation } from '../src/game/fourArmyEngine';
import { positionKey, samePosition } from '../src/game/terrain';
import { unitStats } from '../src/game/units';
import type { ScoredOrder } from './cpu-diagnostics';
import type { OperationPlanner } from './cpu-operations';

export const operationModes = ['plan', 'route'] as const;

// Keep the normal actor, unit and action order. Never displace combat or
// production, and leave home defence to v26 while an invader is on our HQ.
export function selectOperation(
  o: FourArmyObservation,
  normal: FourArmyCommand,
  ranked: ScoredOrder[],
  planner: OperationPlanner,
  inspection: ReturnType<OperationPlanner['inspect']>,
  deadline: number,
) {
  const plan = inspection.plan;
  if (!plan || inspection.reason !== 'feasible' || (normal.type !== 'move' && normal.type !== 'wait') || normal.unitId !== plan.unitId) return;
  const view = fourArmyPlanningView(o);
  if (view.units.some((u) => u.owner === 'blue' && u.position && samePosition(u.position, o.capitals[o.viewer]) && unitStats[u.kind].capturePower > 0)) return;
  let blocked = 0;
  for (const [index, { command }] of ranked.entries()) {
    if ((command.type !== 'move' && command.type !== 'capture') || command.unitId !== plan.unitId) continue;
    if (command.type === 'capture' ? plan.turns !== 0 : !plan.forward.includes(positionKey(command.destination))) continue;
    if (!isObservedFourArmyCommand(o, command)) continue;
    // Project only this move. Keep all other visible pieces in place.
    if (planner.predictRoute && command.type === 'move' && plan.turns > 1) {
      const moved = moveUnit(view, plan.unitId, command.destination);
      if (!moved.ok) continue;
      const after = moved.value.units.find((u) => u.id === plan.unitId)!;
      const units = o.units.map((u) => (u.id === plan.unitId ? { ...u, position: after.position, fuel: after.fuel, hasMoved: true } : u));
      const next = planner.inspect({ ...o, units }, deadline, plan).plan;
      if (!next || next.nextBlocked || next.finish > deadline) {
        blocked++;
        continue;
      }
    }
    if (command === normal) return;
    return { command, originalCommand: normal, operationChoice: { rank: index + 1, blocked } };
  }
}

// Diagnostic controls only. Site ownership rotates independently of turn order.
export const operationScopes = ['site4', 'others', 'skip-site4-r2'] as const;
export function appliesToSite(scope: unknown, isFourth: boolean, round: number) {
  switch (scope) {
    case undefined:
      return true;
    case 'site4':
      return isFourth;
    case 'others':
      return !isFourth;
    case 'skip-site4-r2':
      return !isFourth || round !== 2;
    default:
      throw Error('Invalid operation scope');
  }
}
