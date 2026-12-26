import { chooseCpuAction } from '../ai/rules';
import type { CpuPlan } from './cpuPlanner';
import type { CpuDecisionTrace } from '../ai/cpuDecisionTrace';
import type { GameCommand } from '../game/session';

/** One selection path for the worker and lazy main-thread fallback. */
export function runCpuPlan(input: CpuPlan & { explain?: true }): GameCommand | { command: GameCommand; trace: CpuDecisionTrace } {
  let rule: string | undefined;
  const command = chooseCpuAction(
    input.state,
    input.difficulty,
    input.side,
    input.policy,
    true,
    input.explain
      ? (selected) => {
          rule = selected;
        }
      : undefined,
  );
  return rule ? { command, trace: { selected: JSON.stringify(command), rule } } : command;
}
