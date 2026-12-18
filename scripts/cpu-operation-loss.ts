import type { FourArmyCommand, FourArmyObservation, FourArmyState } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { positionKey, samePosition } from '../src/game/terrain';
import { OperationPlanner, type Plan } from './cpu-operations';

type Inspection = ReturnType<OperationPlanner['inspect']>;
type Hit = { step: number; command: string; attacker?: string; before: number; after: number };
type Frame = { step: number; o: FourArmyObservation; plan: Plan; hits: Hit[]; moves: Map<string, { from: { x: number; y: number }; step: number }> };
type Unit = FourArmyObservation['units'][number];

// Retrospective tests only. Keep the visible roster at the later observation,
// reverting positions only for enemies that actually moved in the interval.
function undoMoves(o: FourArmyObservation, frame: Frame) {
  const moved: string[] = [];
  const units = o.units.map((u) => {
    const move = frame.moves.get(u.id);
    if (!move || !u.position || samePosition(u.position, move.from)) return u;
    moved.push(u.id);
    return { ...u, position: move.from };
  });
  const tiles = units.flatMap((u) => (u.position ? [positionKey(u.position)] : []));
  return { moved, board: new Set(tiles).size === tiles.length ? { ...o, units } : undefined };
}

function fresh(u: Unit) {
  return { ...u, hasActed: false, hasMoved: false };
}
function snapshot(plan: Plan | undefined) {
  if (!plan) return;
  const { unitId, target, turns, hp, required, finish, delay } = plan;
  return { unitId, target, turns, hp, required, finish, delay };
}

export function assessChange(planner: OperationPlanner, o: FourArmyObservation, deadline: number, old: Plan, current?: Plan) {
  const previous = planner.inspect(o, deadline, old).plan;
  const change = !current ? 'no-plan' : old.target !== current.target ? (old.unitId === current.unitId ? 'target' : 'both') : old.unitId !== current.unitId ? 'unit' : 'same';
  const status = !o.units.some((u) => u.id === old.unitId)
    ? 'lost'
    : !previous
      ? 'unavailable'
      : change === 'same'
        ? 'kept'
        : previous.finish <= deadline
          ? 'optional'
          : current && current.finish <= deadline
            ? 'restored'
            : 'still-late';
  return { change, status, previous: snapshot(previous), chosen: snapshot(current) };
}

function diagnose(planner: OperationPlanner, o: FourArmyObservation, deadline: number, frame: Frame, current?: Plan) {
  const old = frame.plan;
  const unit = frame.o.units.find((u) => u.id === old.unitId)!;
  const now = o.units.find((u) => u.id === unit.id);
  const fixed = (board: FourArmyObservation) => snapshot(planner.inspect(board, deadline, old).plan);
  const ready = fixed({ ...frame.o, round: o.round, units: frame.o.units.map((u) => (u.id === unit.id ? fresh(u) : u)) });
  const restored = (board: FourArmyObservation) => {
    if (!now && board.units.some((u) => u.position && samePosition(u.position, unit.position!))) return;
    return fixed({ ...board, units: now ? board.units.map((u) => (u.id === unit.id ? { ...u, hp: Math.max(u.hp, unit.hp) } : u)) : [...board.units, fresh(unit)] });
  };
  const { moved, board } = undoMoves(o, frame);
  const change = assessChange(planner, o, deadline, old, current);
  const keepTarget = planner.inspect(o, deadline, { target: old.target }).plan;
  const keepUnit = planner.inspect(o, deadline, { unitId: old.unitId }).plan;
  return {
    previousStep: frame.step,
    before: snapshot(old),
    ready,
    elapsed: o.round.round - frame.o.round.round,
    ...change,
    keepTarget: snapshot(keepTarget),
    keepUnit: snapshot(keepUnit),
    hits: frame.hits,
    moved,
    restoreUnit: restored(o),
    undoMoves: board && fixed(board),
    restoreBoth: board && restored(board),
    conflict: !board,
    extraRounds: current ? current.finish - deadline : undefined,
  };
}

// A phase starts after each elimination, matching DeadlineTracker. The first
// non-feasible observation per army is the same event as firstRisk.
export class OperationLossTracker {
  private prior = new Map<string, Frame>();
  private risk = new Set<string>();
  private planner = new OperationPlanner();
  record(o: FourArmyObservation, inspection: Inspection, command: FourArmyCommand, state: FourArmyState, next: FourArmyState, step: number, deadline: number) {
    const actor = o.viewer,
      previous = this.prior.get(actor),
      current = inspection.plan;
    const first = inspection.reason !== 'feasible' && !this.risk.has(actor);
    if (first) this.risk.add(actor);
    const loss = first && previous && previous.o.round.round !== o.round.round ? diagnose(this.planner, o, deadline, previous, current) : undefined;
    const changed = previous && current && (previous.plan.unitId !== current.unitId || previous.plan.target !== current.target);
    const change = changed && !loss ? assessChange(this.planner, o, deadline, previous.plan, current) : undefined;
    if (current) this.prior.set(actor, { step, o, plan: current, hits: [], moves: new Map() });
    else this.prior.delete(actor);
    for (const frame of this.prior.values()) {
      const id = frame.plan.unitId;
      const before = state.units.find((u) => u.id === id),
        after = next.units.find((u) => u.id === id);
      if (before && (!after || after.hp < before.hp)) {
        frame.hits.push({
          step,
          command: command.type,
          attacker: command.type === 'attack' && command.targetId === id ? command.unitId : undefined,
          before: before.hp,
          after: after?.hp ?? 0,
        });
      }
      if (command.type === 'move' && !alliedArmies(o.match, frame.o.viewer, actor) && !frame.moves.has(command.unitId)) {
        const from = state.units.find((u) => u.id === command.unitId)?.position;
        if (from) frame.moves.set(command.unitId, { from, step });
      }
    }
    if (state.alive.length !== next.alive.length) {
      this.prior.clear();
      this.risk.clear();
    }
    return loss || change;
  }
}
