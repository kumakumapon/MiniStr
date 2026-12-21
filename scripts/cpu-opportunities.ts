import { productionKindsForRule } from '../src/game/facilities';
import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { reachablePositions } from '../src/game/commands';
import { applyFourArmyCommand, observeFourArmy, type FourArmyCommand, type FourArmyState } from '../src/game/fourArmyEngine';
import { samePosition } from '../src/game/terrain';
import type { Position } from '../src/game/types';
import { shots } from './cpu-opening-trial';

type Move = Extract<FourArmyCommand, { type: 'move' }>;
type Actor = FourArmyCommand['actor'];
function observation(state: FourArmyState, actor: Actor) {
  const result = observeFourArmy(state, actor);
  if (!result.ok) throw Error(result.error);
  return result.value;
}

// Replay only after the chosen command. Never pass the result of a probe
// (including newly revealed occupants) back into the selection policy.
export function opportunity(state: FourArmyState, actor: Actor, unitId: string, destination?: Position) {
  if (destination) {
    const move = applyFourArmyCommand(state, { actor, unitId, type: 'move', destination });
    if (!move.ok) return;
    state = move.value;
  }
  const o = observation(state, actor);
  const u = o.units.find((v) => v.id === unitId);
  if (!u?.position || u.hasActed || (destination && !samePosition(u.position, destination))) return;
  return {
    at: u.position,
    targets: [...shots(o, unitId, u.position)],
    capture: isObservedFourArmyCommand(o, { actor, type: 'capture', unitId }) ? o.board.terrain[u.position.y]![u.position.x]!.kind : undefined,
  };
}

function alternatives(state: FourArmyState, actor: Actor, unitId: string) {
  const o = observation(state, actor);
  const u = o.units.find((v) => v.id === unitId);
  if (!u?.position || u.hasActed) return [];
  const moves = u.hasMoved ? [] : reachablePositions(fourArmyPlanningView(o), unitId);
  return [opportunity(state, actor, unitId), ...moves.map((p) => opportunity(state, actor, unitId, p))].filter((p) => p !== undefined);
}

function collision(state: FourArmyState, c: Extract<FourArmyCommand, { type: 'produce' }>) {
  const o = observation(state, c.actor);
  const occupant = state.units.find((u) => u.position && samePosition(u.position, c.factory));
  const ready = o.units.filter((u) => u.owner === c.actor && u.position && !u.hasActed);
  const idle = ready.map((u) => {
    const choices = alternatives(state, c.actor, u.id);
    return { id: u.id, moved: u.hasMoved, canMove: choices.length > 1, canAttack: choices.some((p) => p.targets.length), canCapture: choices.some((p) => p.capture) };
  });
  const catalog = productionKindsForRule('facility-v2', fourArmyPlanningView(o).ruleVersion);
  const otherSites = state.board.terrain.flatMap((row, y) =>
    row.flatMap((tile, x) => {
      const factory = { x, y };
      if (tile.owner !== c.actor || samePosition(factory, c.factory)) return [];
      const kinds = (catalog[tile.kind] ?? []).filter((kind) => applyFourArmyCommand(state, { ...c, factory, kind }).ok);
      return kinds.length ? [{ factory, kinds, sameKind: kinds.includes(c.kind), visible: o.visible.some((p) => samePosition(p, factory)) }] : [];
    }),
  );
  return { otherSites, factory: c.factory, visible: o.visible.some((p) => samePosition(p, c.factory)), occupant: occupant?.owner, idle };
}

function displaced(state: FourArmyState, next: FourArmyState, base: Move, leader: string) {
  const intended = opportunity(state, base.actor, base.unitId, base.destination);
  const paths = alternatives(next, base.actor, base.unitId);
  const targets = [...new Set(paths.flatMap((p) => p.targets))];
  return {
    leader,
    unitId: base.unitId,
    intended,
    moves: Math.max(0, paths.length - 1),
    targets,
    lost: intended?.targets.filter((t) => !targets.includes(t)),
    actual: [] as FourArmyCommand[],
  };
}

export class OpportunityReview {
  readonly collisions: (ReturnType<typeof collision> & { step: number; actor: Actor; round: number })[] = [];
  readonly delays: { step: number; actor: Actor; round: number; unitId: string; destination: Position; option: ReturnType<typeof opportunity> }[] = [];
  readonly reroutes: (ReturnType<typeof displaced> & { step: number; actor: Actor; round: number })[] = [];
  record(state: FourArmyState, next: FourArmyState, base: FourArmyCommand, chosen: FourArmyCommand, applied: FourArmyCommand, step: number) {
    const actor = chosen.actor,
      round = state.round.round;
    const stamp = { step, actor, round };
    if (chosen.type === 'produce' && applied.type === 'endTurn') this.collisions.push({ ...stamp, ...collision(state, chosen) });
    if ('unitId' in applied) for (const r of this.reroutes) if (r.actor === actor && r.round === round && r.unitId === applied.unitId) r.actual.push(applied);
    if (base.type !== 'move') return;
    if (applied.type === 'wait' && chosen.type === 'wait') {
      this.delays.push({ ...stamp, unitId: applied.unitId, destination: base.destination, option: opportunity(state, actor, applied.unitId, base.destination) });
    }
    if (applied.type === 'move' && applied.unitId !== base.unitId) this.reroutes.push({ ...stamp, ...displaced(state, next, base, applied.unitId) });
  }
}
