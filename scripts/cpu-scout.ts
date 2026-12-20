import { rejectedFourArmyCpuOrder } from '../src/ai/fourArmyCpu';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { forecastCombat } from '../src/game/combat';
import { applyFourArmyCommand, observeFourArmy, type FourArmyCommand, type FourArmyState, type FourArmyObservation } from '../src/game/fourArmyEngine';
import type { Position } from '../src/game/types';
import { explainFourArmyDecision, resumeTrace, type ScoredOrder } from './cpu-diagnostics';
import type { Opportunity } from './cpu-interception';
import { selectOperation } from './cpu-operation-trial';
import { OperationPlanner } from './cpu-operations';

function observe(state: FourArmyState, actor: FourArmyCommand['actor']) {
  const r = observeFourArmy(state, actor);
  if (!r.ok) throw Error(r.error);
  return r.value;
}

// No retrospective enemy identifier enters the decision. Estimate stationary
// primary fire only, using the shooter's next turn and current visible HP.
export function entryAdvice(o: FourArmyObservation, unitId: string, destination: Position, deadline: number) {
  const view = fourArmyPlanningView(o);
  const unit = view.units.find((u) => u.id === unitId)!;
  const incoming: string[] = [];
  const current: string[] = [];
  for (const u of view.units) {
    if (u.owner !== 'blue' || u.kind !== 'artillery' || !u.position) continue;
    const gun = { ...u, hasMoved: false, hasActed: false };
    const risk = forecastCombat(view, gun, { ...unit, position: destination }, 0);
    if (risk.ok && risk.value.damageToDefender) incoming.push(u.id);
    const here = forecastCombat(view, gun, unit, 0);
    if (here.ok && here.value.damageToDefender) current.push(u.id);
  }
  const p = new OperationPlanner(true).inspect(o, deadline, { unitId });
  const slack = p.plan ? deadline - p.plan.finish : undefined;
  const reason = !incoming.length ? 'clear' : current.length ? 'exposed' : p.reason !== 'feasible' || !slack ? 'deadline' : 'defer';
  return { incoming, current, slack, reason };
}

// Paired one-turn branches. Re-select all later commands rather than assuming
// that an enemy will attack a tile the capturer never entered.
function follow(state: FourArmyState, initial: FourArmyCommand, unitId: string, deadline: number) {
  const start = state.round.round;
  const r = applyFourArmyCommand(state, initial);
  if (!r.ok) throw Error(r.error);
  state = r.value;
  const planner = new OperationPlanner(true);
  for (let step = 0; step < 12000; step++) {
    const actor = state.round.order[state.round.index]!;
    if (state.outcome.type !== 'ongoing' || !state.alive.includes(initial.actor) || (actor === initial.actor && state.round.round > start)) {
      const hp = state.units.find((u) => u.id === unitId)?.hp ?? 0;
      return { hp, ended: state.outcome.type !== 'ongoing', step };
    }
    const resumed = resumeTrace(state);
    if (resumed) {
      state = resumed.next;
      continue;
    }
    const o = observe(state, actor);
    const ranked: ScoredOrder[] = [];
    const normal = explainFourArmyDecision(o, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v26', false, ranked);
    const c = selectOperation(o, normal.command, ranked, planner, planner.inspect(o, deadline), deadline)?.command ?? normal.command;
    const result = applyFourArmyCommand(state, c);
    const applied = result.ok ? result : applyFourArmyCommand(state, rejectedFourArmyCpuOrder(c));
    if (!applied.ok) throw Error(applied.error);
    state = applied.value;
  }
  throw Error('Scout branch did not reach a turn boundary');
}

export function scoutEntry(frame: Opportunity, deadline: number) {
  const { state, actor, applied: c } = frame;
  if (c.type !== 'move') return;
  const before = observe(state, actor);
  const actual = entryAdvice(before, c.unitId, c.destination, deadline);
  const remaining = before.extensions?.recon.remaining ?? 0;
  let branch = state;
  // Isolated sensitivity test only. If exhausted, assume one charge had
  // been saved. Do not change the logged match or grant the CPU knowledge.
  const centers = before.extensions?.recon.centers ?? [];
  const covered = centers.some((p) => p.x === c.destination.x && p.y === c.destination.y);
  const scanNeeded = !covered && centers.length < 2;
  if (scanNeeded && !remaining && state.extensions) {
    const ext = state.extensions;
    branch = { ...state, extensions: { ...ext, recon: { ...ext.recon, [actor]: { ...ext.recon[actor], remaining: 1 } } } };
  }
  const scan = scanNeeded ? applyFourArmyCommand(branch, { type: 'recon', actor, center: c.destination }) : { ok: true as const, value: state };
  if (!scan.ok) throw Error(scan.error);
  const after = entryAdvice(observe(scan.value, actor), c.unitId, c.destination, deadline);
  const wait = { type: 'wait', actor, unitId: c.unitId } as const;
  const pair = (base: FourArmyState) => ({
    advance: follow(base, c, c.unitId, deadline),
    defer: follow(base, wait, c.unitId, deadline),
  });
  const mode = covered ? 'covered' : !scanNeeded ? 'spentThisTurn' : remaining ? 'available' : 'saved';
  const existing = actual.reason === 'defer' ? pair(state) : undefined;
  const compare = scanNeeded ? (after.reason === 'defer' ? pair(scan.value) : undefined) : existing;
  return { remaining, mode, actual, after, existing, compare };
}
