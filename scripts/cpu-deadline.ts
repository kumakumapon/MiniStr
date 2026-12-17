import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import { reachablePositionsForPlayer } from '../src/game/commands';
import type { FourArmyCommand, FourArmyObservation, FourArmyState } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { positionKey, samePosition } from '../src/game/terrain';
import type { GameState, Position, Unit } from '../src/game/types';
import { unitStats } from '../src/game/units';
import { checkEntry, restriction, walkingTurns } from './cpu-approach';
import type { ClaimTracker, ScoredOrder } from './cpu-diagnostics';

interface Event {
  round: number;
  step: number;
  actor: string;
  unitId: string;
}
interface Phase {
  start: number;
  round: number;
  armies: string[];
  eliminated: string[];
  arrival?: Event;
  entry?: Event & { target: string; candidate?: ScoredOrder; rank?: number };
  closest?: Event & { turns: number };
  claims: { start: number; stop: number; end: string; army: string; unitId: string; target: string }[];
  actions: Record<string, number>;
  losses: number;
  blockers: Record<string, number>;
  firstBlock?: Event & { reason: string; turns: number; action: string; from: Position };
}
type Ended = ReturnType<ClaimTracker['step']>;
function liveTarget(state: FourArmyState, actor: string, at: Position) {
  return state.alive.find((a) => a !== actor && samePosition(state.capitals[a], at) && state.board.terrain[at.y]![at.x]!.owner === a);
}
function closes(phase: Phase, state: FourArmyState, ended: Ended, step: number) {
  for (const e of ended) {
    if (e.property !== 'capital') continue;
    const target = liveTarget(state, e.army, e.at);
    if (target) phase.claims.push({ start: e.start, stop: step, end: e.end, army: e.army, unitId: e.unitId, target });
  }
}
export function classifyDeadline(phase: { claims: { end: string }[]; arrival?: unknown; entry?: unknown; closest?: { turns: number } }) {
  if (phase.claims.some((c) => c.end === 'deadline')) return 'unfinished';
  if (phase.claims.some((c) => c.end === 'lost')) return 'lost';
  if (phase.claims.length) return 'abandoned';
  if (phase.arrival) return 'no-start';
  if (phase.entry) return 'unused-entry';
  if (phase.closest?.turns === 1) return 'blocked-entry';
  return 'out-of-range';
}

// Compare occupancy on the same observed board, with zones disabled in
// both probes. Called only when clearing all other units allows progress.
export function occupancyCause(view: GameState, u: Unit, closer: (p: Position) => boolean) {
  const opens = (owner: Unit['owner']) =>
    reachablePositionsForPlayer(
      {
        ...view,
        ...(view.tactics && { tactics: { ...view.tactics, options: { ...view.tactics.options, zoc: false } } }),
        units: view.units.filter((v) => v.id === u.id || v.owner !== owner),
      },
      u.id,
      'red',
    ).some(closer);
  const friendly = opens('red'),
    enemy = opens('blue');
  if (friendly && enemy) return 'either';
  if (friendly) return 'friendly';
  if (enemy) return 'enemy';
  return 'both';
}

// One tracker per match. Start the next phase *after* an elimination, even
// mid-round. Attribute ongoing captures by where they ended, not where they began.
export class DeadlineTracker {
  private phases: Phase[] = [];
  private cache = new Map<string, Map<string, number>>();
  record(o: FourArmyObservation, state: FourArmyState, next: FourArmyState, applied: FourArmyCommand, step: number, ended: Ended, ranked?: ScoredOrder[]) {
    const actor = o.viewer,
      round = o.round.round;
    let phase = this.phases.at(-1);
    if (!phase || phase.eliminated.length) {
      phase = { start: step, round, armies: [...state.alive], eliminated: [], claims: [], actions: {}, blockers: {}, losses: 0 };
      this.phases.push(phase);
    }
    phase.eliminated = state.alive.filter((a) => !next.alive.includes(a));
    closes(phase, state, ended, step);
    for (const board of [state, next]) {
      if (phase.arrival) break;
      const occupant = board.units.find((u) => u.position && unitStats[u.kind].capturePower > 0 && liveTarget(state, u.owner, u.position));
      if (occupant) phase.arrival = { step, round, actor: occupant.owner, unitId: occupant.id };
    }
    phase.losses += state.units.filter((u) => unitStats[u.kind].capturePower > 0 && !next.units.some((v) => v.id === u.id)).length;
    const targets = state.alive.filter((a) => !alliedArmies(o.match, actor, a) && liveTarget(state, actor, state.capitals[a]) === a);
    const homes = targets.map((a) => state.capitals[a]);
    const view = fourArmyPlanningView(o);
    for (const u of view.units) {
      if (!u.position || u.owner !== 'red' || u.hasMoved || u.hasActed || !unitStats[u.kind].capturePower || !o.units.some((v) => v.id === u.id && v.owner === actor)) continue;
      const key = JSON.stringify([u.kind, homes, view.bridges]);
      let turns = this.cache.get(key);
      if (!turns) {
        turns = walkingTurns(view, u, homes);
        this.cache.set(key, turns);
      }
      const before = turns.get(positionKey(u.position));
      if (before === undefined || before === 0) continue;
      const event = { step, round, actor, unitId: u.id };
      if (!phase.closest || before < phase.closest.turns) phase.closest = { ...event, turns: before };
      if (before === 1 && !phase.entry && !phase.arrival) {
        for (const target of targets) {
          const move = { type: 'move', actor, unitId: u.id, destination: state.capitals[target] } as const;
          if (isObservedFourArmyCommand(o, move) && checkEntry(state, move) === 'can-start') {
            const candidate = ranked?.find(({ command: c }) => c.type === 'move' && c.unitId === u.id && samePosition(c.destination, move.destination));
            phase.entry = { ...event, target, candidate, rank: ranked && (candidate ? ranked.indexOf(candidate) + 1 : 0) };
            break;
          }
        }
      }
      if (!('unitId' in applied) || applied.unitId !== u.id) continue;
      const closer = (p: Position) => (turns.get(positionKey(p)) ?? Infinity) < before;
      const after = next.units.find((v) => v.id === u.id)?.position;
      const action = after && closer(after) ? 'advanced' : reachablePositionsForPlayer(view, u.id, 'red').some(closer) ? 'other' : restriction(view, u, closer);
      if (action === 'occupancy') {
        const reason = occupancyCause(view, u, closer);
        phase.blockers[reason] = (phase.blockers[reason] ?? 0) + 1;
        phase.firstBlock ??= { ...event, reason, turns: before, action: applied.type, from: u.position };
      }
      phase.actions[action] = (phase.actions[action] ?? 0) + 1;
    }
  }
  report(state: FourArmyState, ended: Ended, step: number) {
    const final = this.phases.at(-1);
    if (!final) throw Error('Missing deadline phase');
    const last = { ...final, claims: [...final.claims] };
    closes(last, state, ended, step);
    return {
      phases: [...this.phases.slice(0, -1), last],
      alive: state.alive,
      category: state.decision ? classifyDeadline(last) : state.outcome.type === 'ongoing' ? 'limit' : state.outcome.type,
    };
  }
}
