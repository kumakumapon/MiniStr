import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { fourArmyCpuOrder } from '../src/ai/fourArmyCpuOrder';
import { movementCosts, propertyCaptureProgress } from '../src/game/commands';
import { forecastCombat } from '../src/game/combat';
import type { FourArmyCommand, FourArmyObservation, FourArmyState } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { positionKey, samePosition } from '../src/game/terrain';
import { unitStats } from '../src/game/units';
import { restriction, walkingTurns } from './cpu-approach';
import { occupancyCause } from './cpu-deadline';

type Army = FourArmyObservation['viewer'];
export type Plan = {
  target: Army;
  unitId: string;
  hp: number;
  turns: number;
  required: number;
  points: number;
  assumed: boolean;
  earliest: number;
  arrival: number;
  finish: number;
  delay: string;
  forward: string[];
  nextBlocked?: true;
  attack?: { unitId: string; damage: number; finish: number | null };
};
type Episode = { actor: Army; target: Army; unitId: string; start: number; stop?: number; end?: string };
type Opening = { actor: Army; unitId: string; target: Army; step: number; by: string; tiles: string[]; stop?: number; end?: string };

// Keep this cache local to a match. No decisions or real-board outcomes are inputs.
export class OperationPlanner {
  constructor(readonly predictRoute = false) {}
  private cache = new Map<string, Map<string, number>>();
  advances(o: FourArmyObservation, plan: Pick<Plan, 'unitId' | 'target'>) {
    const view = fourArmyPlanningView(o);
    const u = view.units.find((v) => v.id === plan.unitId);
    if (!u?.position || u.hasActed || u.hasMoved) return [];
    const turns = this.cache.get(JSON.stringify([u.kind, o.capitals[plan.target], view.bridges]));
    if (!turns) return [];
    const before = turns.get(positionKey(u.position));
    if (!before) return [];
    return [...movementCosts(view, u.id).keys()].filter((k) => (turns.get(k) ?? Infinity) < before);
  }
  inspect(o: FourArmyObservation, deadline: number, fixed?: Partial<Pick<Plan, 'unitId' | 'target'>>) {
    const round = o.round.round,
      view = fourArmyPlanningView(o);
    const targets = o.alive.filter((a) => {
      if (fixed?.target && fixed.target !== a) return false;
      const p = o.capitals[a];
      return !alliedArmies(o.match, o.viewer, a) && o.board.terrain[p.y]![p.x]!.owner === a;
    });
    const plans: Plan[] = [];
    const own = new Set(o.units.filter((u) => u.owner === o.viewer && unitStats[u.kind].capturePower > 0).map((u) => u.id));
    for (const u of view.units) {
      if (!own.has(u.id) || !u.position || (fixed?.unitId && fixed.unitId !== u.id)) continue;
      const ready = !u.hasMoved && !u.hasActed;
      const reachable = ready ? [...movementCosts(view, u.id).keys()] : [];
      const refreshed =
        !ready && this.predictRoute
          ? [...movementCosts({ ...view, turn: round + 1, units: view.units.map((v) => (v === u ? { ...v, hasMoved: false, hasActed: false } : v)) }, u.id).keys()]
          : undefined;
      for (const target of targets) {
        const at = o.capitals[target];
        const key = JSON.stringify([u.kind, at, view.bridges]);
        let distance = this.cache.get(key);
        if (!distance) {
          distance = walkingTurns(view, u, [at]);
          this.cache.set(key, distance);
        }
        const turns = distance.get(positionKey(u.position));
        if (turns === undefined) continue;
        // Only the current occupant can keep partial progress when capturing.
        const assumed = !o.visible.some((p) => samePosition(p, at));
        const { before: points, power } = propertyCaptureProgress(turns || assumed ? {} : o.board.terrain[at.y]![at.x]!, u);
        const required = Math.ceil(points / power);
        const forward = reachable.filter((k) => (distance.get(k) ?? Infinity) < turns);
        const delay = u.hasActed || (turns > 0 && u.hasMoved) ? 'spent' : turns && !forward.length ? 'blocked' : 'none';
        const nextBlocked = turns > 0 && refreshed !== undefined && !refreshed.some((k) => (distance.get(k) ?? Infinity) < turns);
        // A spent unit waits one turn. If it still has no advance on
        // refresh, charge one additional turn, never a permanent blockage.
        const wait = Number(delay !== 'none') + Number(nextBlocked);
        const arrival = round + Math.max(turns - 1, 0) + (turns ? wait : 0);
        const earliest = round + Math.max(turns - 1, 0) + required - 1;
        const finish = earliest + wait;
        plans.push({
          ...(nextBlocked && { nextBlocked: true as const }),
          target,
          unitId: u.id,
          hp: u.hp,
          turns,
          points,
          assumed,
          required,
          earliest,
          arrival,
          finish,
          delay,
          forward,
        });
      }
    }
    const order = fourArmyCpuOrder(o);
    const key = (p: Plan) => order.key({ actor: o.viewer, type: 'move', unitId: p.unitId, destination: o.capitals[p.target] });
    plans.sort(
      (a, b) =>
        Number(a.finish > deadline) - Number(b.finish > deadline) ||
        Number(b.points < 20) - Number(a.points < 20) ||
        a.finish - b.finish ||
        a.turns - b.turns ||
        key(a).localeCompare(key(b), 'en'),
    );
    const plan = plans[0];
    if (!plan) return { reason: !targets.length ? 'no-target' : !own.size ? 'no-capturer' : 'unknown-route' };
    const u = view.units.find((v) => v.id === plan.unitId)!;
    const at = o.capitals[plan.target];
    if (plan.delay === 'blocked') {
      const distances = this.cache.get(JSON.stringify([u.kind, at, view.bridges]))!;
      const closer = (p: typeof at) => (distances.get(positionKey(p)) ?? Infinity) < plan.turns;
      const reason = restriction(view, u, closer);
      plan.delay = reason === 'occupancy' ? occupancyCause(view, u, closer) : reason;
    }
    // Sensitivity to one visible stationary shot after the first capture action.
    if (plan.turns <= 1 && plan.arrival === round && plan.required > 1 && !u.hasActed) {
      for (const enemy of view.units) {
        if (enemy.owner !== 'blue' || !enemy.position) continue;
        const shot = forecastCombat(view, { ...enemy, hasMoved: false, hasActed: false }, { ...u, position: at });
        if (!shot.ok || shot.value.damageToDefender <= (plan.attack?.damage ?? 0)) continue;
        const damage = shot.value.damageToDefender;
        const { remaining } = propertyCaptureProgress({ capturePoints: plan.points }, u);
        const { power } = propertyCaptureProgress({}, { ...u, hp: Math.max(0, u.hp - damage) });
        plan.attack = { unitId: enemy.id, damage, finish: power ? round + Math.ceil(remaining / power) : null };
      }
    }
    const earliest = Math.min(...plans.map((p) => p.earliest));
    return { plan, earliest, reason: earliest > deadline ? 'too-late' : plan.finish > deadline ? 'delay' : 'feasible' };
  }
}

// Post-command evidence is kept outside OperationPlanner. Never feed this
// tracker back into planning, candidate generation or command application.
export class OperationTracker {
  readonly planner: OperationPlanner;
  constructor(predictRoute = false) {
    this.planner = new OperationPlanner(predictRoute);
  }
  private active = new Map<Army, Episode>();
  private episodes: Episode[] = [];
  private openings: Opening[] = [];
  private pending: Opening[] = [];
  private previous?: { step: number; actor: Army; plan: Plan; by: string };
  record(o: FourArmyObservation, inspection: ReturnType<OperationPlanner['inspect']>, command: FourArmyCommand, next: FourArmyState, step: number) {
    const actor = o.viewer,
      plan = inspection.plan;
    const old = this.active.get(actor);
    if (old && (old.unitId !== plan?.unitId || old.target !== plan.target)) {
      old.end = !plan ? inspection.reason : old.target !== plan.target ? 'retargeted' : 'reassigned';
      old.stop = step - 1;
      this.active.delete(actor);
    }
    if (plan && !this.active.has(actor)) {
      const episode = { actor, unitId: plan.unitId, target: plan.target, start: step };
      this.episodes.push(episode);
      this.active.set(actor, episode);
    }
    const previous = this.previous;
    if (previous && previous.actor === actor && previous.step + 1 === step) {
      const tiles = this.planner.advances(o, previous.plan);
      if (tiles.length) {
        const opening = { actor, target: previous.plan.target, unitId: previous.plan.unitId, step: previous.step, by: previous.by, tiles };
        this.openings.push(opening);
        this.pending.push(opening);
      }
    }
    this.previous =
      plan && plan.turns > 0 && !plan.forward.length && plan.delay !== 'spent' && command.type === 'move' && command.unitId !== plan.unitId
        ? { step, actor, plan, by: command.unitId }
        : undefined;
    const mover = command.type === 'move' ? next.units.find((u) => u.id === command.unitId)?.position : undefined;
    this.pending = this.pending.filter((event) => {
      if (actor !== event.actor) event.end = 'unused';
      else if (!this.planner.advances(o, event).length) event.end = 'reblocked';
      else if (command.type === 'endTurn') event.end = 'unused';
      else if (mover && event.tiles.includes(positionKey(mover))) event.end = command.type === 'move' && command.unitId === event.unitId ? 'used' : 'other';
      else if ('unitId' in command && command.unitId === event.unitId) event.end = 'unused';

      if (!event.end) return true;
      event.stop = step;
      return false;
    });
    const start = this.active.get(actor)?.start;
    for (const [army, e] of this.active) {
      const at = o.capitals[e.target];
      if (!next.alive.includes(e.target) || next.board.terrain[at.y]![at.x]!.owner !== e.target) {
        e.end = command.type === 'capture' && command.unitId === e.unitId && next.board.terrain[at.y]![at.x]!.owner === army ? 'completed' : 'target-gone';
      } else if (!next.alive.includes(army)) e.end = 'eliminated';
      else if (!next.units.some((u) => u.id === e.unitId)) e.end = 'lost';
      if (e.end) {
        e.stop = step;
        this.active.delete(army);
      }
    }
    let action: string | undefined;
    if (plan && 'unitId' in command && command.unitId === plan.unitId) {
      if (mover) action = plan.forward.includes(positionKey(mover)) ? 'advanced' : 'other-move';
      else if (command.type === 'capture') action = plan.turns === 0 ? 'capture-target' : 'capture-other';
      else action = command.type;
    }
    return { ...inspection, start, action };
  }
  report(step: number, result: string) {
    const close = <T extends { end?: string }>(event: T) => (event.end ? event : { ...event, stop: step, end: result });
    return { episodes: this.episodes.map(close), openings: this.openings.map(close) };
  }
}
