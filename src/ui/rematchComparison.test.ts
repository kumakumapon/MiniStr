import { expect, it, vi } from 'vitest';
import { classicFinish, finish, RematchComparison } from './rematchComparison';
import { createBoard, createGameState } from '../game/state';
import { force } from '../game/operations.fixture';
import type { PlayerId } from '../game/types';

const opening = { seed: 8, order: ['north', 'south', 'west'], sites: { north: 2, south: 1, west: 3 }, policy: 'defensive' };
const state = {
  units: [
    { owner: 'north', hp: 75 },
    { owner: 'west', hp: 83 },
  ],
  board: { terrain: [[{ owner: 'north' }, { owner: 'south' }, {}]] },
};
const before = finish(state, opening.order, ['north', 'south'], 24, 139);
const after = finish(state, opening.order, ['west'], 22, 120);

it('compares only completed results using team winners and the immediate predecessor', () => {
  const comp = new RematchComparison<string>('multi');
  const name = (s: string) => '<' + s + '>';
  expect(comp.render(before, name, true)).toBe('');
  comp.begin(opening, before);
  expect(comp.render(undefined, name, true)).toBe('');
  expect(comp.render({ ...after, armies: [] }, name, true)).toBe('');
  const result = comp.render(after, name, true);
  expect(result).toContain('&lt;north&gt; + &lt;south&gt; → &lt;west&gt;');
  expect(result).toContain('24 → 22 <small>-2</small>');
  expect(result).toContain('139 → 120 <small>-19</small>');
  expect(result).toContain('75 → 75');
  comp.begin(opening, after);
  expect(comp.render(before, name, false)).toContain('22 → 24 <small>+2</small>');
  expect(comp.render(before, name, false)).toContain('前回との比較');
  comp.clear();
  expect(comp.active).toBe(false);
});

it('guards comparisons on seed, order, assignment, rules and CPU settings, ignoring object key order', () => {
  const comp = new RematchComparison<string>('multi');
  for (const change of [{ seed: 9 }, { order: [...opening.order].reverse() }, { sites: { north: 1, south: 2, west: 3 } }, { rules: 2 }, { policy: 'offensive' }]) {
    comp.begin(opening, before);
    comp.check({ ...opening, sites: { west: 3, south: 1, north: 2 } });
    expect(comp.active).toBe(true);
    comp.check({ ...opening, ...change });
    expect(comp.active).toBe(false);
  }
});

it('handles classic draws, excludes unfinished games and includes embarked forces in the final count', () => {
  const game = createGameState(createBoard(3, 3));
  expect(classicFinish(game, 0)).toBeUndefined();
  game.units = [force('r1', 'apc', 0, 1), { ...force('r2', 'infantry', 0, 2), position: undefined, embarkedIn: 'r1' }];
  const comp = new RematchComparison<PlayerId>('classic');
  const drawn = classicFinish({ ...game, draw: true }, 5);
  expect(drawn?.armies[0]).toMatchObject({ won: false, units: 2, hp: 200, sites: 0 });
  comp.begin(game, drawn);
  const result = comp.render(classicFinish({ ...game, winner: 'red' }, 4), (a) => a, true);
  expect(result).toContain('Draw → red');
  expect(result).toContain('Turn');
});

it('allows the same tab to resume the latest manual or auto rematch and ignores other saves, damage and storage errors', () => {
  const comp = new RematchComparison<string>('multi');
  const entries = new Map<string, string>();
  const store = { getItem: (key: string) => entries.get(key), setItem: (key: string, value: string) => entries.set(key, value) };
  vi.stubGlobal('sessionStorage', store);
  try {
    comp.link('stale', 4, false);
    expect(entries.size).toBe(0);
    comp.begin(opening, before);
    comp.link('first', 4, false);
    comp.link('second', 7, true);
    comp.clear();
    comp.restore(opening, opening.order, 'first', 4);
    expect(comp.active).toBe(true);
    comp.restore(opening, opening.order, 'second', 7);
    expect(comp.active).toBe(true);
    comp.restore(opening, opening.order, 'second', 8);
    expect(comp.active).toBe(false);
    comp.restore({ ...opening, seed: 2 }, opening.order, 'second', 7);
    expect(comp.active).toBe(false);
    const key = [...entries.keys()][0]!;
    const saved = JSON.parse(entries.get(key)!);
    for (const broken of [
      '{',
      JSON.stringify({ ...saved, result: { ...before, round: -1 } }),
      JSON.stringify({ ...saved, result: { ...before, armies: [{ army: 'north', hp: '<img>' }, ...before.armies.slice(1)] } }),
    ]) {
      entries.set(key, broken);
      comp.restore(opening, opening.order, 'first', 4);
      expect(comp.active).toBe(false);
    }
    vi.stubGlobal('sessionStorage', undefined);
    comp.begin(opening, after);
    comp.link('third', 6, false);
    expect(comp.active).toBe(true);
    comp.restore(opening, opening.order, 'third', 6);
    expect(comp.active).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
