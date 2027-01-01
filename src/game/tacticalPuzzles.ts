import { reachablePositions } from './commands';
import { applyGameCommand, type GameCommand } from './session';
import { createBoard, createGameState, unitAt } from './state';
import { manhattanDistance, samePosition } from './terrain';
import { isDeployedUnit, isGameOver, SEA_AIR_RULE_VERSION, type GameState, type PlayerId, type Position, type Unit, type UnitKind } from './types';

interface Puzzle {
  id:
    | 'crossfire'
    | 'landing'
    | 'factory'
    | 'relief'
    | 'supply'
    | 'pincer'
    | 'range'
    | 'convoy'
    | 'bridgehead'
    | 'siege'
    | 'relay'
    | 'breach'
    | 'screen'
    | 'counter'
    | 'aircover'
    | 'scramble'
    | 'airfield'
    | 'harbor';
  orders: number;
  turns: number;
  target?: Position;
  create(): GameState;
  cleared(state: GameState): boolean;
}

function unit(id: string, owner: PlayerId, kind: UnitKind, x: number, y: number, hp = 100): Unit {
  return { id, owner, kind, position: { x, y }, hp, hasMoved: false, hasActed: false };
}

function setup(units: Unit[]): GameState {
  return { ...createGameState(createBoard(6, 4), 471), ruleVersion: SEA_AIR_RULE_VERSION, units };
}

function cargo(id: string, kind: UnitKind, embarkedIn: string): Unit {
  return { id, kind, embarkedIn, owner: 'red', hp: 100, hasMoved: false, hasActed: false };
}

const beach = { x: 5, y: 1 };
const factory = { x: 4, y: 1 };

/** Short, deterministic open-board problems. There is no scenario ID, save or AI session. */
export const tacticalPuzzles: readonly Puzzle[] = [
  {
    id: 'crossfire',
    orders: 2,
    turns: 1,
    create() {
      const state = setup([
        unit('guns', 'red', 'artillery', 0, 0),
        unit('armor', 'red', 'tank', 3, 1),
        unit('north', 'blue', 'infantry', 3, 0, 30),
        unit('east', 'blue', 'infantry', 4, 1, 30),
      ]);
      const rows = state.board.terrain;
      rows.forEach((row, y) => {
        row[2] = { kind: y === 1 ? 'road' : 'sea' };
        row[5] = { kind: y < 2 ? 'forest' : 'mountain' };
      });
      rows[1] = rows[1]!.map(() => ({ kind: 'road' }));
      rows[2]![0] = { kind: 'forest' };
      rows[3]![1] = { kind: 'forest' };
      rows[3]![4] = { kind: 'forest' };
      return state;
    },
    cleared: (state) => !state.units.some((u) => u.owner === 'blue'),
  },
  {
    id: 'landing',
    orders: 3,
    turns: 1,
    target: beach,
    create() {
      const state = setup([
        unit('escort', 'red', 'destroyer', 4, 2),
        unit('ship', 'red', 'landingShip', 0, 1),
        cargo('marines', 'infantry', 'ship'),
        unit('blockade', 'blue', 'destroyer', 4, 1, 20),
        unit('guard', 'blue', 'infantry', 5, 3),
      ]);
      state.board.terrain.forEach((row, y) => {
        row.forEach((_, x) => {
          row[x] = { kind: x === 5 ? (y === beach.y ? 'beach' : y === 0 ? 'mountain' : 'plain') : 'sea' };
        });
      });
      state.board.terrain[3]![1] = { kind: 'forest' };
      state.board.terrain[3]![2] = { kind: 'beach' };
      return state;
    },
    cleared: (state) => unitAt(state, beach)?.id === 'marines',
  },
  {
    id: 'factory',
    orders: 5,
    turns: 2,
    target: factory,
    create() {
      const state = setup([
        unit('rifles', 'red', 'infantry', 1, 1),
        unit('guns', 'red', 'artillery', 2, 3),
        unit('patrol', 'blue', 'infantry', 3, 1, 30),
        unit('reserve', 'blue', 'tank', 5, 3),
      ]);
      const rows = state.board.terrain;
      rows[1] = rows[1]!.map(() => ({ kind: 'road' }));
      rows[factory.y]![factory.x] = { kind: 'factory', owner: 'blue', capturePoints: 20 };
      for (const y of [0, 2]) {
        rows[y]![1] = { kind: 'forest' };
        rows[y]![2] = { kind: 'mountain' };
        rows[y]![3] = { kind: 'mountain' };
        rows[y]![4] = { kind: 'forest' };
      }
      return state;
    },
    cleared: (state) => state.board.terrain[factory.y]![factory.x]!.owner === 'red',
  },

  {
    id: 'relief',
    orders: 2,
    turns: 1,
    target: { x: 4, y: 1 },
    create() {
      const state = setup([
        unit('scout', 'red', 'infantry', 1, 1),
        unit('tank', 'red', 'tank', 2, 2),
        unit('block', 'blue', 'infantry', 2, 1, 20),
        unit('guard', 'blue', 'tank', 5, 3),
      ]);
      for (const y of [0, 2, 3]) state.board.terrain[y]![3] = { kind: 'sea' };
      state.board.terrain[1]![4] = { kind: 'city', owner: 'red' };
      return state;
    },
    cleared: (s) => unitAt(s, { x: 4, y: 1 })?.id === 'scout',
  },
  {
    id: 'supply',
    orders: 3,
    turns: 2,
    target: { x: 5, y: 1 },
    create() {
      const state = setup([{ ...unit('spear', 'red', 'tank', 1, 1), fuel: 0 }, unit('supply', 'red', 'apc', 0, 3), unit('enemy', 'blue', 'tank', 5, 3)]);
      state.board.terrain[1]![5] = { kind: 'city', owner: 'red' };
      return state;
    },
    cleared: (s) => unitAt(s, { x: 5, y: 1 })?.id === 'spear',
  },
  {
    id: 'pincer',
    orders: 3,
    turns: 1,
    create() {
      const state = setup([
        unit('left', 'red', 'tank', 0, 1),
        unit('right', 'red', 'artillery', 5, 3),
        unit('west', 'blue', 'infantry', 2, 1, 25),
        unit('east', 'blue', 'infantry', 5, 1, 25),
      ]);
      for (const row of state.board.terrain) row[3] = { kind: 'sea' };
      return state;
    },
    cleared: (s) => !s.units.some((u) => u.owner === 'blue'),
  },
  {
    id: 'range',
    orders: 1,
    turns: 1,
    create() {
      return setup([unit('gun', 'red', 'artillery', 0, 1), unit('guard', 'blue', 'infantry', 3, 1, 20), unit('decoy', 'blue', 'tank', 2, 1)]);
    },
    cleared: (s) => !s.units.some((u) => u.id === 'guard'),
  },
  {
    id: 'convoy',
    orders: 4,
    turns: 2,
    target: { x: 5, y: 1 },
    create() {
      const s = setup([
        unit('gun', 'red', 'artillery', 0, 1),
        unit('truck', 'red', 'apc', 0, 3),
        { ...unit('armor', 'red', 'tank', 1, 1), fuel: 0 },
        unit('block', 'blue', 'infantry', 3, 1, 20),
        unit('guard', 'blue', 'tank', 5, 3),
      ]);
      for (let x = 2; x < 5; x++) for (const y of [0, 2, 3]) s.board.terrain[y]![x] = { kind: 'sea' };
      s.board.terrain[1]![5] = { kind: 'city', owner: 'red' };
      return s;
    },
    cleared: (s) => unitAt(s, { x: 5, y: 1 })?.id === 'armor',
  },
  {
    id: 'bridgehead',
    orders: 8,
    turns: 3,
    target: { x: 5, y: 2 },
    create() {
      const s = tacticalPuzzles.find((p) => p.id === 'landing')!.create();
      s.board.terrain[2]![5] = { kind: 'city', owner: 'blue', capturePoints: 20 };
      return s;
    },
    cleared: (s) => s.board.terrain[2]![5]!.owner === 'red',
  },
  {
    id: 'siege',
    orders: 7,
    turns: 2,
    target: factory,
    create() {
      const s = tacticalPuzzles.find((p) => p.id === 'factory')!.create();
      s.units.push(unit('tank', 'red', 'tank', 2, 2), unit('bunker', 'blue', 'infantry', 2, 1, 20));
      s.board.terrain[2]![2] = { kind: 'plain' };
      return s;
    },
    cleared: (s) => s.board.terrain[1]![4]!.owner === 'red',
  },
  {
    id: 'relay',
    turns: 2,
    orders: 3,
    target: { x: 5, y: 0 },
    create() {
      const s = setup([unit('runner', 'red', 'infantry', 0, 0), unit('sentry', 'blue', 'tank', 5, 3)]);
      s.board.terrain[0]![5] = { kind: 'city', owner: 'red' };
      return s;
    },
    cleared: (s) => unitAt(s, { x: 5, y: 0 })?.id === 'runner',
  },
  {
    id: 'breach',
    turns: 1,
    orders: 4,
    target: { x: 4, y: 2 },
    create() {
      return setup([
        unit('gun', 'red', 'artillery', 0, 1),
        unit('tank', 'red', 'tank', 3, 3),
        unit('foot', 'red', 'infantry', 1, 2),
        unit('road', 'blue', 'infantry', 2, 2, 20),
        unit('gate', 'blue', 'infantry', 3, 2, 20),
        unit('sentry', 'blue', 'tank', 5, 0),
      ]);
    },
    cleared: (s) => unitAt(s, { x: 4, y: 2 })?.id === 'foot',
  },
  {
    id: 'screen',
    orders: 3,
    turns: 1,
    target: { x: 1, y: 2 },
    create() {
      return setup([
        unit('evac', 'red', 'infantry', 4, 2),
        unit('armor', 'red', 'tank', 2, 3),
        unit('gun', 'red', 'artillery', 5, 1),
        unit('enemy1', 'blue', 'infantry', 2, 2, 20),
        unit('enemy2', 'blue', 'infantry', 3, 2, 20),
        unit('enemy3', 'blue', 'tank', 0, 0),
      ]);
    },
    cleared: (s) => unitAt(s, { x: 1, y: 2 })?.id === 'evac',
  },
  {
    id: 'counter',
    orders: 4,
    turns: 1,
    create() {
      return setup([unit('north', 'red', 'tank', 0, 0), unit('south', 'red', 'tank', 5, 3), unit('a', 'blue', 'infantry', 2, 0, 20), unit('b', 'blue', 'infantry', 3, 3, 20)]);
    },
    cleared: (s) => !s.units.some((u) => u.owner === 'blue'),
  },
  {
    id: 'aircover',
    orders: 5,
    turns: 1,
    target: beach,
    create() {
      const s = tacticalPuzzles.find((p) => p.id === 'landing')!.create();
      s.units.push(unit('wing', 'red', 'bomber', 1, 0), unit('armor', 'blue', 'tank', 5, 1, 75));
      return s;
    },
    cleared: (s) => unitAt(s, beach)?.id === 'marines',
  },
  {
    id: 'scramble',
    orders: 5,
    turns: 2,
    create() {
      const s = setup([
        unit('deck', 'red', 'carrier', 0, 1),
        cargo('jet', 'fighter', 'deck'),
        unit('guns', 'red', 'battleship', 0, 3),
        unit('block', 'blue', 'destroyer', 2, 1, 70),
        unit('raid', 'blue', 'bomber', 5, 1, 90),
      ]);
      for (const row of s.board.terrain) for (let x = 0; x < 4; x++) row[x] = { kind: 'sea' };
      s.board.terrain[0]![4] = { kind: 'mountain' };
      s.board.terrain[2]![4] = { kind: 'forest' };
      return s;
    },
    cleared: (s) => !s.units.some((u) => u.owner === 'blue'),
  },
  {
    id: 'airfield',
    orders: 8,
    turns: 3,
    target: factory,
    create() {
      const s = setup([
        unit('lift', 'red', 'transportHelicopter', 0, 1),
        cargo('foot', 'infantry', 'lift'),
        unit('wing', 'red', 'helicopter', 2, 3),
        unit('guard', 'blue', 'infantry', 4, 1, 40),
        unit('reserve', 'blue', 'tank', 5, 3),
      ]);
      for (const row of s.board.terrain) {
        row[1] = { kind: 'mountain' };
        row[2] = { kind: 'sea' };
        row[3] = { kind: 'mountain' };
      }
      s.board.terrain[1]![4] = { kind: 'airport', owner: 'blue', capturePoints: 20 };
      return s;
    },
    cleared: (s) => s.board.terrain[1]![4]!.owner === 'red',
  },
  {
    id: 'harbor',
    orders: 10,
    turns: 3,
    target: { x: 5, y: 2 },
    create() {
      const s = setup([
        unit('deck', 'red', 'carrier', 0, 3),
        cargo('wing', 'bomber', 'deck'),
        unit('ship', 'red', 'landingShip', 0, 1),
        cargo('foot', 'infantry', 'ship'),
        unit('guard', 'blue', 'tank', 5, 2, 75),
        unit('reserve', 'blue', 'infantry', 5, 3),
      ]);
      for (const row of s.board.terrain) for (let x = 0; x < 5; x++) row[x] = { kind: 'sea' };
      s.board.terrain[0]![5] = { kind: 'mountain' };
      s.board.terrain[1]![5] = { kind: 'beach' };
      s.board.terrain[2]![5] = { kind: 'port', owner: 'blue', capturePoints: 20 };
      return s;
    },
    cleared: (s) => s.board.terrain[2]![5]!.owner === 'red',
  },
];

type PuzzleCommand = Extract<GameCommand, { type: 'move' | 'attack' | 'deployCargo' | 'disembark' | 'capture' }>;
export const isUnloading = (command: PuzzleCommand) => command.type === 'deployCargo' || command.type === 'disembark';
interface PuzzleOption {
  position: Position;
  command: PuzzleCommand;
}

/** Produce choices from game rules, not a walkthrough. Invalid taps cannot consume orders. */
function options(state: GameState, id: string): PuzzleOption[] {
  const actor = state.units.find((u) => u.id === id);
  if (!actor || actor.owner !== 'red' || !isDeployedUnit(actor) || actor.hasActed) return [];
  const choices: PuzzleOption[] = [];
  const offer = (position: Position, command: PuzzleCommand) => {
    if (applyGameCommand(state, command).ok) choices.push({ position, command });
  };
  if (!actor.hasMoved) {
    for (const destination of reachablePositions(state, id)) {
      choices.push({ position: destination, command: { type: 'move', unitId: id, destination } });
    }
  }
  for (const target of state.units) {
    if (target.owner === 'blue' && isDeployedUnit(target)) offer(target.position, { type: 'attack', unitId: id, targetId: target.id });
    if (target.embarkedIn === id) {
      state.board.terrain.forEach((row, y) =>
        row.forEach((_, x) => {
          const destination = { x, y };
          if (manhattanDistance(actor.position, destination) === 1) {
            if (actor.kind === 'transportHelicopter') offer(destination, { type: 'disembark', transportId: id, destination });
            else offer(destination, { type: 'deployCargo', transportId: id, deployments: [{ unitId: target.id, destination }] });
          }
        }),
      );
    }
  }
  offer(actor.position, { type: 'capture', unitId: id });
  return choices;
}

// Generate the legal choices once per order. Rendering, selection and undo
// can then reuse them without re-running movement searches or combat.
function frame(state: GameState) {
  const legal = new Map<string, readonly PuzzleOption[]>();
  for (const unit of state.units) {
    const choices = options(state, unit.id);
    if (choices.length) legal.set(unit.id, choices);
  }
  return { state, legal };
}

/** Immutable game snapshots make one undo restore the exact roll, cargo and turn upkeep. */
export class TacticalPuzzle {
  private history: ReturnType<typeof frame>[];
  readonly puzzle: Puzzle;
  constructor(puzzle: Puzzle) {
    this.puzzle = puzzle;
    this.history = [frame(puzzle.create())];
  }
  private get current() {
    return this.history[this.history.length - 1]!;
  }
  get state(): GameState {
    return this.current.state;
  }
  get remaining() {
    return this.puzzle.orders - (this.history.length - 1);
  }
  get canUndo() {
    return this.history.length > 1;
  }
  get outcome(): 'playing' | 'cleared' | 'spent' | 'stuck' {
    if (this.puzzle.cleared(this.state)) return 'cleared';
    if (!this.remaining) return 'spent';
    if (isGameOver(this.state)) return 'stuck';
    return this.state.turn < this.puzzle.turns || this.current.legal.size ? 'playing' : 'stuck';
  }
  get canEndTurn() {
    return this.state.turn < this.puzzle.turns && this.outcome === 'playing';
  }
  choices(id: string) {
    return this.outcome === 'playing' ? (this.current.legal.get(id) ?? []) : [];
  }
  act(id: string, position: Position, unload = false): boolean {
    const choice = this.choices(id).find((c) => samePosition(c.position, position) && (!unload || isUnloading(c.command)));
    if (!choice) return false;
    const result = applyGameCommand(this.state, choice.command);
    if (!result.ok) return false;
    this.history.push(frame(result.value));
    return true;
  }
  endTurn(): boolean {
    if (!this.canEndTurn) return false;
    // Blue always holds. Its pass is part of the same player order and undo.
    const blue = applyGameCommand(this.state, { type: 'endTurn' });
    if (!blue.ok) return false;
    const red = applyGameCommand(blue.value, { type: 'endTurn' });
    if (!red.ok) return false;
    this.history.push(frame(red.value));
    return true;
  }
  undo() {
    if (this.canUndo) this.history.pop();
  }
  retry() {
    this.history.length = 1;
  }
}

export const PUZZLE_PROGRESS_KEY = 'ministr.puzzle.clear';
export function puzzleProgress(raw: string): Map<string, number> | undefined {
  if (raw.length > 1024) return;
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list) || list.length > tacticalPuzzles.length) return;
    const records = new Map<string, number>();
    for (const entry of list) {
      const pair = Array.isArray(entry);
      if (pair && entry.length !== 2) return;
      const id = pair ? entry[0] : entry;
      const n = pair ? entry[1] : 0;
      const puzzle = tacticalPuzzles.find((p) => p.id === id);
      if (!puzzle || records.has(id) || !Number.isInteger(n) || n < 0 || n > puzzle.orders) return;
      records.set(id, n);
    }
    return records;
  } catch {
    return;
  }
}
