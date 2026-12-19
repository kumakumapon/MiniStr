import { isDeepStrictEqual } from 'node:util';
import type { FourArmyCommand, FourArmyObservation } from '../src/game/fourArmyEngine';
import type { ScoredOrder } from './cpu-diagnostics';
import { FactoryTrial } from './cpu-factory-trial';
import { OpeningTrial } from './cpu-opening-trial';
import type { OperationPlanner, Plan } from './cpu-operations';

export const retentionTurns = 3;
type Assignment = Pick<Plan, 'unitId' | 'target'> & { round: number };
type Inspection = ReturnType<OperationPlanner['inspect']>;
type Opening = ReturnType<OpeningTrial['select']>;

// Keep one independent assignment per army. The interval starts on the
// next own turn, after the worker actually starts capturing the factory.
export class Retention {
  private active = new Map<FourArmyObservation['viewer'], Assignment>();
  private pending?: Assignment;
  private readonly reference = new OpeningTrial('protect');
  private readonly keep = new FactoryTrial('keep');
  private original?: FourArmyCommand;
  first?: { step: number; previous: FourArmyCommand };

  inspect(o: FourArmyObservation, normal: FourArmyCommand, ranked: ScoredOrder[], planner: OperationPlanner, base: Inspection, deadline: number) {
    // Before divergence only, both trials have the same history. Run the
    // unmodified selector on that observation to check the first difference.
    if (!this.first) {
      const keep = this.keep.select(o, normal, ranked, planner, base, deadline);
      const order = keep.change?.command ?? normal;
      this.original = this.reference.select(o, order, ranked, planner, base, deadline).command ?? order;
    }
    const assignment = this.active.get(o.viewer);
    if (!assignment || o.round.round === assignment.round) return { inspection: base };
    const fixed = planner.inspect(o, deadline, assignment);
    const reason = o.round.round - assignment.round > retentionTurns ? 'expired' : !o.units.some((u) => u.id === assignment.unitId && u.position) ? 'unavailable' : fixed.reason;
    if (reason !== 'feasible') {
      this.active.delete(o.viewer);
      return { inspection: base, retention: { ...assignment, reason } };
    }
    return { inspection: fixed, retention: { ...assignment, reason, overrode: base.plan?.target !== assignment.target || base.plan?.unitId !== assignment.unitId } };
  }

  record(o: FourArmyObservation, opening: Opening, command: FourArmyCommand, step: number, accepted: boolean) {
    if (!this.first && this.original && !isDeepStrictEqual(command, this.original)) this.first = { step, previous: this.original };
    const pair = opening.opening;
    if (pair && !pair.protectedShot) this.pending = { round: o.round.round, unitId: pair.advance.unitId, target: pair.target };
    if (opening.cancelled) this.pending = undefined;
    if (opening.stage !== 3) return;
    const role = this.pending;
    this.pending = undefined;
    if (!accepted || !role || this.active.has(o.viewer)) return;
    this.active.set(o.viewer, role);
    return role;
  }
}
