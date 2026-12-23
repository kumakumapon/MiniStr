import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const records = readFileSync(new URL('../docs/reviews/site-fairness.csv', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .slice(1)
  .map((row) => row.split(','));

it('pairs the recorded site trials by seed, tactics, initial order, assignment and alliance', () => {
  const seen = new Set<string>();
  for (const row of records) {
    const key = row.slice(0, 7).join(',');
    expect(seen.has(key)).toBe(false);
    seen.add(key);
    expect(row[10]).toBe('0');
    expect(row[8]).not.toBe('cutoff');
  }
  for (const row of records.filter((r) => r[0] === '29')) expect(seen.has(['22', ...row.slice(1, 7)].join(','))).toBe(true);
});

it.each(['canyon', 'marsh'])('checks every three-army turn order without pooling relabelled or allied %s games', (map) => {
  const games = records.filter((r) => r[1] === map && r[4] === '123' && r[6] === '0');
  const gaps = ['22', '29'].map((version) => {
    const rows = games.filter((r) => r[0] === version);
    expect(rows).toHaveLength(36);
    for (const seed of ['341907', '341959', '342071'])
      for (const tactics of ['0', '1']) {
        const orders = rows.filter((r) => r[2] === seed && r[3] === tactics).map((r) => r[5]);
        expect(orders.sort()).toEqual(['123', '132', '213', '231', '312', '321']);
      }
    const wins = ['1', '2', '3'].map((site) => rows.filter((r) => r[7] === site).length);
    return Math.max(...wins) - Math.min(...wins);
  });
  expect(gaps[1]).toBeLessThan(gaps[0]!);
});
