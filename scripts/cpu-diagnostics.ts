import { finishEvaluation, type FinishMode } from './cpu-finish-trial';
import { supportDestinations, type SupportTarget } from './cpu-support-bonus';
import { chooseFourArmyCpuCommand, isObservedFourArmyCommand, type FourArmyCpuOptions, type FourArmyDecisionTrace } from '../src/ai/fourArmyCpu';
import { fourArmyCpuOrder } from '../src/ai/fourArmyCpuOrder';
import type { FourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import { applyFourArmyCommand, type FourArmyState, type FourArmyCommand, type FourArmyObservation } from '../src/game/fourArmyEngine';
import { propertyCaptureProgress } from '../src/game/commands';
import type { Position, Unit } from '../src/game/types';

// Unlimited spectator matches pause every 100 rounds, before CPU observation.
export function resumeTrace(state: FourArmyState) {
  if (!state.paused) return;
  const actor = state.round.order[state.round.index]!;
  const command = { actor, type: 'resume' } as const;
  const next = applyFourArmyCommand(state, command);
  if (!next.ok) throw Error(next.error);
  return { command, next: next.value };
}

type Factor = { reason: string; delta: number };

export type ScoredOrder = { command: FourArmyCommand; score: number; factors: Factor[] };

/** Each checkpoint is a subtotal in the actual scoring path, including max() overrides. */
export function explainFourArmyDecision(
  observation: FourArmyObservation,
  options: FourArmyCpuOptions,
  version: FourArmyCpuVersion,
  omitIslandBonus = false,
  audit?: ScoredOrder[],
  supportBonus?: number,
  finishMode?: FinishMode,
) {
  if (omitIslandBonus && version !== 'four-army-cpu-v26') throw Error('Island control requires v26');
  const finish = finishMode && finishEvaluation(observation, finishMode);
  const evaluate = supportBonus === undefined ? undefined : supportDestinations(observation);
  const support = new Map<FourArmyCommand, SupportTarget[]>();
  const scores = new Map<FourArmyCommand, Factor[]>();
  let parts: Factor[] = [];
  let previous = 0;
  const top: ScoredOrder[] = [];
  let skipped = 0;
  const trace: FourArmyDecisionTrace = {
    checkpoint(reason, subtotal) {
      if (subtotal !== previous) parts.push({ reason, delta: subtotal - previous });
      previous = subtotal;
    },
    candidate(command, score) {
      trace.checkpoint(command.type, score);
      if (Number.isFinite(score)) scores.set(command, parts);
      parts = [];
      previous = 0;
    },
    ranked(candidates) {
      // Offline counterfactual only. Re-rank all candidates (including those outside
      // the normal top three) with the same tie-break and observation checks.
      let ranked = candidates;
      if (omitIslandBonus || evaluate || finish) {
        // The first eligible capture already wins ties against other eligible
        // captures. Promote only that order, irrespective of the score scale.
        const priority = finish && candidates.find((c) => finish.priority(c.command));
        const order = fourArmyCpuOrder(observation);
        ranked = candidates
          .map(({ command, score }) => {
            const factors = scores.get(command)!;
            const loss = finish?.penalty(command);
            if (loss) {
              factors.push({ reason: 'lost-progress', delta: -loss });
              score -= loss;
            }
            if (priority && priority.command === command) {
              const delta = candidates[0]!.score + 1 - score;
              factors.push({ reason: 'finish-capital', delta });
              score += delta;
            }
            const targets = evaluate?.(command);
            if (targets?.length) {
              support.set(command, targets);
              if (supportBonus) factors.push({ reason: 'capture-support', delta: supportBonus });
              score += supportBonus ?? 0;
            }
            const bonus = omitIslandBonus ? factors.find((f) => f.reason === 'island-factory') : undefined;
            if (bonus) factors.push({ reason: 'control-remove-island-factory', delta: -bonus.delta });
            return { command, score: score - (bonus?.delta ?? 0), key: order.key(command) };
          })
          .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key, 'en'));
      }
      if (audit) for (const { command, score } of ranked) audit.push({ command, score, factors: scores.get(command)! });
      for (const { command, score } of ranked) {
        if (!isObservedFourArmyCommand(observation, command)) {
          if (!top.length) skipped++;
          continue;
        }
        top.push({ command, score, factors: scores.get(command)! });
        if (top.length === 3) break;
      }
    },
  };
  const command = chooseFourArmyCpuCommand(observation, options, version, trace);
  if (!command) throw Error('Expected an active CPU turn');
  const selected = (omitIslandBonus || finish || (evaluate && supportBonus)) && top.length ? top[0]!.command : command;
  return {
    command: selected,
    version,
    skipped,
    top,
    ...(support.has(selected) && { supportTargets: support.get(selected) }),
    ...(selected !== command && { originalCommand: command }),
    ...(finish && selected !== command && { originalFactors: scores.get(command) }),
  };
}

interface Snapshot {
  units: readonly { id: string; owner: string; position?: Position }[];
  board: { terrain: readonly (readonly { kind: string; owner?: string; capturePoints?: number }[])[] };
}
// Read the acting unit and its tile only. This estimate assumes unchanged HP and one claim per round.
export function captureProgress(
  state: Pick<Snapshot, 'board'> & { units: readonly Pick<Unit, 'id' | 'position' | 'hp' | 'kind'>[] },
  unitId: string,
  round: number,
  deadline?: number,
) {
  const unit = state.units.find((u) => u.id === unitId)!;
  const at = unit.position!;
  const tile = state.board.terrain[at.y]![at.x]!;
  const { before, power } = propertyCaptureProgress(tile, unit);
  return { at, property: tile.kind, before, power, required: Math.ceil(before / power), available: deadline === undefined ? undefined : deadline - round + 1 };
}

interface Claim {
  start: number;
  round: number;
  unitId: string;
  army: string;
  at: Position;
  property: string;
  previousOwner?: string;
  remaining: number;
  attempts: number;
}
type End = 'completed' | 'lost' | 'left' | 'reset' | 'deadline' | 'match-end' | 'limit';

/** Post-command analysis only. Never pass either snapshot or results back into a planner. */
export class ClaimTracker {
  private readonly open = new Map<string, Claim>();
  readonly totals: Partial<Record<End, number>> = {};
  private close(key: string, claim: Claim, end: End) {
    this.open.delete(key);
    this.totals[end] = (this.totals[end] ?? 0) + 1;
    return { ...claim, end };
  }

  step(before: Snapshot, after: Snapshot, applied: { type: string; unitId?: string }, step: number, round: number) {
    if (applied.type === 'capture') {
      const unit = before.units.find((u) => u.id === applied.unitId)!;
      const at = unit.position!;
      const tile = before.board.terrain[at.y]![at.x]!;
      const key = at.x + ',' + at.y;
      const claim = this.open.get(key) ?? {
        start: step,
        round,
        unitId: unit.id,
        army: unit.owner,
        at,
        property: tile.kind,
        previousOwner: tile.owner,
        attempts: 0,
        remaining: tile.capturePoints ?? 20,
      };
      claim.attempts++;
      this.open.set(key, claim);
    }
    const ended = [];
    for (const [key, claim] of this.open) {
      const { x, y } = claim.at;
      const tile = after.board.terrain[y]![x]!;
      const unit = after.units.find((u) => u.id === claim.unitId);
      const remaining = tile.capturePoints ?? 20;
      if (tile.owner === claim.army && applied.type === 'capture' && applied.unitId === claim.unitId) {
        claim.remaining = 0;
        ended.push(this.close(key, claim, 'completed'));
      } else if (!unit) ended.push(this.close(key, claim, 'lost'));
      else if (unit.position?.x !== x || unit.position.y !== y) ended.push(this.close(key, claim, 'left'));
      else if (remaining >= 20) ended.push(this.close(key, claim, 'reset'));
      else claim.remaining = remaining;
    }
    return ended;
  }

  finish(end: 'deadline' | 'match-end' | 'limit') {
    return [...this.open].map(([key, claim]) => this.close(key, claim, end));
  }
}

// Inspect an already applied departure. Neither the probe nor the alternative
// ranking feeds back into the match. Remove the strike increment on *all*
// moves by this claimant, so a second destination cannot mask the result.
export function explainDeparture(
  state: FourArmyState,
  next: FourArmyState,
  observation: FourArmyObservation,
  applied: FourArmyCommand,
  ranked: ScoredOrder[],
  ended: ReturnType<ClaimTracker['step']>,
) {
  if (applied.type !== 'move') return;
  const event = ended.find((e) => e.end === 'left' && e.unitId === applied.unitId);
  if (!event) return;
  const unit = observation.units.find((u) => u.id === applied.unitId)!;
  const progress = captureProgress(observation, unit.id, observation.round.round);
  const { x, y } = event.at;
  const capture = { type: 'capture', actor: applied.actor, unitId: unit.id } as const;
  const probe = applyFourArmyCommand(state, capture);
  const tile = probe.ok ? probe.value.board.terrain[y]![x]! : undefined;
  const completed = tile?.owner === applied.actor;
  const option = ranked.find((r) => r.command.type === 'capture' && r.command.unitId === unit.id);
  const move = ranked.find((r) => r.command === applied);
  if (!move) throw Error('Missing ranked departure');
  const order = fourArmyCpuOrder(observation);
  const alternatives = ranked
    .map(({ command, score, factors }) => {
      const ownMove = command.type === 'move' && command.unitId === unit.id;
      const delta = ownMove ? (factors.find((f) => f.reason === 'strike-opportunity')?.delta ?? 0) : 0;
      return { command, score: score - delta, key: order.key(command) };
    })
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key, 'en'));
  const first = (sameUnit: boolean) => {
    const winner = alternatives.find(({ command }) => (!sameUnit || ('unitId' in command && command.unitId === unit.id)) && isObservedFourArmyCommand(observation, command));
    if (winner) return { command: winner.command, score: winner.score };
  };
  return {
    start: event.start,
    hp: unit.hp,
    progress,
    move,
    afterMove: next.board.terrain[y]![x]!.capturePoints ?? 20,
    capture: option && { ...option, rank: ranked.indexOf(option) + 1 },
    probe: probe.ok ? { completed, remaining: completed ? 0 : (tile?.capturePoints ?? 20) } : { error: probe.error },
    withoutStrike: { unit: first(true), army: first(false) },
  };
}
