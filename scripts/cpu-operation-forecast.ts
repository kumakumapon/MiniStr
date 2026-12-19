import { usesDualWeapons } from '../src/game/types';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { forecastCombat } from '../src/game/combat';
import { propertyCaptureProgress, reachablePositions } from '../src/game/commands';
import type { FourArmyObservation } from '../src/game/fourArmyEngine';
import { positionKey } from '../src/game/terrain';
import { unitStats } from '../src/game/units';
import { OperationPlanner, type Plan } from './cpu-operations';

export const forecastModes = ['baseline', 'route', 'stationary', 'damage', 'combined', 'focus'] as const;
type Shot = { unitId: string; from: string; damage: number; moved: boolean };

// Shots are alternatives from the same visible board. Do not move a second
// attacker through a vacated tile or allow two attacks from the same tile.
export function visibleShots(o: FourArmyObservation, id: string) {
  const view = fourArmyPlanningView(o);
  const defender = view.units.find((u) => u.id === id)!;
  const shots: Shot[] = [];
  for (const enemy of view.units) {
    if (enemy.owner !== 'blue' || !enemy.position || !unitStats[enemy.kind].attack) continue;
    const fresh = { ...enemy, hasActed: false, hasMoved: false };
    for (const position of [enemy.position, ...reachablePositions(view, enemy.id)]) {
      const moved = position !== enemy.position;
      if (moved && unitStats[enemy.kind].indirect && !usesDualWeapons(view)) continue;
      const shot = forecastCombat(view, { ...fresh, position, hasMoved: moved }, defender);
      if (shot.ok && shot.value.damageToDefender > 0) shots.push({ unitId: enemy.id, from: positionKey(position), damage: shot.value.damageToDefender, moved });
    }
  }
  shots.sort((a, b) => b.damage - a.damage || Number(a.moved) - Number(b.moved));
  const single = shots[0];
  let pair = single ? [single] : [];
  let best = single?.damage ?? 0;
  for (const a of shots) {
    if (a.damage * 2 <= best) break;
    const b = shots.find((s) => s.unitId !== a.unitId && s.from !== a.from);
    if (b && a.damage + b.damage > best) {
      pair = [a, b];
      best = a.damage + b.damage;
    }
  }
  return { stationary: shots.find((s) => !s.moved), single, pair };
}

// Fix the same target and capturer throughout. A null finish means that
// the modeled shot(s) remove the unit before its next capture action.
export function predictTurn(planner: OperationPlanner, o: FourArmyObservation, plan: Plan, deadline: number) {
  if (plan.delay !== 'spent' || o.round.round >= deadline) return;
  const unit = o.units.find((u) => u.id === plan.unitId && u.owner === o.viewer)!;
  const next = { ...o, round: { ...o.round, round: o.round.round + 1 }, units: o.units.map((u) => (u.id === unit.id ? { ...u, hasActed: false, hasMoved: false } : u)) };
  const route = planner.inspect(next, deadline, plan).plan!;
  const shots = visibleShots(o, unit.id);
  const finish = (base: number, damage = 0) => {
    if (damage >= unit.hp) return null;
    const { power } = propertyCaptureProgress({}, { kind: unit.kind, hp: unit.hp - damage });
    return base - plan.required + Math.ceil(plan.points / power);
  };
  return {
    unitId: unit.id,
    target: plan.target,
    hp: unit.hp,
    delay: route.delay,
    forward: route.forward,
    shots,
    finish: {
      baseline: plan.finish,
      route: route.finish,
      stationary: finish(plan.finish, shots.stationary?.damage),
      damage: finish(plan.finish, shots.single?.damage),
      combined: finish(route.finish, shots.single?.damage),
      focus: finish(
        route.finish,
        shots.pair.reduce((sum, s) => sum + s.damage, 0),
      ),
    },
  };
}

type Prediction = NonNullable<ReturnType<typeof predictTurn>>;
export class TurnForecast {
  private planner = new OperationPlanner();
  private pending = new Map<string, { prediction: Prediction; step: number; round: number }>();
  record(o: FourArmyObservation, plan: Plan | undefined, ending: boolean, step: number, deadline: number) {
    const prior = this.pending.get(o.viewer);
    this.pending.delete(o.viewer);
    const prediction = ending && plan ? predictTurn(this.planner, o, plan, deadline) : undefined;
    if (prediction) this.pending.set(o.viewer, { prediction, step, round: o.round.round });
    if (!prior) return prediction ? { prediction } : undefined;
    const p = prior.prediction;
    const unit = o.units.find((u) => u.id === p.unitId);
    const at = o.capitals[p.target];
    const active = o.alive.includes(p.target) && o.board.terrain[at.y]![at.x]!.owner === p.target;
    const actual = this.planner.inspect(o, deadline, p).plan;
    const status = o.round.round !== prior.round + 1 ? 'skipped' : !active ? 'target-gone' : !unit ? 'lost' : !actual ? 'unknown' : 'observed';
    return { prediction, check: { step: prior.step, status, hp: unit?.hp, finish: actual?.finish, delay: actual?.delay } };
  }
}
