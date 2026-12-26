import { selectCombatWeapon } from '../game/combat';
import { isPropertyTerrainKind } from '../game/facilities';
import { visiblePositions } from '../game/fog';
import type { FourArmyObservation } from '../game/fourArmyEngine';
import { positionKey } from '../game/terrain';
import { knownThreatBoard, visibleEnemyThreats } from '../game/threat';
import { isDeployedUnit, type GameState, type PlayerId, type Position, type TerrainKind } from '../game/types';
import type { TurnReport } from './turnReport';

export type MapLayer = 'capture' | 'battle' | 'ready' | 'danger';
type Team = 'friendly' | 'hostile' | 'neutral';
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
        cell.capturing = !fog && (tile.capturePoints ?? 20) < 20;
      }
      return cell;
    }),
  );
  const at = (p: Position) => cells[p.y * width + p.x]!;
  const units = state.units.filter(isDeployedUnit);
  const ready = active ? units.filter((u) => own.has(u.id) && !u.hasActed) : [];
  for (const u of units) {
    const cell = at(u.position);
    const mine = own.has(u.id);
    if (cell.fog && !mine) continue;
    if (u.owner === side) {
      cell.unit = mine ? 'self' : 'ally';
      cell.ready = mine && active && !u.hasActed;
    } else {
      cell.unit = 'enemy';
      cell.target = ready.some((friend) => selectCombatWeapon(state, friend, u).ok);
    }
  }
  // Last report markers are historic facts, never guesses at present occupancy.
  for (const item of report.items) {
    if (!item.position || !item.marker) continue;
    const cell = at(item.position);
    if (item.marker === 'damage') cell.damage = true;
    else cell.changed = true;
  }
  return { width, height, cells };
}

export function classicMiniMap(state: GameState, viewer: PlayerId): MiniMapSource {
  return {
    viewer,
    key: state,
    read: (report) => {
      const known = knownThreatBoard(state, viewer);
      const visible = new Set(visiblePositions(state, viewer).map(positionKey));
      const own = new Set(known.units.filter((u) => u.owner === viewer).map((u) => u.id));
      return snapshot(known, viewer, visible, own, state.activePlayer === viewer, visibleEnemyThreats(state, viewer), report);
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
      return snapshot(projection, 'red', visible, own, active, danger(), report);
    },
  };
}

export function pointAt(map: Pick<MiniBoard, 'width' | 'height'>, x: number, y: number) {
  return { x: Math.max(0, Math.min(map.width - 1, Math.floor(x * map.width))), y: Math.max(0, Math.min(map.height - 1, Math.floor(y * map.height))) };
}
