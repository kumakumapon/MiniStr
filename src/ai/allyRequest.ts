import type { FourArmyObservation } from '../game/fourArmyEngine';
import type { FourArmyId } from '../game/fourArmyFoundation';
import { alliedArmies } from '../game/smallBattle';
import { manhattanDistance, positionKey } from '../game/terrain';
import { isDeployedUnit, type GameState, type Position, type Unit } from '../game/types';
import { unitStats } from '../game/units';
import { crossingDistances } from './crossing';
import { boundedInt, exactKeys, record } from './fourArmyObservation';

export const requestKinds = ['attack', 'defend', 'support', 'joint', 'cover'] as const;
export interface AllyRequest {
  from: FourArmyId;
  kind: (typeof requestKinds)[number];
  target: Position;
}

// Only a point and an intent may cross the fog boundary. Never accept a unit,
// contact, path or terrain report from a different viewer.
export function validAllyRequests(value: unknown, o: FourArmyObservation): value is AllyRequest[] {
  if (!Array.isArray(value) || !value.length || value.length > 2) return false;
  const senders = new Set<FourArmyId>();
  for (const r of value) {
    if (!record(r) || !exactKeys(r, ['from', 'kind', 'target']) || !requestKinds.some((k) => k === r.kind)) return false;
    const from = o.alive.find((a) => a === r.from);
    if (!from || from === o.viewer || !alliedArmies(o.match, from, o.viewer) || senders.has(from)) return false;
    const p = r.target;
    if (!record(p) || !exactKeys(p, ['x', 'y']) || !boundedInt(p.x, 0, o.board.width - 1) || !boundedInt(p.y, 0, o.board.height - 1)) return false;
    senders.add(from);
  }
  return true;
}

function assignment(kind: AllyRequest['kind'], target: Position, distance: ReadonlyMap<string, number>, start: number) {
  const range = (p: Position) => manhattanDistance(p, target);
  return {
    attack(p: Position) {
      return range(p) <= (kind === 'defend' ? 2 : 1) ? (kind === 'attack' ? 400 : 245) : 0;
    },
    hold: kind !== 'attack' && start === 0 ? 230 : 0,
    move(p: Position) {
      const d = distance.get(positionKey(p));
      if (d === undefined || d >= start) return 0;
      return 100 * (start - d) + (d === 0 ? 220 : 0) + (kind === 'attack' && !range(p) ? 80 : 0);
    },
  };
}

// Assign each sender a first responder before granting a second. Keep acted units in the ranking
// so a single signal does not successively divert every ready unit.
export function allyAssignments(view: GameState, own: readonly Unit[], requests: readonly AllyRequest[], assigned?: (from: FourArmyId, id: string) => void) {
  const tasks = new Map<string, ReturnType<typeof assignment>>();
  const deployed = own
    .filter(isDeployedUnit)
    .filter((u) => u.hp >= 45 && (u.fuel ?? unitStats[u.kind].fuel) >= unitStats[u.kind].movement && !own.some((c) => c.embarkedIn === u.id));
  const paired = requests.filter((r) => r.kind === 'joint' || r.kind === 'cover');
  for (const [index, request] of [...requests, ...paired].entries()) {
    const { target } = request;
    const kind = request.kind === 'joint' ? 'attack' : request.kind === 'cover' ? 'defend' : request.kind;
    const second = index >= requests.length;
    const { x, y } = target;
    const ring = [
      { x: x - 1, y },
      { x: x + 1, y },
      { x, y: y - 1 },
      { x, y: y + 1 },
    ].filter((p) => !!view.board.terrain[p.y]?.[p.x]);
    const occupied = view.units.some((u) => u.position && manhattanDistance(u.position, target) === 0);
    const goals = second || kind === 'support' || occupied ? ring : [target];
    const candidates = deployed.flatMap((u) => {
      if (tasks.has(u.id) || (request.kind === 'joint' && !unitStats[u.kind].attack)) return [];
      const holding = kind === 'defend' && manhattanDistance(u.position, target) === 0;
      const distance = crossingDistances(view, u.kind, holding ? [target] : goals);
      const start = distance.get(positionKey(u.position));
      if (start === undefined) return [];
      const fit = u.kind === 'apc' ? (kind === 'support' && u.supplyStock !== 0 ? -4 : 5) : 0;
      return [{ u, start, distance, rank: start + fit }];
    });
    const nearest = candidates.sort((a, b) => a.rank - b.rank || a.u.id.localeCompare(b.u.id, 'en'))[0];
    if (nearest) assigned?.(request.from, nearest.u.id);
    if (nearest) tasks.set(nearest.u.id, assignment(kind, target, nearest.distance, nearest.start));
  }
  return tasks;
}
