import type { AllyRequests } from './allyRequests';
import { captureProperty, moveUnit, reachablePositions } from '../game/commands';
import { deploymentStepAvailable } from '../game/deploymentStep';
import { samePosition } from '../game/terrain';
import { isDeployedUnit, type GameState, type Position, type DeployedUnit } from '../game/types';
import type { MoveForecast } from './moveForecast';

export type Pin = 'attack' | 'defend' | 'rally';
export type PlanTool = Pin | 'route' | 'edit' | 'erase' | 'virtual';
type Point = { route: number; index: number };
interface Ink {
  pins: { at: Position; kind: Pin }[];
  routes: Position[][];
}

const empty = (): Ink => ({ pins: [], routes: [] });

/** A note contains coordinates and intent only, never a unit or a sighting. */
export class FieldNotes {
  ink = empty();
  hidden = false;
  private undoStack: Ink[] = [];
  get count() {
    return this.ink.pins.length + this.ink.routes.length;
  }
  get undoable() {
    return this.undoStack.length > 0;
  }
  private put(next: Ink) {
    this.undoStack.push(this.ink);
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.ink = next;
    this.hidden = false;
  }
  undo() {
    const last = this.undoStack.pop();
    if (last) {
      this.ink = last;
      this.hidden = false;
    }
  }
  clear() {
    if (this.count) this.put(empty());
  }
  pin(at: Position, kind: Pin) {
    const { pins, routes } = this.ink;
    const rest = pins.filter((p) => !samePosition(p.at, at));
    if (!pins.some((p) => p.kind === kind && samePosition(p.at, at))) rest.push({ at, kind });
    this.put({ pins: rest, routes });
  }
  append(at: Position, start: boolean) {
    const { pins, routes } = this.ink;
    const last = routes.at(-1);
    if (start || !last) this.put({ pins, routes: [...routes, [at]] });
    else if (!samePosition(last.at(-1)!, at)) this.put({ pins, routes: [...routes.slice(0, -1), [...last, at]] });
  }
  find(at: Position): Point | undefined {
    const { pins, routes } = this.ink;
    const pin = pins.findIndex((p) => samePosition(p.at, at));
    if (pin >= 0) return { route: -1, index: pin };
    for (let route = routes.length - 1; route >= 0; route--) {
      const index = routes[route]!.findIndex((p) => samePosition(p, at));
      if (index >= 0) return { route, index };
    }
  }
  /** Omitting the destination erases just this pin or waypoint. */
  change(point: Point, to?: Position) {
    const { pins, routes } = this.ink;
    if (point.route === -1) {
      const pin = pins[point.index]!;
      const keep = pins.filter((p, i) => i !== point.index && (!to || !samePosition(p.at, to)));
      this.put({ pins: to ? [...keep, { at: to, kind: pin.kind }] : keep, routes });
    } else {
      const line = routes[point.route]!.slice();
      if (to) line[point.index] = to;
      else line.splice(point.index, 1);
      this.put({ pins, routes: routes.map((r, i) => (i === point.route ? line : r)).filter((r) => r.length) });
    }
  }
}

/** A fresh copy is built only when the human asks for virtual movement. */
export interface PlanningSource {
  allies?: ReturnType<AllyRequests['planning']>;
  match: object;
  army: string;
  width: number;
  height: number;
  snapshot(): PlanningSnapshot;
}
export interface PlanningSnapshot {
  state: GameState;
  own: ReadonlySet<string>;
  inspect: (state: GameState, id: string, at: Position, en: boolean) => MoveForecast | undefined;
}

/** The enemy roster was filtered before any virtual move. Preserve known
 * blockers even if a moved scout would stop seeing them. There is no command
 * dispatcher, history writer or real-state callback in this interface. */
type TrialStep = { unit: DeployedUnit; target: Position; after: GameState; forecast: MoveForecast };
export class VirtualMoves {
  private readonly before: GameState;
  readonly steps: TrialStep[] = [];
  private alternate?: TrialStep[];
  // Steps are immutable projections of the same restricted snapshot.
  compare() {
    if (!this.steps.length) return;
    this.alternate = this.steps.slice();
    this.clear();
  }
  swap() {
    if (!this.alternate) return;
    const previous = this.alternate;
    this.alternate = this.steps.slice();
    this.clear();
    this.steps.push(...previous);
  }
  summary(alternate = false) {
    const steps = alternate ? this.alternate : this.steps;
    if (!steps) return;
    let exposed = 0,
      damage = 0,
      captures = 0;
    for (const step of steps) {
      if (step.forecast.enemies.length) exposed++;
      damage += step.forecast.sequence?.max ?? step.forecast.damage?.max ?? 0;
      if (captureProperty(step.after, step.unit.id).ok) captures++;
    }
    return { moves: steps.length, exposed, damage, captures };
  }
  selected?: DeployedUnit;
  choices: Position[] = [];
  constructor(private snapshot: PlanningSnapshot) {
    const state = snapshot.state;
    const actor = state.activePlayer;
    const contacts = state.units.filter((u) => u.owner !== actor).map((u) => u.id);
    const tactics = state.tactics && { ...state.tactics, revealed: { red: [], blue: [], [actor]: contacts } };
    this.before = { ...state, tactics, rngSeed: 0 };
  }
  private get state() {
    return this.steps.at(-1)?.after ?? this.before;
  }
  private deselect() {
    this.selected = undefined;
    this.choices = [];
  }
  tap(at: Position, en: boolean) {
    const state = this.state;
    const unit = state.units.find((u) => u.position && samePosition(u.position, at));
    if (unit && this.snapshot.own.has(unit.id) && isDeployedUnit(unit)) {
      if (unit.id === this.selected?.id) {
        this.deselect();
        return 'select';
      }
      if ((unit.hasMoved || unit.hasActed) && !deploymentStepAvailable(state, unit)) return 'spent';
      this.selected = unit;
      this.choices = reachablePositions(state, unit.id);
      return this.choices.length ? 'destination' : 'blocked';
    }
    if (!this.selected) return 'select';
    if (unit || !this.choices.some((q) => samePosition(q, at))) return 'blocked';
    const moved = moveUnit(state, this.selected.id, at);
    if (!moved.ok) return 'blocked';
    const forecast = this.snapshot.inspect(state, this.selected.id, at, en);
    if (!forecast || forecast.aboard) return 'blocked';
    this.steps.push({ unit: this.selected, target: at, after: moved.value, forecast });
    this.deselect();
    return 'moved';
  }
  undo() {
    this.deselect();
    this.steps.pop();
  }
  clear() {
    this.deselect();
    this.steps.length = 0;
  }
}
