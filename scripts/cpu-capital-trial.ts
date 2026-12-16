import type { FourArmyCommand, FourArmyObservation, FourArmyState } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { samePosition } from '../src/game/terrain';
import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import type { ScoredOrder } from './cpu-diagnostics';

// Use only the acting CPU's observation and scored commands. Keep the original
// ranking intact so the decision can be audited even below the top three.
export function competingCapture(o: FourArmyObservation, command: FourArmyCommand, ranked: readonly ScoredOrder[]) {
  if (command.type !== 'attack' || command.actor !== o.viewer) return;
  const at = o.units.find((u) => u.id === command.unitId && u.owner === o.viewer)?.position;
  if (!at) return;
  const owner = o.board.terrain[at.y]?.[at.x]?.owner;
  if (!owner || !o.alive.includes(owner) || alliedArmies(o.match, o.viewer, owner) || !samePosition(o.capitals[owner], at)) return;
  return ranked.find(({ command: c }) => c.type === 'capture' && c.unitId === command.unitId && isObservedFourArmyCommand(o, c));
}

// Only the first opportunity has identical history in both arms.
export class CapitalTrial {
  private first?: { step: number; round: number; actor: FourArmyCommand['actor']; unitId: string };
  private survival?: 'lost' | 'alive';
  private opportunities = 0;
  constructor(readonly mode: 'baseline' | 'priority') {}
  select(o: FourArmyObservation, command: FourArmyCommand, ranked: readonly ScoredOrder[], step: number) {
    const candidate = competingCapture(o, command, ranked);
    if (!candidate || command.type !== 'attack') return {};
    this.opportunities++;
    this.first ??= { step, round: o.round.round, actor: o.viewer, unitId: command.unitId };
    return { competingCapture: candidate, ...(this.mode === 'priority' && { originalCommand: command, command: candidate.command }) };
  }
  observe(next: FourArmyState) {
    if (!this.first || this.survival) return;
    const { unitId, actor, round } = this.first;
    if (!next.units.some((u) => u.owner === actor && u.id === unitId)) this.survival = 'lost';
    else if (next.outcome.type === 'ongoing' && next.round.round > round && next.round.order[next.round.index] === actor) this.survival = 'alive';
  }
  report() {
    return { opportunities: this.opportunities, first: this.first, survival: this.first ? (this.survival ?? 'censored') : undefined };
  }
}
