import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import { fourArmyCpuOrder } from '../src/ai/fourArmyCpuOrder';
import { movementCosts } from '../src/game/commands';
import type { FourArmyCommand, FourArmyObservation, FourArmyState } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { positionKey, samePosition } from '../src/game/terrain';
import type { GameState } from '../src/game/types';
import { unitStats } from '../src/game/units';
import { walkingTurns, checkEntry } from './cpu-approach';
import type { ScoredOrder } from './cpu-diagnostics';

export const trafficModes = ['baseline', 'first', 'clear', 'both'] as const;
type Mode = (typeof trafficModes)[number];

// Count the same IDs at successive round openings. Do not count the
// terminal partial observation or units produced during the interval.
export class Survival {
  private previous?: FourArmyState;
  readonly all = { exposed: 0, survived: 0 };
  readonly capturers = { exposed: 0, survived: 0 };
  observe(state: FourArmyState) {
    if (state.outcome.type !== 'ongoing' || this.previous?.round.round === state.round.round) return;
    if (this.previous) {
      const live = new Set(state.units.map((u) => u.id));
      for (const unit of this.previous.units) {
        this.all.exposed++;
        if (live.has(unit.id)) this.all.survived++;
        if (unitStats[unit.kind].capturePower) {
          this.capturers.exposed++;
          if (live.has(unit.id)) this.capturers.survived++;
        }
      }
    }
    this.previous = state;
  }
}

// One instance per match. Only the current observation is used to rank orders.
export class TrafficTrial {
  readonly survival = new Survival();
  private cache = new Map<string, Map<string, number>>();
  constructor(readonly mode: Mode) {}
  select(o: FourArmyObservation, normal: FourArmyCommand, ranked: ScoredOrder[]) {
    if (this.mode === 'baseline' || normal.type !== 'move') return {};
    const units = new Map(o.units.map((u) => [u.id, u]));
    const canCapture = (id: string) => unitStats[units.get(id)!.kind].capturePower > 0;
    // Only reorder a non-capturing unit's move. Leave attacks, captures
    // and the normal relative order of capturers untouched.
    if (canCapture(normal.unitId)) return {};
    const targets = o.alive.filter((a) => !alliedArmies(o.match, o.viewer, a)).map((a) => o.capitals[a]);
    const view = fourArmyPlanningView(o);
    const routes = new Map<string, { count: (board: GameState) => number; before: number; closer: (key: string) => boolean }>();
    for (const u of view.units) {
      if (!u.position || units.get(u.id)!.owner !== o.viewer || u.hasMoved || u.hasActed || !canCapture(u.id)) continue;
      const key = JSON.stringify([u.kind, targets, view.bridges]);
      let turns = this.cache.get(key);
      if (!turns) {
        turns = walkingTurns(view, u, targets);
        this.cache.set(key, turns);
      }
      const distance = turns.get(positionKey(u.position));
      if (!distance) continue;
      const closer = (p: string) => (turns.get(p) ?? Infinity) < distance;
      const count = (board: GameState) => Array.from(movementCosts(board, u.id).keys()).filter(closer).length;
      const before = count(view);
      if (before) routes.set(u.id, { count, before, closer });
    }
    if (!routes.size) return {};
    const obstruction = (command: FourArmyCommand) => {
      if (command.type !== 'move' || canCapture(command.unitId)) return;
      const moved = { ...view, units: view.units.map((u) => (u.id === command.unitId ? { ...u, position: command.destination } : u)) };
      for (const [unitId, route] of routes) {
        const after = route.count(moved);
        if (after < route.before) return { unitId, before: route.before, after };
      }
    };
    let selected = normal as FourArmyCommand;
    const block = this.mode === 'first' ? undefined : obstruction(normal);
    if (block) {
      const order = fourArmyCpuOrder(o);
      // Non-positive adjustments cannot lift a candidate below this bound.
      const floor = ranked.find((r) => r.command === normal)!.score - 115;
      const rescored = [];
      for (const r of ranked) {
        if (r.score < floor) break;
        rescored.push({ command: r.command, score: r.score - (obstruction(r.command) ? 115 : 0), key: order.key(r.command) });
      }
      selected = rescored.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key, 'en')).find((r) => isObservedFourArmyCommand(o, r.command))!.command;
    }
    let first = false;
    if (this.mode !== 'clear' && selected.type === 'move' && !canCapture(selected.unitId)) {
      const seen = new Set<string>();
      for (const { command: c } of ranked) {
        if (!('unitId' in c) || !routes.has(c.unitId) || seen.has(c.unitId) || !isObservedFourArmyCommand(o, c)) continue;
        seen.add(c.unitId);
        if (c.type === 'move' && routes.get(c.unitId)!.closer(positionKey(c.destination))) {
          selected = c;
          first = true;
          break;
        }
      }
    }
    if (selected === normal) return {};
    return { command: selected, originalCommand: normal, traffic: { first, block, rank: ranked.findIndex((r) => r.command === selected) + 1 } };
  }
}

// Offline, explicit one-off branch. Do not use the real board to pick a
// destination. Abort rather than silently continuing a failed probe.
export class EntryProbe {
  private unitId?: string;
  completed = false;
  constructor(readonly step: number) {}
  select(step: number, o: FourArmyObservation, state: FourArmyState, normal: FourArmyCommand, ranked: ScoredOrder[]) {
    if (step !== this.step && step !== this.step + 1) return {};
    let command: FourArmyCommand;
    if (step === this.step) {
      if (normal.type !== 'attack' && normal.type !== 'capture') throw Error('Expected attack or capture at entry step');
      const candidate = ranked.find(
        ({ command: c }) =>
          c.type === 'move' &&
          c.unitId === normal.unitId &&
          o.alive.some(
            (a) => !alliedArmies(o.match, o.viewer, a) && samePosition(o.capitals[a], c.destination) && o.board.terrain[c.destination.y]![c.destination.x]!.owner === a,
          ) &&
          isObservedFourArmyCommand(o, c),
      );
      if (!candidate || checkEntry(state, candidate.command) !== 'can-start') throw Error('No executable scored HQ entry');
      command = candidate.command;
      this.unitId = normal.unitId;
    } else {
      if (!this.unitId) throw Error('Missing entry');
      command = { actor: o.viewer, type: 'capture', unitId: this.unitId };
      if (!isObservedFourArmyCommand(o, command)) throw Error('Cannot start capture');
      this.completed = true;
      if (normal.type === 'capture' && normal.unitId === this.unitId) return {};
    }
    return { command, originalCommand: normal };
  }
}
