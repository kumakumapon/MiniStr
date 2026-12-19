import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import type { FourArmyCommand, FourArmyObservation } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { positionKey } from '../src/game/terrain';
import { unitStats } from '../src/game/units';
import type { ScoredOrder } from './cpu-diagnostics';
import { selectOperation } from './cpu-operation-trial';
import type { OperationPlanner, Plan } from './cpu-operations';

function factoryMove(o: FourArmyObservation, c: FourArmyCommand) {
  if (c.type !== 'move') return false;
  const t = o.board.terrain[c.destination.y]![c.destination.x]!;
  return t.kind === 'factory' && (!t.owner || !alliedArmies(o.match, o.viewer, t.owner));
}

export const factoryModes = ['keep', 'split', 'relay', 'reserve'] as const;
type Assignment = { actor: FourArmyObservation['viewer']; round: number; target: Plan['target']; worker: string };
type Inspection = ReturnType<OperationPlanner['inspect']>;

// Reserve checks what the worker would do before it is selected. This is
// only a prediction: the earlier move can still change its available orders.
function anticipate(o: FourArmyObservation, ranked: ScoredOrder[], planner: OperationPlanner, inspection: Inspection, deadline: number) {
  if (!inspection.plan || inspection.reason !== 'feasible') return;
  const { unitId: worker, target } = inspection.plan;
  const preferred = ranked.find(({ command: c }) => 'unitId' in c && c.unitId === worker && isObservedFourArmyCommand(o, c))?.command;
  if (preferred?.type !== 'move' || !factoryMove(o, preferred)) return;
  const diversion = selectOperation(o, preferred, ranked, planner, inspection, deadline);
  if (diversion?.command.type !== 'move' || factoryMove(o, diversion.command)) return;
  return { actor: o.viewer, round: o.round.round, worker, target, preferred };
}

export class FactoryTrial {
  private reserved = new Map<Assignment['actor'], number>();
  private assignments = new Map<Assignment['actor'], Assignment>();
  constructor(readonly mode: (typeof factoryModes)[number]) {}
  select(o: FourArmyObservation, normal: FourArmyCommand, ranked: ScoredOrder[], planner: OperationPlanner, inspection: Inspection, deadline: number) {
    const route = selectOperation(o, normal, ranked, planner, inspection, deadline);
    const fallback = { inspection, change: route, factory: undefined };
    if (normal.type !== 'move' && normal.type !== 'wait') return fallback;
    if (factoryMove(o, normal)) {
      if (route?.command.type !== 'move' || factoryMove(o, route.command) || !inspection.plan) return fallback;
      const assignment = { actor: o.viewer, round: o.round.round, target: inspection.plan.target, worker: normal.unitId };
      if (this.mode === 'split' || this.mode === 'relay') this.assignments.set(o.viewer, assignment);
      return { inspection, change: undefined, factory: { ...assignment, avoided: route.command } };
    }
    if (this.mode === 'keep') return fallback;
    const u = o.units.find((v) => v.id === normal.unitId);
    if (!u?.position || u.hasActed || u.hasMoved || !unitStats[u.kind].capturePower) return fallback;
    const early = this.mode === 'reserve';
    if (early && (this.reserved.get(o.viewer) === o.round.round || inspection.plan?.unitId === u.id)) return fallback;
    const pending = early ? anticipate(o, ranked, planner, inspection, deadline) : this.assignments.get(o.viewer);
    if (!pending || pending.worker === u.id || o.round.round > pending.round + Number(this.mode === 'relay')) return fallback;
    const backup = planner.inspect(o, deadline, { unitId: u.id, target: pending.target });
    if (!backup.plan?.turns || backup.reason !== 'feasible') return fallback;
    const change = selectOperation(o, normal, ranked, planner, backup, deadline);
    const cmd = change?.command ?? normal;
    if ((early && !change) || cmd.type !== 'move' || !backup.plan.forward.includes(positionKey(cmd.destination))) return fallback;
    if (early) this.reserved.set(o.viewer, o.round.round);
    this.assignments.delete(o.viewer);
    return { inspection: backup, change, factory: { ...pending, backup: u.id, redirected: !!change } };
  }
}
