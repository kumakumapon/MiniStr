import type { FourArmyCommand } from '../game/fourArmyEngine';
import type { FourArmyDecisionTrace } from './fourArmyCpu';

export type CpuDecisionTrace = { selected: string; rule: string } | { selected: string; score: number; factors: [string, number][] };

/** Keep only the largest score changes of the actual command. A ranked but illegal candidate
 * can be skipped by the planner, so matching the first score or a command type is insufficient. */
export function fourArmyDecisionTrace() {
  type Candidate = { score: number; factors: [string, number][] };
  const candidates = new WeakMap<FourArmyCommand, Candidate>();
  let factors: [string, number][] = [];
  let previous = 0;
  let ranked: readonly { command: FourArmyCommand; score: number }[] | undefined;
  const trace: FourArmyDecisionTrace = {
    checkpoint(reason, subtotal) {
      const change = subtotal - previous;
      if (change !== 0) factors.push([reason, change]);
      previous = subtotal;
    },
    candidate(command, score, reason) {
      if (Number.isFinite(score) && (!factors.length || score === previous)) {
        if (!factors.length) factors.push([reason ?? command.type, score]);
        factors.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
        candidates.set(command, { score, factors: factors.slice(0, 2) });
      }
      factors = [];
      previous = 0;
    },
    ranked(list) {
      ranked = list;
    },
  };
  function selected(command: FourArmyCommand): CpuDecisionTrace | undefined {
    if (!ranked) return;
    const candidate = candidates.get(command);
    if (candidate && ranked.some((row) => row.command === command && row.score === candidate.score)) return { selected: JSON.stringify(command), ...candidate };
    if (command.type === 'endTurn') return { selected: JSON.stringify(command), rule: 'no-action' };
  }
  return { trace, selected };
}
