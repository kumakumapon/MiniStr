import { unitStats } from '../src/game/units';
import { applyFourArmyCommand, type FourArmyState, type FourArmyObservation, type FourArmyCommand } from '../src/game/fourArmyEngine';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { moveUnit } from '../src/game/commands';
import { positionKey, samePosition } from '../src/game/terrain';
import { shots } from './cpu-opening-trial';
import type { OperationPlanner, Plan } from './cpu-operations';

type Move = Extract<FourArmyCommand, { type: 'move' }>;

// The trial removes the cutoff only at the command that triggered scoring.
export function withoutCutoff(state: FourArmyState): FourArmyState {
  if (state.match?.participants.length !== 2 || state.match.roundLimit !== 20 || state.round.round !== 20) throw Error('Expected the last round of a duel');
  const match = { ...state.match, ending: 'unlimited' as const };
  delete match.roundLimit;
  return { ...state, match };
}
function projected(o: FourArmyObservation, c: Move) {
  const result = moveUnit(fourArmyPlanningView(o), c.unitId, c.destination);
  if (!result.ok) return;
  const u = result.value.units.find((v) => v.id === c.unitId);
  if (!u?.position || !samePosition(u.position, c.destination)) return;
  return { ...o, units: o.units.map((v) => (v.id === u.id ? { ...v, position: u.position, fuel: u.fuel, hasMoved: true } : v)) };
}
export function losesLastShot(o: FourArmyObservation, original: Move, advance: Move) {
  if (!shots(o, original.unitId).size) return false;
  const after = projected(o, advance);
  return !after || !shots(after, original.unitId).size;
}
export function securesEntry(o: FourArmyObservation, c: Move, planner: OperationPlanner, plan: Plan, deadline: number) {
  const after = projected(o, c);
  if (!after) return false;
  const hq = o.capitals[plan.target];
  if (samePosition(c.destination, hq)) return plan.finish <= deadline;
  const next = { ...after, round: { ...o.round, round: o.round.round + 1 }, units: after.units.map((u) => (u.id === c.unitId ? { ...u, hasMoved: false, hasActed: false } : u)) };
  const advance = planner.inspect(next, deadline, plan);
  if (!advance.plan?.forward.includes(positionKey(hq)) || advance.plan.finish > deadline) return false;
  const waiting = planner.inspect({ ...o, round: next.round }, deadline, plan);
  return !waiting.plan || advance.plan.finish < waiting.plan.finish;
}

// Run only after selection. Verify that the unchosen move would actually
// reach the HQ, including in fog, without changing later orders.
export function missedEntry(state: FourArmyState, o: FourArmyObservation, c: FourArmyCommand, planner: OperationPlanner, deadline: number) {
  if (c.type !== 'move' && c.type !== 'attack' && c.type !== 'capture' && c.type !== 'wait') return;
  const unit = o.units.find((u) => u.id === c.unitId);
  if (!unit?.position || unit.hasMoved || !unitStats[unit.kind].capturePower) return;
  const { plan } = planner.inspect(o, deadline, { unitId: c.unitId });
  if (!plan || plan.turns !== 1) return;
  const destination = o.capitals[plan.target];
  if (!plan.forward.includes(positionKey(destination)) || (c.type === 'move' && samePosition(destination, c.destination))) return;
  const probe = applyFourArmyCommand(state, { type: 'move', actor: c.actor, unitId: c.unitId, destination });
  const at = probe.ok ? probe.value.units.find((u) => u.id === c.unitId)?.position : undefined;
  if (!at || !samePosition(at, destination) || !probe.ok || !applyFourArmyCommand(probe.value, { type: 'capture', actor: c.actor, unitId: c.unitId }).ok) return;
  return { finish: plan.finish, here: o.board.terrain[unit.position.y]![unit.position.x]!.kind };
}

// Use the observation alone for the decision. The separate missedEntry
// probe may verify an opportunity but must never authorize this move.
export function preferCapital(o: FourArmyObservation, c: FourArmyCommand, planner: OperationPlanner, deadline: number): FourArmyCommand {
  if (c.type !== 'capture') return c;
  const u = o.units.find((v) => v.id === c.unitId);
  if (!u?.position || u.hasMoved || o.board.terrain[u.position.y]![u.position.x]!.kind !== 'city') return c;
  const { plan } = planner.inspect(o, deadline, { unitId: u.id });
  if (!plan || plan.turns !== 1 || plan.finish > deadline) return c;
  const destination = o.capitals[plan.target];
  return plan.forward.includes(positionKey(destination)) ? { actor: c.actor, type: 'move', unitId: u.id, destination } : c;
}
