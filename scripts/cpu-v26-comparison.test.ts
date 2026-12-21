import { expect, it } from 'vitest';
import { archive, baseline, combinedGroups, compare, interval, type Result } from './cpu-v26-comparison';

const a: Result = { source: 'outpost', mode: 'v26', seed: 23, count: 2, direction: 'f', offset: 0, natural: 0, site: 1, hq: 0, completed: 2, rejected: 1 };
const b = { ...a, offset: 1, natural: 1, site: 2 };
const x = { ...a, mode: 'keep', natural: 1, site: 2 },
  y = { ...b, mode: 'keep', natural: 0 };

it('pairs by setup rather than order or winner, retaining production failures', () => {
  expect(compare([a, b], [y, x])).toMatchObject([
    { games: 2, base: { natural: 1, rejected: 2 }, trial: { natural: 1 }, gain: 1, loss: 1, changed: 1, points: 0, interval: [0, 0] },
  ]);
});
it('rejects incomplete, mismatched and duplicated controls and candidates', () => {
  expect(() => compare([a, b], [x])).toThrow();
  expect(() => compare([a, b], [x, { ...y, seed: 24 }])).toThrow();
  expect(() => compare([a, b], [x, { ...y, source: 'skirmish' }])).toThrow();
  expect(() => compare([a, b], [x, x])).toThrow();
  expect(() => compare([a, b, a], [x, y])).toThrow();
  expect(() => compare([a, b], [x, { ...y, site: 0 }])).toThrow();
  expect(() => compare([x, b], [x, y])).toThrow();
});
it('resamples paired totals by seed, keeping the orders together', () => {
  expect(interval([-1, 2], 4)).toEqual([-50, 100]);
});
it('matches the archived CPU comparisons to a unique production baseline', () => {
  const control = baseline(),
    candidates = archive();
  const report = compare(control, candidates);
  expect(control).toHaveLength(208);
  expect(new Set(candidates.map((r) => r.mode))).toEqual(new Set(['keep', 'assets', 'gun', 'damage', 'protect', 'reserve', 'combined', 'cover', 'horizon', 'capital']));
  expect(report.reduce((s, r) => s + r.games, 0)).toBe(candidates.length);
});
it('separates additional matches from replays of existing orders', () => {
  const { additional, replay } = combinedGroups();
  expect(compare(baseline(), additional)).toMatchObject([{ games: 32, seeds: 4 }]);
  expect(compare(baseline(), replay)).toMatchObject([{ games: 80, seeds: 10 }]);
});
