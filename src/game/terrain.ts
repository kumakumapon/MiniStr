import { usesBridgeRules, type Board, type GameState, type Position, type Terrain, type TerrainKind, type UnitKind } from './types';
import { unitDefinitions, unitKinds, type MovementProfile } from './units';

const movementByProfile: Record<TerrainKind, Record<MovementProfile, number>> = {
  supplyDepot: { foot: 1, vehicle: 1, air: 1, sea: Infinity },
  plain: { foot: 1, vehicle: 1, air: 1, sea: Infinity },
  beach: { foot: 1, vehicle: 1, air: 1, sea: Infinity },
  forest: { foot: 1, vehicle: 2, air: 1, sea: Infinity },
  road: { foot: 1, vehicle: 1, air: 1, sea: Infinity },
  mountain: { foot: 2, vehicle: Infinity, air: 1, sea: Infinity },
  swamp: { foot: 1, vehicle: 3, air: 1, sea: Infinity },
  sea: { foot: Infinity, vehicle: Infinity, air: 1, sea: 1 },
  city: { foot: 1, vehicle: 1, air: 1, sea: Infinity },
  factory: { foot: 1, vehicle: 1, air: 1, sea: Infinity },
  airport: { foot: 1, vehicle: 1, air: 1, sea: Infinity },
  port: { foot: 1, vehicle: 1, air: 1, sea: 1 },
  capital: { foot: 1, vehicle: 1, air: 1, sea: Infinity },
};

const unitMovement = (terrain: TerrainKind): Record<UnitKind, number> =>
  Object.fromEntries(unitKinds.map(kind => [kind, movementByProfile[terrain][unitDefinitions[kind].movementProfile]])) as Record<UnitKind, number>;

export const terrainRules: Record<TerrainKind, { movement: Record<UnitKind, number>; defense: number }> = {
  supplyDepot: { movement: unitMovement('supplyDepot'), defense: 1 },
  plain: { movement: unitMovement('plain'), defense: 1 },
  forest: { movement: unitMovement('forest'), defense: 2 },
  road: { movement: unitMovement('road'), defense: 0 },
  mountain: { movement: unitMovement('mountain'), defense: 4 },
  swamp: { movement: unitMovement('swamp'), defense: 1 },
  sea: { movement: unitMovement('sea'), defense: 0 },
  beach: { movement: unitMovement('beach'), defense: 0 },
  city: { movement: unitMovement('city'), defense: 3 },
  factory: { movement: unitMovement('factory'), defense: 3 },
  airport: { movement: unitMovement('airport'), defense: 3 },
  // A port is a coastal facility: infantry can capture it and ships can dock there.
  port: { movement: unitMovement('port'), defense: 3 },
  capital: { movement: unitMovement('capital'), defense: 4 },
};

export const positionKey = ({ x, y }: Position): string => `${x},${y}`;
export const samePosition = (a: Position, b: Position): boolean => a.x === b.x && a.y === b.y;
export const manhattanDistance = (a: Position, b: Position): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function terrainAt(board: Board, position: Position): Terrain | undefined {
  if (position.x < 0 || position.y < 0 || position.x >= board.width || position.y >= board.height) return undefined;
  return board.terrain[position.y]?.[position.x];
}

export function movementCost(board: Board, position: Position, unit: UnitKind): number {
  const terrain = terrainAt(board, position);
  return terrain ? terrainRules[terrain.kind].movement[unit] : Infinity;
}

export function defenseStars(terrain: Terrain): number { return terrainRules[terrain.kind].defense; }

/** Public bridges change ground passage, never the underlying terrain or naval movement. */
export function hasBridge(state: GameState, position: Position): boolean {
  return usesBridgeRules(state) && terrainAt(state.board, position)?.kind === 'sea'
    && !!state.bridges?.some(site => samePosition(site.position, position));
}

export function unitMovementCost(state: GameState, position: Position, unit: UnitKind): number {
  const profile = unitDefinitions[unit].movementProfile;
  return (profile === 'foot' || profile === 'vehicle') && hasBridge(state, position) ? 1 : movementCost(state.board, position, unit);
}
