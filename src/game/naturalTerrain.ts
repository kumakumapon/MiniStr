import type { Position, TerrainKind } from './types';

export type NaturalTerrain = TerrainKind[][];
export type NaturalLandform = 'ridge' | 'river' | 'coast' | 'ocean' | 'peninsula' | 'channel';

export function naturalSeed(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}

/** Frozen integer stream for generated-v4 and daily d2. */
export function naturalRandom(seed: string): () => number {
  let value = naturalSeed(seed) || 1;
  return () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return (value >>> 0) / 4294967296;
  };
}

const adjacent = ({ x, y }: Position): Position[] => [
  { x: x - 1, y },
  { x: x + 1, y },
  { x, y: y - 1 },
  { x, y: y + 1 },
];

/** Connected clusters and ridges, with repeatable passes where the roads can cross. */
export function naturalTerrain(width: number, height: number, seed: string, form: NaturalLandform, symmetric = false): NaturalTerrain {
  const random = naturalRandom(seed);
  const randomInt = (count: number) => Math.floor(random() * count);
  const terrain: NaturalTerrain = Array.from({ length: height }, () => Array<TerrainKind>(width).fill('plain'));
  const put = (x: number, y: number, kind: TerrainKind) => {
    if (terrain[y]?.[x] !== undefined) terrain[y]![x] = kind;
  };
  for (let i = 0; i < Math.ceil(width / 4); i++) {
    const cx = 2 + randomInt(width - 4),
      cy = 2 + randomInt(height - 4);
    const radius = 2 + randomInt(3),
      kind = i % 3 === 0 ? 'swamp' : 'forest';
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) if (Math.abs(dx) + Math.abs(dy) <= radius) put(cx + dx, cy + dy, kind);
  }
  const minimum = symmetric ? 2 : 3;
  const maximum = symmetric ? Math.floor(height / 2) - 1 : height - 4;
  let ridge = Math.floor(height / (symmetric ? 3 : 2)) + randomInt(3) - 1;
  const passes = symmetric ? [Math.floor(width / 3), Math.floor((width * 2) / 3)] : [Math.floor(width / 4), Math.floor(width / 2), Math.floor((width * 3) / 4)];
  for (let x = 1; x < width - 1; x++) {
    const previous = ridge;
    ridge = Math.min(maximum, Math.max(minimum, ridge + randomInt(3) - 1));
    const pass = passes.some((p) => Math.abs(x - p) <= (symmetric ? 0 : 1));
    if (!pass) for (let y = Math.min(previous, ridge); y < Math.max(previous, ridge) + (symmetric ? 2 : 1); y++) put(x, y, 'mountain');
  }
  if (form === 'coast' || form === 'ocean' || form === 'peninsula' || form === 'channel') {
    // Smooth bays separated by capes. The outer water stays continuous for the ports.
    const phase = randomInt(9),
      depth = form === 'ocean' ? 2 : 1;
    const coast = (coordinate: number) => depth + ([0, 0, 1, 1, 2, 2, 1, 1, 0][(coordinate + phase) % 9] ?? 0);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const border = x < coast(y) || x >= width - coast(y + 3) || y < coast(x) || y === height - 1;
        const bay = form === 'peninsula' && ((x > width / 2 && y > height - 1 - coast(x + 4) - 2) || (Math.abs(x - Math.floor(width / 2)) <= 1 && y > Math.floor(height / 2) + 1));
        if (border || bay) put(x, y, 'sea');
      }
  }
  if (form === 'river' || form === 'channel') {
    let river = Math.floor(width / 2);
    for (let y = 0; y < height; y++) {
      const previous = river;
      river = Math.min(width - 6, Math.max(5, river + randomInt(3) - 1));
      const ford = form === 'river' && (y === Math.floor(height / 4) || y === Math.floor(height / 2) || y === Math.floor((height * 3) / 4));
      for (let x = Math.min(previous, river); x <= Math.max(previous, river); x++) put(x, y, ford ? 'road' : 'sea');
      if (form === 'channel' && y >= 3 && y <= 5) for (let x = river; x < Math.min(river + 3, width - 3); x++) put(x, y, 'sea');
    }
    if (form === 'channel') {
      // Ground troops can go around the head of this inlet.
      for (let x = 3; x < width - 3; x++) {
        put(x, height - 3, 'road');
        put(x, height - 2, 'plain');
      }
    }
  }
  return terrain;
}

export function rotateNaturalTerrain(terrain: NaturalTerrain): void {
  const height = terrain.length,
    width = terrain[0]!.length;
  for (let y = height / 2; y < height; y++) for (let x = 0; x < width; x++) terrain[y]![x] = terrain[height - 1 - y]![width - 1 - x]!;
}

/** Route roads from one hub to settlements with a cost for cutting woodland and high ground. */
export function connectNaturalSites(terrain: NaturalTerrain, root: Position, sites: readonly Position[], protectedWater: readonly Position[] = []): void {
  const width = terrain[0]!.length;
  const id = ({ x, y }: Position) => y * width + x;
  const water = new Set(protectedWater.map(id));
  const height = terrain.length;
  const cost = terrain.flat().map(() => Infinity),
    parent = terrain.flat().map(() => -1);
  const queue: Position[] = [root];
  cost[id(root)] = 0;
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    for (const q of adjacent(p)) {
      const tile = terrain[q.y]?.[q.x];
      if (!tile || (tile === 'sea' && (water.has(id(q)) || q.x === 0 || q.x === width - 1 || q.y === 0 || q.y === height - 1))) continue;
      // Cut a shallow crossing to a settlement only when a dry approach is unavailable.
      const movement = tile === 'sea' ? 512 : tile === 'road' ? 1 : tile === 'mountain' ? 8 : tile === 'swamp' ? 4 : 2;
      if (cost[id(p)]! + movement >= cost[id(q)]!) continue;
      cost[id(q)] = cost[id(p)]! + movement;
      parent[id(q)] = id(p);
      queue.push(q);
    }
  }
  for (const site of sites)
    for (let at = id(site); at >= 0 && at !== id(root); at = parent[at]!) {
      const y = Math.floor(at / width),
        x = at % width;
      terrain[y]![x] = 'road';
    }
}
