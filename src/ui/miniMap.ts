import { selectCombatWeapon } from '../game/combat';
import { isPropertyTerrainKind } from '../game/facilities';
import { visiblePositions } from '../game/fog';
import type { FourArmyObservation } from '../game/fourArmyEngine';
import { supplyStock } from '../game/supplyStock';
import { positionKey } from '../game/terrain';
import { knownThreatBoard, visibleEnemyThreats } from '../game/threat';
import { isSupplyUnit, unitStats } from '../game/units';
import { weaponAmmo, weaponsForUnit } from '../game/weapons';
import {
  isDeployedUnit,
  usesFiniteSupplyRules,
  usesFrontlineRules,
  usesModernRules,
  usesSeaAirRules,
  type Unit,
  type GameState,
  type PlayerId,
  type Position,
  type TerrainKind,
} from '../game/types';
import type { TurnReport } from './turnReport';

export type MapLayer = 'capture' | 'battle' | 'ready' | 'danger' | 'supply' | 'front';
type Team = 'friendly' | 'hostile' | 'neutral';
interface Shortage {
  aboard: boolean;
  fuel?: number;
  primary?: number;
  secondary?: number;
}
export interface MapCell extends Position {
  ground: TerrainKind;
  fog: boolean;
  site?: Team;
  unit?: 'self' | 'ally' | 'enemy';
  ready?: boolean;
  target?: boolean;
  damage?: boolean;
  danger: boolean;
  capturing?: boolean;
  changed?: boolean;
  service?: 'ground' | 'air' | 'sea' | 'all' | 'depot';
  mobile?: 'apc' | 'carrier';
  stock?: number;
  shortages?: Shortage[];
  influence?: 'friendly' | 'hostile' | 'contested';
}
export interface MiniBoard {
  width: number;
  height: number;
  cells: MapCell[];
}
export interface MiniMapSource {
  viewer: string;
  key: object;
  read: (report: TurnReport) => MiniBoard;
}

// The same threshold as the turn report. Check every mounted weapon, including a
// secondary with a different capacity, but never infer a weapon on an unarmed unit.
function markShortages(cell: MapCell, unit: Unit, state: GameState) {
  const low: Shortage = { aboard: !!unit.embarkedIn };
  if (unit.fuel !== undefined && unit.fuel < unitStats[unit.kind].fuel / 3) low.fuel = unit.fuel;
  weaponsForUnit(unit.kind, state).forEach((weapon, index) => {
    const left = weaponAmmo(unit, index === 0 ? 0 : 1);
    if (left < weapon.ammo / 3) low[index === 0 ? 'primary' : 'secondary'] = left;
  });
  if (low.fuel !== undefined || low.primary !== undefined || low.secondary !== undefined) (cell.shortages ??= []).push(low);
}

// Influence is a local estimate from the public map and current contacts. A
// source reaches 25 tiles at most, independent of map size or movement rules.
function markInfluence(board: MiniBoard) {
  const { cells, width, height } = board;
  const friend = new Uint8Array(cells.length).fill(4);
  const enemy = new Uint8Array(cells.length).fill(4);
  for (const source of cells) {
    const friendly = source.site === 'friendly' || source.unit === 'self' || source.unit === 'ally';
    const hostile = source.site === 'hostile' || source.unit === 'enemy';
    if (!friendly && !hostile) continue;
    for (let y = Math.max(0, source.y - 3); y <= Math.min(height - 1, source.y + 3); y++) {
      const dy = Math.abs(y - source.y);
      const reach = 3 - dy;
      for (let x = Math.max(0, source.x - reach); x <= Math.min(width - 1, source.x + reach); x++) {
        const i = y * width + x;
        const d = Math.abs(x - source.x) + dy;
        if (friendly) friend[i] = Math.min(friend[i]!, d);
        if (hostile) enemy[i] = Math.min(enemy[i]!, d);
      }
    }
  }
  cells.forEach((cell, i) => {
    const a = friend[i]!,
      b = enemy[i]!;
    if (a === 4 && b === 4) return;
    cell.influence = a <= 3 && b <= 3 && Math.abs(a - b) <= 1 ? 'contested' : a < b ? 'friendly' : 'hostile';
  });
}

export const supplyWarning = (c: MapCell) => !!c.shortages?.length || c.stock === 0;
export const supplySource = (c: MapCell) => !!c.service || (!!c.mobile && c.stock !== 0);

/** Never inspect a hidden garrison, an opponent's action flags, or a later
 * replay frame. Contacts and threats use the same observation as the board. */
function snapshot(
  state: GameState,
  side: PlayerId,
  visible: ReadonlySet<string>,
  own: ReadonlySet<string>,
  active: boolean,
  danger: ReadonlySet<string>,
  report: TurnReport,
  owns: (x: number, y: number) => boolean,
): MiniBoard {
  const { width, height, terrain } = state.board;
  const cells = terrain.flatMap((row, y) =>
    row.map((tile, x): MapCell => {
      const key = positionKey({ x, y });
      const fog = !visible.has(key);
      const cell: MapCell = { x, y, ground: tile.kind, fog, danger: danger.has(key) };
      // Ownership is public. Capture progress is not.
      if (isPropertyTerrainKind(tile.kind)) {
        cell.site = !tile.owner ? 'neutral' : tile.owner === side ? 'friendly' : 'hostile';
        // Coalition projections combine allied territory for combat. Logistics
        // still belongs exclusively to the original army.
        if (owns(x, y)) {
          if (tile.kind === 'supplyDepot') {
            if (usesFrontlineRules(state)) cell.service = 'depot';
          } else cell.service = !usesModernRules(state) ? 'all' : tile.kind === 'airport' ? 'air' : tile.kind === 'port' ? 'sea' : 'ground';
        }
        cell.capturing = !fog && (tile.capturePoints ?? 20) < 20;
      }
      return cell;
    }),
  );
  const at = (p: Position) => cells[p.y * width + p.x]!;
  const units = state.units.filter(isDeployedUnit);
  const ready = active ? units.filter((u) => own.has(u.id) && !u.hasActed) : [];
  const transports = new Map<string, MapCell>();
  for (const u of units) {
    const cell = at(u.position);
    const mine = own.has(u.id);
    if (cell.fog && !mine) continue;
    if (u.owner === side) {
      cell.unit = mine ? 'self' : 'ally';
      cell.ready = mine && active && !u.hasActed;
      if (mine) {
        transports.set(u.id, cell);
        markShortages(cell, u, state);
        if (usesModernRules(state) && isSupplyUnit(u.kind)) cell.mobile = 'apc';
        if (usesSeaAirRules(state) && u.kind === 'carrier') cell.mobile = 'carrier';
        if (cell.mobile && usesFiniteSupplyRules(state)) cell.stock = supplyStock(u);
      }
    } else {
      cell.unit = 'enemy';
      cell.target = ready.some((friend) => selectCombatWeapon(state, friend, u).ok);
    }
  }
  for (const u of state.units) {
    if (!u.embarkedIn || !own.has(u.id)) continue;
    const carrier = transports.get(u.embarkedIn);
    if (carrier) markShortages(carrier, u, state);
  }
  // Last report markers are historic facts, never guesses at present occupancy.
  for (const item of report.items) {
    if (!item.position || !item.marker) continue;
    const cell = at(item.position);
    if (item.marker === 'damage') cell.damage = true;
    else cell.changed = true;
  }
  const board = { width, height, cells };
  markInfluence(board);
  return board;
}

export function classicMiniMap(state: GameState, viewer: PlayerId): MiniMapSource {
  return {
    viewer,
    key: state,
    read: (report) => {
      const known = knownThreatBoard(state, viewer);
      const visible = new Set(visiblePositions(state, viewer).map(positionKey));
      const own = new Set(known.units.filter((u) => u.owner === viewer).map((u) => u.id));
      return snapshot(
        known,
        viewer,
        visible,
        own,
        state.activePlayer === viewer,
        visibleEnemyThreats(state, viewer),
        report,
        (x, y) => state.board.terrain[y]![x]!.owner === viewer,
      );
    },
  };
}

export function multiMiniMap(observation: FourArmyObservation, danger: () => ReadonlySet<string>, projection: GameState): MiniMapSource {
  const { viewer, round } = observation;
  return {
    viewer,
    key: observation,
    read: (report) => {
      const visible = new Set(observation.visible.map(positionKey));
      const own = new Set(observation.units.filter((u) => u.owner === viewer).map((u) => u.id));
      const active = round.phase === 'active' && round.order[round.index] === viewer;
      return snapshot(projection, 'red', visible, own, active, danger(), report, (x, y) => observation.board.terrain[y]![x]!.owner === viewer);
    },
  };
}

export function pointAt(map: Pick<MiniBoard, 'width' | 'height'>, x: number, y: number) {
  return { x: Math.max(0, Math.min(map.width - 1, Math.floor(x * map.width))), y: Math.max(0, Math.min(map.height - 1, Math.floor(y * map.height))) };
}
