import { terrainRules } from '../game/terrain';
import type { Position, TerrainKind } from '../game';

type TerrainGrid = { terrain: readonly (readonly { kind: TerrainKind }[])[] };
type BridgeSite = { position: Position };
type BridgeAxis = 'horizontal' | 'vertical';

const directions = [
  { dx: 0, dy: -1, axis: 'vertical', bit: 1 },
  { dx: 1, dy: 0, axis: 'horizontal', bit: 2 },
  { dx: 0, dy: 1, axis: 'vertical', bit: 4 },
  { dx: -1, dy: 0, axis: 'horizontal', bit: 8 },
] as const;

const key = (x: number, y: number) => `${x},${y}`;
export const STRAIGHT_ROAD = 2 | 8;

export function bridgeAxes(board: TerrainGrid, bridges: readonly BridgeSite[] = []): ReadonlyMap<string, BridgeAxis> {
  const axes = new Map<string, BridgeAxis>();
  for (const {
    position: { x, y },
  } of bridges) {
    if (board.terrain[y]?.[x]?.kind !== 'sea') continue;
    const isBank = (dx: number, dy: number) => {
      const bank = board.terrain[y + dy]?.[x + dx];
      return !!bank && Number.isFinite(terrainRules[bank.kind].movement.tank);
    };
    // A site with two valid axes uses the same east–west default as the classic board.
    if (isBank(-1, 0) && isBank(1, 0)) axes.set(key(x, y), 'horizontal');
    else if (isBank(0, -1) && isBank(0, 1)) axes.set(key(x, y), 'vertical');
  }
  return axes;
}

export function roadMask(board: TerrainGrid, x: number, y: number, bridges?: ReadonlyMap<string, BridgeAxis>): number {
  let mask = 0;
  for (const { dx, dy, axis, bit } of directions) {
    const nx = x + dx;
    const ny = y + dy;
    if (board.terrain[ny]?.[nx]?.kind === 'road' || bridges?.get(key(nx, ny)) === axis) mask |= bit;
  }
  return mask;
}

/** Each stroke meets the edge at its midpoint. The four bends turn through
 * a quarter circle, with the same width at both joins as the bridge deck. */
const throughRoads: Partial<Record<number, string>> = {
  3: 'M32 0V12A20 20 0 0 0 52 32H64',
  5: 'M32 0V64',
  6: 'M64 32H52A20 20 0 0 0 32 52V64',
  9: 'M0 32H12A20 20 0 0 0 32 12V0',
  10: 'M0 32H64',
  12: 'M32 64V52A20 20 0 0 0 12 32H0',
};
const arms = ['M32 0V32V0', 'M64 32H32H64', 'M32 64V32V64', 'M0 32H32H0'];
const entryLines = ['M32 4V13', 'M60 32H51', 'M32 60V51', 'M4 32H13'];

export function roadSurface(mask: number): string {
  const connected = (paths: readonly string[]) => paths.filter((_, index) => mask & (1 << index)).join('');
  const through = throughRoads[mask];
  // Retracing an arm gives it a rounded cap inside the cell. At junctions
  // lane markings stop before the crossing, leaving its center open.
  const path = through ?? (connected(arms) || 'M28 32H36Z');
  const markings = through ? `d="${path}" pathLength="64" stroke-dasharray="8 8" stroke-dashoffset="-4"` : `d="${connected(entryLines) || 'M25 32H39'}"`;
  return `<g fill="none" stroke-linejoin="round" shape-rendering="geometricPrecision"><path stroke="#997b57" stroke-width="32" d="${path}"/><path stroke="#e4c99d" stroke-width="28" d="${path}"/><path stroke="#49515a" stroke-width="24" d="${path}"/><path stroke="#ffedb3" stroke-width="2" ${markings}/></g>`;
}
