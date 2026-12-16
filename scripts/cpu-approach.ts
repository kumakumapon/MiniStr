import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import { movementCosts, reachablePositionsForPlayer } from '../src/game/commands';
import { applyFourArmyCommand, type FourArmyCommand, type FourArmyObservation, type FourArmyState } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { positionKey, unitMovementCost } from '../src/game/terrain';
import type { GameState, Position, Unit } from '../src/game/types';
import { unitStats } from '../src/game/units';
import type { ScoredOrder } from './cpu-diagnostics';

// Reverse one-turn edges, not individual squares. A move can leave unused points.
export function walkingTurns(view: GameState, unit: Unit, targets: Position[]) {
  const incoming = new Map<string, string[]>();
  const walker = { ...unit, fuel: unitStats[unit.kind].fuel, deploymentStep: false, hasMoved: false, hasActed: false };
  const empty = { ...view, units: [walker] };
  view.board.terrain.forEach((row, y) =>
    row.forEach((_, x) => {
      walker.position = { x, y };
      if (!Number.isFinite(unitMovementCost(empty, walker.position, walker.kind))) return;
      for (const key of movementCosts(empty, walker.id).keys()) {
        const origins = incoming.get(key) ?? [];
        origins.push(positionKey(walker.position));
        incoming.set(key, origins);
      }
    }),
  );
  const queue = targets.map(positionKey);
  const turns = new Map(queue.map((key) => [key, 0]));
  for (const destination of queue) {
    for (const origin of incoming.get(destination) ?? []) {
      if (turns.has(origin)) continue;
      turns.set(origin, turns.get(destination)! + 1);
      queue.push(origin);
    }
  }
  return turns;
}

const capturer = (u: Pick<Unit, 'kind'>) => unitStats[u.kind].capturePower > 0;
function homes(o: FourArmyObservation) {
  return o.alive.filter((a) => !alliedArmies(o.match, a, o.viewer)).map((a) => o.capitals[a]);
}

// Disable zones first, then clear the board. These probes never feed back into selection.
export function restriction(view: GameState, u: Unit, closer: (p: Position) => boolean) {
  const possible = (state: GameState) => reachablePositionsForPlayer(state, u.id, 'red').some(closer);
  if (view.tactics && possible({ ...view, tactics: { ...view.tactics, options: { ...view.tactics.options, zoc: false } } })) return 'zoc';
  if (possible({ ...view, units: [u] })) return 'occupancy';
  return 'movement-budget';
}

// Replay the alternative on the actual pre-command snapshot, after CPU selection.
// A successful move can still end short of the requested destination.
export function checkEntry(state: FourArmyState, command: FourArmyCommand) {
  if (command.type !== 'move') throw Error('Expected entry move');
  const moved = applyFourArmyCommand(state, command);
  if (!moved.ok) return 'rejected';
  const at = moved.value.units.find((u) => u.id === command.unitId)?.position;
  if (!at || positionKey(at) !== positionKey(command.destination)) return 'stopped';
  return applyFourArmyCommand(moved.value, { actor: command.actor, type: 'capture', unitId: command.unitId }).ok ? 'can-start' : 'cannot-start';
}

interface Event {
  round: number;
  step: number;
  actor: string;
  unitId: string;
}
export class ApproachTracker {
  private cache = new Map<string, Map<string, number>>();
  private distance(view: GameState, u: Unit, targets: Position[]) {
    const key = JSON.stringify([u.kind, targets, view.bridges]);
    let turns = this.cache.get(key);
    if (!turns) {
      turns = walkingTurns(view, u, targets);
      this.cache.set(key, turns);
    }
    return (p: Position) => turns.get(positionKey(p)) ?? null;
  }
  readonly summary = {
    opening: {} as Record<string, number | null>,
    arrival: null as Event | null,
    start: null as Event | null,
    actions: {} as Record<string, number>,
    losses: 0,
    restrictions: {} as Record<string, number>,
    entries: {} as Record<string, number>,
  };
  // One instance per map. Stop at the first capture order against a live opponent.
  record(o: FourArmyObservation, state: FourArmyState, next: FourArmyState, command: FourArmyCommand, step: number, ranked: ScoredOrder[]) {
    const s = this.summary;
    if (s.start) return;
    const actor = o.viewer,
      round = o.round.round,
      targets = homes(o);
    const view = fourArmyPlanningView(o);
    const own = o.units.filter((u) => u.owner === actor && capturer(u));
    const onHome = (p?: Position) => p && targets.some((t) => positionKey(t) === positionKey(p));
    if (!(actor in s.opening)) {
      const estimates = view.units.flatMap((u) => {
        if (!u.position || !capturer(u) || !own.some((v) => v.id === u.id)) return [];
        const d = this.distance(view, u, targets)(u.position);
        return d === null ? [] : [d];
      });
      s.opening[actor] = estimates.length ? Math.min(...estimates) : null;
    }
    const losses = state.units.filter((u) => capturer(u) && !next.units.some((v) => u.id === v.id)).map((u) => u.id);
    s.losses += losses.length;
    const arrived = own.find((u) => onHome(u.position)) ?? next.units.find((u) => u.owner === actor && capturer(u) && onHome(u.position));
    if (arrived) s.arrival ??= { round, step, actor, unitId: arrived.id };
    const id = 'unitId' in command ? command.unitId : undefined;
    const u = view.units.find((v) => v.id === id && own.some((w) => v.id === w.id));
    if (command.type === 'capture' && onHome(u?.position)) s.start = { round, step, actor, unitId: command.unitId };
    const deferredCapture =
      u && onHome(u.position) && !s.start ? ranked.find(({ command: c }) => c.type === 'capture' && c.unitId === u.id && isObservedFourArmyCommand(o, c)) : undefined;
    const events = {
      ...(deferredCapture && { deferredCapture }),
      ...(losses.length && { losses }),
      ...(s.arrival?.step === step && { arrival: s.arrival }),
      ...(s.start && { start: s.start }),
    };
    if (!u?.position || u.hasMoved || u.hasActed || onHome(u.position)) return Object.keys(events).length ? events : undefined;
    const distance = this.distance(view, u, targets);
    const before = distance(u.position);
    const end = next.units.find((v) => v.id === u.id)?.position;
    const after = end ? distance(end) : null;
    const closer = (p: Position) => before !== null && (distance(p) ?? Infinity) < before;
    const possible = reachablePositionsForPlayer(view, u.id, 'red').filter(closer);
    const alternative = possible.length
      ? ranked.find(({ command: c }) => c.type === 'move' && c.unitId === u.id && closer(c.destination) && isObservedFourArmyCommand(o, c))
      : undefined;
    let reason: string;
    if (before === null) reason = 'disconnected';
    else if (end && closer(end)) reason = 'advanced';
    else if (command.type === 'move' && closer(command.destination)) reason = 'interrupted';
    else if (!possible.length) reason = 'restricted';
    else reason = alternative ? 'outscored' : 'unranked';
    s.actions[reason] = (s.actions[reason] ?? 0) + 1;
    const blocked = reason === 'restricted' ? restriction(view, u, closer) : undefined;
    if (blocked) s.restrictions[blocked] = (s.restrictions[blocked] ?? 0) + 1;
    const entry = before === 1 && reason === 'outscored' && alternative ? checkEntry(state, alternative.command) : undefined;
    if (entry) s.entries[entry] = (s.entries[entry] ?? 0) + 1;
    return { ...events, blocked, entry, unitId: u.id, from: u.position, to: end, before, after, reason, options: possible.length, ...(reason === 'outscored' && { alternative }) };
  }
}
