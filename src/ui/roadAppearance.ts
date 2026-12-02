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

/** The board and miniature draw the same 64-unit shape. Each arm ends at an edge midpoint. */
export function roadSurface(mask: number): string {
  const arms = ['M16 0H48V32H16Z', 'M32 16H64V48H32Z', 'M16 32H48V64H16Z', 'M0 16H32V48H0Z'];
  const innerArms = ['M20 0H44V32H20Z', 'M32 20H64V44H32Z', 'M20 32H44V64H20Z', 'M0 20H32V44H0Z'];
  const markings = ['M31 3h2v8h-2Z', 'M53 31h8v2h-8Z', 'M31 53h2v8h-2Z', 'M3 31h8v2H3Z'];
  const connected = (paths: readonly string[]) => paths.filter((_, index) => mask & (1 << index)).join('');
  return `<path fill="#a39575" d="M16 16H48V48H16Z${connected(arms)}"/><path fill="#535452" d="M20 20H44V44H20Z${connected(innerArms)}"/><path fill="#cabfad" d="${connected(markings)}"/>`;
}
