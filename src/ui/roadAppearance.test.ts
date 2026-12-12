import { expect, it } from 'vitest';
import { createBoard } from '../game';
import { bridgeAxes, roadMask, roadSurface } from './roadAppearance';
import { renderMapPreview } from './mapPreview';
import { renderTerrainArt } from './terrainAppearance';

it('draws sixteen distinct cardinal patterns in both the board and the preview', () => {
  const neighbors = [
    [1, 0],
    [2, 1],
    [1, 2],
    [0, 1],
  ] as const;
  const patterns = new Set<string>();
  for (let mask = 0; mask < 16; mask += 1) {
    const board = createBoard(3, 3);
    for (const [x, y] of [
      [0, 0],
      [2, 0],
      [1, 1],
      [0, 2],
      [2, 2],
    ] as const)
      board.terrain[y]![x] = { kind: 'road' };
    neighbors.forEach(([x, y], index) => {
      if (mask & (1 << index)) board.terrain[y]![x] = { kind: 'road' };
    });
    expect(roadMask(board, 1, 1)).toBe(mask);
    expect(roadMask(board, 0, 0)).toBe((mask & 1 ? 2 : 0) | (mask & 8 ? 4 : 0));
    const surface = roadSurface(mask);
    expect(renderTerrainArt('road', 'temperate', mask)).toContain(surface);
    expect(renderMapPreview(board, [], 'temperate')).toContain(surface);
    patterns.add(surface);
  }
  expect(patterns.size).toBe(16);
});

it.each([
  [3, 'M32 0', 'H64'],
  [6, 'M64 32', 'V64'],
  [9, 'M0 32', 'V0'],
  [12, 'M32 64', 'H0'],
] as const)('joins adjacent sides with one bend for mask %s', (mask, start, end) => {
  const road = roadSurface(mask);
  const center = road.match(/d="([^"]+)" pathLength=/)?.[1];
  expect(center).toMatch(new RegExp(`^${start}.*A.*${end}$`));
  // Asphalt, shoulders and the interrupted center line all follow the bend.
  expect(road.split(`d="${center}"`)).toHaveLength(5);
});

it('updates roads at both banks when a bridge is built or removed, using its long axis', () => {
  const board = createBoard(3, 3);
  board.terrain[1] = [{ kind: 'road' }, { kind: 'sea' }, { kind: 'road' }];
  board.terrain[0]![1] = { kind: 'road' };
  board.terrain[2]![1] = { kind: 'road' };
  const bridges = [{ position: { x: 1, y: 1 } }];
  const installed = bridgeAxes(board, bridges);
  expect(installed.get('1,1')).toBe('horizontal');
  expect([roadMask(board, 0, 1, installed), roadMask(board, 2, 1, installed), roadMask(board, 1, 0, installed)]).toEqual([2, 8, 0]);
  expect(renderMapPreview(board, [], 'temperate', false, bridges)).toContain('data-road-mask="8"');
  const removed = bridgeAxes(board);
  expect(roadMask(board, 0, 1, removed)).toBe(0);
  expect(renderMapPreview(board, [], 'temperate')).not.toContain('data-road-mask="8"');

  board.terrain[1]![0] = { kind: 'sea' };
  const rotated = bridgeAxes(board, bridges);
  expect(rotated.get('1,1')).toBe('vertical');
  expect([roadMask(board, 1, 0, rotated), roadMask(board, 1, 2, rotated), roadMask(board, 2, 1, rotated)]).toEqual([4, 1, 0]);
});
