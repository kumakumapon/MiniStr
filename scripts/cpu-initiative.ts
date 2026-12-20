import { observeFourArmy, type FourArmyState, type FourArmyCommand, type FourArmyObservation } from '../src/game/fourArmyEngine';
import { positionKey } from '../src/game/terrain';
import { OperationPlanner } from './cpu-operations';
import { shots } from './cpu-opening-trial';

function view(state: FourArmyState, actor: FourArmyObservation['viewer']) {
  const r = observeFourArmy(state, actor);
  if (!r.ok) throw Error(r.error);
  return r.value;
}

function opening(o: FourArmyObservation, planner: OperationPlanner, deadline: number, step: number) {
  const { plan, reason } = planner.inspect(o, deadline);
  if (!plan?.turns || reason !== 'feasible' || !plan.forward.length) return;
  const { unitId, target, forward } = plan;
  return { start: step, actor: o.viewer, round: o.round.round, unitId, target, forward, shots: [...shots(o, unitId)] };
}
type Start = NonNullable<ReturnType<typeof opening>>;

// Compare the same unit and HQ even when normal planning has changed its mind.
// Only the post-match classification of removed targets uses hidden state.
export function lostOptions(start: Start, o: FourArmyObservation, forward: string[], targets: Set<string>, state: FourArmyState) {
  const lost = start.forward.filter((k) => !forward.includes(k));
  const occupied = lost.flatMap((tile) => {
    const blocker = o.units.find((u) => u.owner === o.viewer && u.position && positionKey(u.position) === tile);
    return blocker ? [{ tile, unitId: blocker.id }] : [];
  });
  const removed = start.shots
    .filter((id) => !targets.has(id))
    .map((id) => ({
      id,
      reason: !state.units.some((u) => u.id === id) ? 'gone' : !o.units.some((u) => u.id === id) ? 'unseen' : 'no-shot',
    }));
  return { lost, occupied, removed };
}

export class InitiativeReview {
  private planner = new OperationPlanner();
  private key = '';
  private original = new Map<string, string>();
  private start?: Start;
  private inspect(state: FourArmyState, c: FourArmyCommand, deadline: number, step: number) {
    if (c.type === 'resume') return;
    const key = c.actor + '/' + state.round.round;
    if (this.key !== key) {
      this.key = key;
      const o = view(state, c.actor);
      this.original.clear();
      for (const u of o.units) if (u.owner === o.viewer && u.position) this.original.set(u.id, positionKey(u.position));
      this.start = opening(o, this.planner, deadline, step);
    }
    const start = this.start;
    if (!start) return;
    const selected = 'unitId' in c && c.unitId === start.unitId;
    if (!selected && c.type !== 'endTurn' && state.units.some((u) => u.id === start.unitId && u.position && !u.hasMoved && !u.hasActed)) return;
    this.start = undefined;
    const o = view(state, c.actor);
    const u = o.units.find((v) => v.id === start.unitId);
    const end = { ...start, step, action: c.type };
    if (!u?.position || u.hasMoved || u.hasActed) return { ...end, reason: 'unavailable' };
    const plan = this.planner.inspect(o, deadline, start).plan;
    if (!plan) return { ...end, reason: 'no-plan' };
    const targets = shots(o, u.id);
    const changes = lostOptions(start, o, plan.forward, targets, state);
    // An occupancy probe, not a playable branch. Hold visibility and every
    // other position fixed, removing one newly arrived ally at a time.
    const blockedShots = changes.removed.filter((t) => t.reason === 'no-shot');
    const restored = [];
    for (const ally of o.units) {
      if (ally.owner !== o.viewer || !ally.position || ally.id === start.unitId || this.original.get(ally.id) === positionKey(ally.position)) continue;
      const tile = positionKey(ally.position);
      if (!changes.lost.includes(tile) && !blockedShots.length) continue;
      const without = { ...o, units: o.units.filter((v) => v !== ally) };
      const route = changes.lost.includes(tile) && !!this.planner.inspect(without, deadline, start).plan?.forward.includes(tile);
      const available = blockedShots.length ? shots(without, u.id) : new Set<string>();
      const attack = blockedShots.filter((t) => available.has(t.id)).map((t) => t.id);
      if (route || attack.length) restored.push({ unitId: ally.id, tile, route, attack });
    }
    return { ...end, reason: 'observed', remaining: plan.forward, targets: [...targets], ...changes, restored };
  }
  readonly turns: NonNullable<ReturnType<InitiativeReview['inspect']>>[] = [];
  record(state: FourArmyState, c: FourArmyCommand, deadline: number, step: number) {
    const turn = this.inspect(state, c, deadline, step);
    if (turn) this.turns.push(turn);
  }
}
