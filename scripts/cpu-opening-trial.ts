import { isDeepStrictEqual } from 'node:util';
import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { forecastCombat } from '../src/game/combat';
import { moveUnit, propertyCaptureProgress, reachablePositionsForPlayer } from '../src/game/commands';
import type { FourArmyCommand, FourArmyObservation } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { manhattanDistance, positionKey, samePosition } from '../src/game/terrain';
import type { Position } from '../src/game/types';
import { unitStats } from '../src/game/units';
import type { ScoredOrder } from './cpu-diagnostics';
import type { OperationPlanner } from './cpu-operations';

export const openingModes = ['protect', 'push'] as const;
type Move = Extract<FourArmyCommand, { type: 'move' }>;
type Inspection = ReturnType<OperationPlanner['inspect']>;

// A shot is an option, not a prediction of what the normal CPU would do.
export function shots(o: FourArmyObservation, id: string, only?: Position) {
  const view = fourArmyPlanningView(o);
  const unit = view.units.find((u) => u.id === id)!;
  const targets = new Set<string>();
  for (const p of only ? [only] : [unit.position!, ...reachablePositionsForPlayer(view, id, 'red')]) {
    const shooter = samePosition(p, unit.position!) ? unit : { ...unit, position: p, hasMoved: true };
    for (const enemy of view.units) {
      if (enemy.owner !== 'blue' || !enemy.position || targets.has(enemy.id)) continue;
      const forecast = forecastCombat(view, shooter, enemy);
      if (forecast.ok && forecast.value.damageToDefender > 0) targets.add(enemy.id);
    }
  }
  return targets;
}

// Keep the current planned capturer headed for the HQ and send a second
// capturer to a nearby factory. Project only observed units and terrain.
export function chooseOpening(o: FourArmyObservation, ranked: ScoredOrder[], planner: OperationPlanner, inspection: Inspection, deadline: number) {
  const plan = inspection.plan;
  if (!plan?.turns || inspection.reason !== 'feasible' || !plan.forward.length) return;
  const view = fourArmyPlanningView(o);
  if (view.units.some((u) => u.owner === 'blue' && u.position && samePosition(u.position, o.capitals[o.viewer]) && unitStats[u.kind].capturePower)) return;
  const ready = o.units.filter(
    (u) =>
      u.owner === o.viewer &&
      u.position &&
      !u.hasMoved &&
      !u.hasActed &&
      unitStats[u.kind].capturePower &&
      !isObservedFourArmyCommand(o, { actor: o.viewer, type: 'capture', unitId: u.id }),
  );
  const leader = ready.find((u) => u.id === plan.unitId);
  if (!leader || ready.length < 2) return;
  const moves = ranked.map((r) => r.command).filter((c): c is Move => c.type === 'move');
  const forward = moves.filter((c) => c.unitId === leader.id && plan.forward.includes(positionKey(c.destination)));
  for (const factory of moves) {
    const worker = ready.find((u) => u.id === factory.unitId);
    if (!worker || worker === leader) continue;
    const p = factory.destination,
      t = o.board.terrain[p.y]![p.x]!;
    if (t.kind !== 'factory' || (t.owner && alliedArmies(o.match, o.viewer, t.owner)) || manhattanDistance(leader.position!, p) > unitStats[leader.kind].movement) continue;
    const { before, power } = propertyCaptureProgress({}, worker);
    if (o.round.round + Math.ceil(before / power) - 1 > deadline) continue;
    for (const advance of forward) {
      if (samePosition(advance.destination, p)) continue;
      const a = moveUnit(view, leader.id, advance.destination);
      if (!a.ok) continue;
      const b = moveUnit(a.value, worker.id, p);
      if (!b.ok) continue;
      const units = o.units.map((u) => {
        if (u !== leader && u !== worker) return u;
        const moved = b.value.units.find((v) => v.id === u.id)!;
        return { ...u, position: moved.position, fuel: moved.fuel, hasMoved: true };
      });
      const projected = planner.inspect({ ...o, units }, deadline, plan);
      if (projected.reason !== 'feasible' || projected.plan?.nextBlocked) continue;
      const remaining = shots(o, leader.id, advance.destination);
      const lost = [...shots(o, leader.id)].filter((id) => !remaining.has(id));
      const workerShots = [...shots(o, worker.id)];
      return { advance, factory, target: plan.target, lost, workerShots };
    }
  }
}

export class OpeningTrial {
  private turn = '';
  private queue: FourArmyCommand[] = [];
  constructor(readonly mode: (typeof openingModes)[number]) {}
  select(o: FourArmyObservation, normal: FourArmyCommand, ranked: ScoredOrder[], planner: OperationPlanner, inspection: Inspection, deadline: number) {
    const key = o.viewer + '/' + o.round.round;
    let opening;
    if (this.turn !== key) {
      this.turn = key;
      this.queue = [];
      const pair = chooseOpening(o, ranked, planner, inspection, deadline);
      if (pair) {
        const protectedShot = this.mode === 'protect' && !!(pair.lost.length || pair.workerShots.length);
        opening = { ...pair, protectedShot };
        if (!protectedShot) this.queue = [pair.advance, pair.factory, { actor: o.viewer, type: 'capture', unitId: pair.factory.unitId }];
      }
    }
    const command = this.queue[0];
    if (!command) return { opening };
    // Leave unrelated actions (including recon) in their original order until
    // the first assigned unit is selected. Then run the pair consecutively.
    if (this.queue.length === 3 && normal.type !== 'endTurn' && (!('unitId' in normal) || !this.queue.some((c) => 'unitId' in c && c.unitId === normal.unitId))) return { opening };
    if (!isObservedFourArmyCommand(o, command)) {
      this.queue = [];
      return { opening, cancelled: true };
    }
    const stage = 4 - this.queue.length;
    this.queue.shift();
    return { opening, stage, command, previous: isDeepStrictEqual(command, normal) ? undefined : normal };
  }
}
