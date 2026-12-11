import { terrainAt } from './terrain';
import { transportTrials, type GameState, type Position, type TerrainKind, type TransportTrial, type UnitKind } from './types';
export const isTransportTrial = (value: unknown): value is TransportTrial => transportTrials.some((trial) => value === trial);

type TerrainBoard = { width: number; height: number; terrain: { kind: TerrainKind }[][] };
export const orthogonalNeighbors = ({ x, y }: Position): Position[] => [
  { x: x - 1, y },
  { x: x + 1, y },
  { x, y: y - 1 },
  { x, y: y + 1 },
];

/** Derive the playable trial coastline from the recorded scenario. Property and bridge cells retain their terrain. */
export function transportTrialBoard<T extends TerrainBoard>(board: T, trial?: TransportTrial): T {
  if (trial !== 'coastal-beaches-v1') return board;
  return {
    ...board,
    terrain: board.terrain.map((row, y) =>
      row.map((tile, x) => (tile.kind === 'plain' && orthogonalNeighbors({ x, y }).some((p) => board.terrain[p.y]?.[p.x]?.kind === 'sea') ? { ...tile, kind: 'beach' } : tile)),
    ),
  };
}

export function withTransportTrial(state: GameState, trial?: TransportTrial): GameState {
  if (!trial) return state;
  return { ...state, transportTrial: trial, board: transportTrialBoard(state.board, trial) };
}

/** Cargo crosses a port berth or a beach ramp. Ships stay in water or a port. */
export function canUseLandingShore(state: GameState, kind: UnitKind, dock: Position, shore: Position): boolean {
  if (state.transportTrial !== 'coastal-beaches-v1' || kind !== 'landingShip') return true;
  const land = terrainAt(state.board, shore)?.kind;
  return land === 'beach' || land === 'port' || terrainAt(state.board, dock)?.kind === 'port';
}
