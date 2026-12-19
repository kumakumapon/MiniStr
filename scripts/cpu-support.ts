import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { forecastCombat } from '../src/game/combat';
import { reachablePositionsForPlayer } from '../src/game/commands';
import { applyFourArmyCommand, type FourArmyCommand, type FourArmyObservation, type FourArmyState } from '../src/game/fourArmyEngine';
import { applyGameCommand } from '../src/game/session';
import { alliedArmies } from '../src/game/smallBattle';
import { manhattanDistance, samePosition } from '../src/game/terrain';
import { type UnitDefinition, unitDefinitions, unitStats } from '../src/game/units';
import type { Position } from '../src/game/types';
import type { ClaimTracker, ScoredOrder } from './cpu-diagnostics';

type Frame = { step: number; observation: FourArmyObservation; state: FourArmyState; applied: FourArmyCommand; ranked: ScoredOrder[] };
type Claim = { former?: boolean; start: number; actor: FourArmyObservation['viewer']; unitId: string; at: Position };
type Attack = Extract<FourArmyCommand, { type: 'attack' }>;

// The target ID is retrospective. Search only positions and enemies in the
// helper's original observation, before using the real state to check a branch.
export function optionsFor(frame: Frame, claim: Pick<Claim, 'unitId'>, targetId: string, only?: string) {
  const { observation: o, ranked, step } = frame;
  const view = fourArmyPlanningView(o);
  const target = view.units.find((u) => u.id === targetId);
  if (!target?.position || target.owner !== 'blue') return [];
  const choices = [];
  for (const helper of o.units) {
    if ((only && helper.id !== only) || helper.id === claim.unitId || helper.owner !== o.viewer || !helper.position || helper.hasActed) continue;
    const unit = view.units.find((u) => u.id === helper.id)!;
    const destinations = helper.hasMoved ? [] : reachablePositionsForPlayer(view, helper.id, 'red');
    for (const destination of [undefined, ...destinations]) {
      const shot = forecastCombat(view, destination ? { ...unit, position: destination, hasMoved: true } : unit, target);
      if (!shot.ok || shot.value.damageToDefender <= 0) continue;
      const move = destination ? { type: 'move' as const, unitId: helper.id, destination } : undefined;
      const moved = move ? applyGameCommand(view, move) : undefined;
      if (moved && !moved.ok) continue;
      const attack = { type: 'attack' as const, unitId: helper.id, targetId, weaponSlot: shot.value.attackWeapon };
      if (!applyGameCommand(moved?.value ?? view, attack).ok) continue;
      const candidate = ranked.find(({ command: c }) =>
        destination
          ? c.type === 'move' && c.unitId === helper.id && samePosition(c.destination, destination)
          : c.type === 'attack' && c.unitId === helper.id && c.targetId === targetId,
      );
      choices.push({ step, unitId: helper.id, move, attack, damage: shot.value.damageToDefender, score: candidate?.score, factors: candidate?.factors });
    }
  }
  return choices;
}
type Option = ReturnType<typeof optionsFor>[number];

// Never pass this result back to a CPU. A preview can end short in fog.
function probe(state: FourArmyState, actor: Claim['actor'], option: Option) {
  if (option.move) {
    const moved = applyFourArmyCommand(state, { ...option.move, actor });
    if (!moved.ok) return 'move-rejected';
    const at = moved.value.units.find((u) => u.id === option.unitId)?.position;
    if (!at || !samePosition(at, option.move.destination)) return 'stopped';
    state = moved.value;
  }
  const result = applyFourArmyCommand(state, { ...option.attack, actor });
  if (!result.ok) return 'attack-rejected';
  return result.value.units.find((u) => u.id === option.attack.targetId)?.hp ?? 0;
}

export function inspectSupport(turn: Frame[], claim: Claim, targetId: string) {
  let visibleSteps = 0,
    onSiteSteps = 0;
  // Optimistic bound only. Ignore terrain, occupants, fuel, ammo and target type.
  let reachGap: number | undefined;
  let lastSeen: Position | undefined;
  const actual: number[] = [];
  const best = new Map<string, { option: Option; onSite: boolean; selected: FourArmyCommand; winner?: number; probe: number | string }>();
  for (const frame of turn) {
    const { observation: o, state, step, applied, ranked } = frame;
    const at = o.units.find((u) => u.id === claim.unitId)?.position;
    const onSite = !!at && samePosition(at, claim.at);
    if (onSite) onSiteSteps++;
    const enemy = o.units.find((u) => u.id === targetId);
    if (!enemy?.position) continue;
    visibleSteps++;
    lastSeen = enemy.position;
    for (const u of o.units) {
      if (!u.position || u.owner !== o.viewer || u.id === claim.unitId || u.hasActed) continue;
      const definition: UnitDefinition = unitDefinitions[u.kind];
      if (!definition.weapon) continue;
      const stats = unitStats[u.kind];
      const movement = u.hasMoved ? 0 : stats.movement;
      const reach = Math.max(...[stats, definition.secondaryWeapon].map((w) => (w ? w.range[1] + (w.indirect ? 0 : movement) : 0)));
      reachGap = Math.min(reachGap ?? Infinity, manhattanDistance(u.position, enemy.position) - reach);
    }
    if (applied.type === 'attack' && applied.targetId === targetId && applied.unitId !== claim.unitId) actual.push(step);
    for (const option of optionsFor(frame, claim, targetId)) {
      const previous = best.get(option.unitId);
      if (previous && ((previous.onSite && !onSite) || (previous.onSite === onSite && previous.option.damage >= option.damage))) continue;
      best.set(option.unitId, { option, onSite, selected: applied, winner: ranked.find((c) => c.command === applied)?.score, probe: probe(state, claim.actor, option) });
    }
  }
  const choices = [...best.values()];
  const reason = actual.length ? 'supported' : choices.some((c) => c.onSite) ? 'available' : choices.length ? 'before-arrival' : visibleSteps ? 'no-option' : 'unseen';
  return {
    reason,
    turnStart: turn[0]?.step,
    turnEnd: turn.at(-1)?.step,
    visibleSteps,
    onSiteSteps,
    lastSeen,
    reachGap,
    distance: lastSeen && manhattanDistance(lastSeen, claim.at),
    actual,
    choices,
  };
}

export class SupportTracker {
  private turns = new Map<Claim['actor'], Frame[]>();
  private active = new Map<string, Claim>();
  record(frame: Frame, next: FourArmyState, ended: ReturnType<ClaimTracker['step']>) {
    const { observation: o, step, applied: c, state } = frame;
    const actor = o.viewer;
    let turn = this.turns.get(actor);
    if (!turn || turn[0]?.observation.round.round !== o.round.round) {
      turn = [];
      this.turns.set(actor, turn);
    }
    turn.push(frame);
    if (c.type === 'capture' && !this.active.has(c.unitId)) {
      const at = o.units.find((u) => u.id === c.unitId)?.position;
      const tile = at && o.board.terrain[at.y]?.[at.x];
      if (at && tile?.kind === 'capital' && tile.owner && !alliedArmies(o.match, tile.owner, actor)) {
        this.active.set(c.unitId, { actor, unitId: c.unitId, at, start: step, ...(!samePosition(at, o.capitals[tile.owner]) && { former: true }) });
      }
    }
    const claim = c.type === 'attack' ? this.active.get(c.targetId) : undefined;
    for (const event of ended) this.active.delete(event.unitId);
    if (c.type !== 'attack' || !claim) return;
    return this.hit(claim, c, state, next);
  }
  private hit(claim: Claim, c: Attack, state: FourArmyState, next: FourArmyState) {
    const enemy = state.units.find((u) => u.id === c.unitId)!;
    const target = state.units.find((u) => u.id === claim.unitId)!;
    const after = next.units.find((u) => u.id === target.id);
    return {
      claim,
      attacker: enemy.id,
      kind: enemy.kind,
      position: enemy.position,
      before: target.hp,
      after: after?.hp ?? 0,
      ...inspectSupport(this.turns.get(claim.actor)!, claim, enemy.id),
    };
  }
}

// A single preselected move for an offline comparison. No search or selection
// based on later hits inside the planner.
export function supportMove(spec: string) {
  const parts = spec.split(',');
  if (parts.length !== 4 || !/^[1-9]\d*$/.test(parts[0]!) || !/^u\d+$/.test(parts[1]!) || !parts.slice(2).every((p) => /^\d+$/.test(p))) throw Error('Expected step,unitId,x,y');
  const step = Number(parts[0]),
    unitId = parts[1]!,
    x = Number(parts[2]),
    y = Number(parts[3]);
  if (![step, x, y].every(Number.isSafeInteger)) throw Error('Invalid support move');
  return { step, unitId, x, y };
}

export function overrideMove(o: FourArmyObservation, original: FourArmyCommand, ranked: ScoredOrder[], requested: ReturnType<typeof supportMove>) {
  if (
    (original.type !== 'move' && original.type !== 'capture') ||
    original.unitId !== requested.unitId ||
    (original.type === 'move' && samePosition(original.destination, requested))
  )
    throw Error('Expected a different move or capture by the same unit');
  if (original.type === 'capture') {
    const at = o.units.find((u) => u.id === original.unitId)?.position;
    if (!at || o.board.terrain[at.y]?.[at.x]?.kind === 'capital') throw Error('Cannot substitute a capital capture');
  }
  const candidate = ranked.find(({ command: c }) => c.type === 'move' && c.unitId === requested.unitId && samePosition(c.destination, requested));
  if (!candidate || !isObservedFourArmyCommand(o, candidate.command)) throw Error('Support move is not an observed ranked option');
  return { command: candidate.command, originalCommand: original, supportMove: candidate };
}
