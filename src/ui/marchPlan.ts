import { crossingDistances } from '../ai/crossing';
import { movementCosts } from '../game/commands';
import { deploymentStepAvailable } from '../game/deploymentStep';
import { positionKey, samePosition } from '../game/terrain';
import { isDeployedUnit, type Position } from '../game/types';
import type { PlanningSnapshot } from './fieldPlan';

export interface MarchSuggestion {
  status: 'ready' | 'aboard' | 'spent' | 'blocked' | 'fuel' | 'unreachable' | 'arrived' | 'missing';
  next?: Position;
}

function ownUnit({ state, own }: PlanningSnapshot, id: string) {
  return own.has(id) ? state.units.find((unit) => unit.id === id && unit.hp > 0) : undefined;
}

/** Per-army destinations only. Recompute each suggestion against the viewer's
 * current observation, never retain contacts or dispatch a movement order. */
export class MarchPlan {
  private readonly goals = new Map<string, Position>();

  get destinations(): ReadonlyMap<string, Position> {
    return this.goals;
  }

  reserve(snapshot: PlanningSnapshot, id: string, target: Position): boolean {
    const unit = ownUnit(snapshot, id);
    if (!unit || !isDeployedUnit(unit) || samePosition(unit.position, target)) return false;
    if (!crossingDistances(snapshot.state, unit.kind, [target]).has(positionKey(unit.position))) return false;
    this.goals.set(id, { x: target.x, y: target.y });
    return true;
  }

  restore(entries: [string, Position][]) {
    this.goals.clear();
    for (const [id, p] of entries) this.goals.set(id, { ...p });
  }

  cancel(id: string) {
    this.goals.delete(id);
  }

  sync(snapshot: PlanningSnapshot) {
    for (const [id, goal] of this.goals) {
      const unit = ownUnit(snapshot, id);
      if (!unit || (unit.position && samePosition(unit.position, goal))) this.cancel(id);
    }
  }

  suggest(snapshot: PlanningSnapshot, id: string): MarchSuggestion {
    const unit = ownUnit(snapshot, id);
    const target = this.goals.get(id);
    if (!unit || !target) return { status: 'missing' };
    if (!isDeployedUnit(unit)) return { status: 'aboard' };
    if (samePosition(unit.position, target)) return { status: 'arrived' };
    const { state } = snapshot;
    if ((unit.hasMoved || unit.hasActed) && !deploymentStepAvailable(state, unit)) return { status: 'spent' };
    if (unit.fuel === 0) return { status: 'fuel' };

    // Approach a contested destination, but never route through a known unit.
    // Tiles the player can actually enter this turn come from the rules engine.
    const traffic = new Map<string, number>();
    for (const u of state.units) if (u.id !== id && isDeployedUnit(u) && !samePosition(u.position, target)) traffic.set(positionKey(u.position), Infinity);
    const route = crossingDistances(state, unit.kind, [target], Infinity, traffic);
    const origin = positionKey(unit.position);
    const start = route.get(origin);
    if (start === undefined) return { status: crossingDistances(state, unit.kind, [target]).has(origin) ? 'blocked' : 'unreachable' };

    // Among equally cheap routes, advance as far as fuel, zone of control
    // and the current movement allowance permit.
    let bestCost = Infinity;
    let bestRemaining = start;
    let next: Position | undefined;
    for (const [key, spent] of movementCosts(state, id)) {
      const remaining = route.get(key);
      if (remaining === undefined || remaining >= start) continue;
      const total = spent + remaining;
      if (total > bestCost || (total === bestCost && remaining >= bestRemaining)) continue;
      bestCost = total;
      bestRemaining = remaining;
      const [x, y] = key.split(',').map(Number);
      next = { x: x!, y: y! };
    }
    return next ? { status: 'ready', next } : { status: 'blocked' };
  }
}
