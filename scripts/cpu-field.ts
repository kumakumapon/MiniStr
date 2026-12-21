import { losesLastShot, preferCapital, securesEntry } from './cpu-field-horizon';
import { controlMap, controls, threeArmyControl, threeControls } from './cpu-field-controls';
import { isObservedFourArmyCommand, rejectedFourArmyCpuOrder } from '../src/ai/fourArmyCpu';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { reachablePositions } from '../src/game/commands';
import { isPropertyTerrainKind } from '../src/game/facilities';
import { applyFourArmyCommand, type FourArmyState, type FourArmyMap, type FourArmyCommand, type FourArmyObservation } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { positionKey, samePosition } from '../src/game/terrain';
import type { Position } from '../src/game/types';
import { unitStats } from '../src/game/units';
import type { ScoredOrder } from './cpu-diagnostics';
import { OpeningTrial, shots } from './cpu-opening-trial';
import { visibleShots } from './cpu-operation-forecast';
import type { OperationPlanner } from './cpu-operations';
import { entryAdvice } from './cpu-scout';

export const fieldModes = [
  'v26',
  'keep',
  'protect',
  'assets',
  'gun',
  'damage',
  'reserve',
  'units',
  'land',
  'both',
  'combined',
  ...controls,
  ...threeControls,
  'overtime',
  'capital',
  'horizon',
  'cover',
];
type Move = Extract<FourArmyCommand, { type: 'move' }>;
type Inspection = ReturnType<OperationPlanner['inspect']>;
function property(o: FourArmyObservation, p: Position) {
  const tile = o.board.terrain[p.y]![p.x]!;
  return isPropertyTerrainKind(tile.kind) && (!tile.owner || !alliedArmies(o.match, o.viewer, tile.owner));
}

// Use the same observation on both sides. The entering unit also vacates its old tile.
export function projectedDamage(o: FourArmyObservation, id: string, p: Position) {
  const units = o.units.map((u) => (u.id === id ? { ...u, position: p } : u));
  const pair = visibleShots({ ...o, units }, id).pair;
  return pair.reduce((total, s) => total + s.damage, 0);
}

export function preserveAssets(o: FourArmyObservation, c: Move, inspection: Inspection) {
  const plan = inspection.plan;
  if (!plan || inspection.reason !== 'feasible' || plan.unitId === c.unitId || plan.forward.length !== 1 || plan.forward[0] !== positionKey(c.destination)) return;
  const leader = o.units.find((u) => u.id === plan.unitId);
  if (!leader?.position || leader.hasActed || leader.hasMoved) return;
  const advance: Move = { ...c, unitId: leader.id };
  if (!isObservedFourArmyCommand(o, advance)) return;
  // Exclude the leader's current and reachable unclaimed properties, and
  // avoid taking a property away from the other mover.
  const other = o.units.find((u) => u.id === c.unitId)!;
  if (
    (unitStats[other.kind].capturePower && property(o, c.destination)) ||
    property(o, leader.position) ||
    reachablePositions(fourArmyPlanningView(o), leader.id).some((p) => property(o, p) && !samePosition(p, c.destination))
  )
    return 'property';
  const remaining = shots(o, leader.id, c.destination);
  if ([...shots(o, leader.id)].some((id) => !remaining.has(id))) return 'shot';
  return advance;
}

export class FieldTrial {
  readonly stats = {
    leaders: 0,
    conflicts: 0,
    moves: 0,
    forward: 0,
    slack: 0,
    protectedShot: 0,
    entry: 0,
    priority: 0,
    property: 0,
    shot: 0,
    checks: 0,
    defer: 0,
    saved: 0,
    released: 0,
    here: 0,
    there: 0,
  };
  private last = new Map<string, number>();
  private held = new Set<string>();
  private turn = '';
  private leader?: Inspection['plan'];
  private opening = new OpeningTrial('protect');
  constructor(readonly mode: string) {
    if (!fieldModes.includes(mode)) throw Error('Invalid mode');
  }
  setup(map: FourArmyMap) {
    if (threeControls.includes(this.mode)) return threeArmyControl(map, this.mode);
    if (controls.includes(this.mode)) return controlMap(map, this.mode);
    const units = this.mode === 'units' || this.mode === 'both' ? map.units.filter((u) => u.kind === 'infantry' || u.kind === 'artillery') : map.units;
    const terrain =
      this.mode === 'land' || this.mode === 'both'
        ? map.board.terrain.map((row) => row.map((t) => (['forest', 'road', 'mountain', 'swamp'].includes(t.kind) ? { kind: 'plain' as const } : t)))
        : map.board.terrain;
    return { ...map, units, board: { ...map.board, terrain } };
  }
  // Hide only the last charge from ordinary scoring. Re-evaluate the chosen
  // move after any actual scan, using a new observation on the next decision.
  ordinary(o: FourArmyObservation) {
    if (this.mode !== 'reserve' || o.extensions?.recon.remaining !== 1) return o;
    if (!this.held.has(o.viewer)) {
      this.held.add(o.viewer);
      this.stats.saved++;
    }
    return { ...o, extensions: { ...o.extensions, recon: { ...o.extensions.recon, remaining: 0 } } };
  }
  choose(o: FourArmyObservation, c: FourArmyCommand, ranked: ScoredOrder[], planner: OperationPlanner, inspection: Inspection, deadline: number): FourArmyCommand {
    if (this.mode === 'capital') return preferCapital(o, c, planner, deadline);
    if (this.mode === 'protect') return this.opening.select(o, c, ranked, planner, inspection, deadline).command ?? c;
    const key = o.viewer + '/' + o.round.round;
    const prioritize = this.mode === 'cover' || this.mode === 'assets' || this.mode === 'combined';
    if (prioritize && key !== this.turn) {
      this.turn = key;
      this.leader = inspection.reason === 'feasible' && inspection.plan?.forward.length ? inspection.plan : undefined;
      if (this.leader) this.stats.leaders++;
    }
    if (c.type !== 'move') return c;
    if (prioritize && this.leader && this.leader.unitId !== c.unitId) {
      const result = preserveAssets(o, c, planner.inspect(o, deadline, this.leader));
      if (result) this.stats.conflicts++;
      if (typeof result === 'string') this.stats[result]++;
      else if (result) {
        if (this.mode === 'cover' && losesLastShot(o, c, result)) {
          this.stats.protectedShot++;
          return c;
        }
        this.stats.priority++;
        c = result;
      }
    }
    if (!['gun', 'damage', 'reserve', 'combined', 'horizon'].includes(this.mode)) return c;
    return this.checkEntry(o, c, planner, deadline);
  }
  private checkEntry(o: FourArmyObservation, c: Move, planner: OperationPlanner, deadline: number): FourArmyCommand {
    const unit = o.units.find((u) => u.id === c.unitId)!;
    if (!unit.position || !unitStats[unit.kind].capturePower || unit.hasMoved || unit.hasActed) return c;
    this.stats.moves++;
    const plan = planner.inspect(o, deadline, { unitId: unit.id });
    if (plan.reason !== 'feasible' || !plan.plan || !plan.plan.forward.includes(positionKey(c.destination))) return c;
    this.stats.forward++;
    const actor = o.viewer;
    if (this.mode === 'reserve' && o.extensions?.recon.remaining === 1 && plan.plan.turns <= 2 && !o.extensions.recon.centers.some((p) => samePosition(p, c.destination))) {
      const scan = { actor, type: 'recon', center: c.destination } as const;
      if (isObservedFourArmyCommand(o, scan)) {
        this.stats.released++;
        return scan;
      }
    }
    if (plan.plan.finish >= deadline || this.last.get(unit.id) === o.round.round - 1) return c;
    this.stats.slack++;
    const risk = entryAdvice(o, unit.id, c.destination, deadline);
    if (risk.reason !== 'defer') return c;
    this.stats.checks++;
    if (this.mode !== 'gun') {
      const here = projectedDamage(o, unit.id, unit.position),
        there = projectedDamage(o, unit.id, c.destination);
      this.stats.here += here;
      this.stats.there += there;
      if (Math.min(here, unit.hp) >= Math.min(there, unit.hp)) return c;
    }
    if (this.mode === 'horizon' && securesEntry(o, c, planner, plan.plan, deadline)) {
      this.stats.entry++;
      return c;
    }
    const wait = { actor, unitId: unit.id, type: 'wait' } as const;
    if (!isObservedFourArmyCommand(o, wait)) return c;
    this.last.set(unit.id, o.round.round);
    this.stats.defer++;
    return wait;
  }
}

// Resolve a production collision only after the CPU has chosen its command.
// The selector must never learn that an unseen enemy occupies a factory.
export function applyFieldOrder(state: FourArmyState, command: FourArmyCommand) {
  const result = applyFourArmyCommand(state, command);
  if (result.ok) return { applied: command, next: result.value };
  if (command.type !== 'produce' || result.error !== 'Production facility is occupied') throw Error(result.error);
  const applied = rejectedFourArmyCpuOrder(command);
  const fallback = applyFourArmyCommand(state, applied);
  if (!fallback.ok) throw Error(fallback.error);
  return { applied, next: fallback.value };
}
