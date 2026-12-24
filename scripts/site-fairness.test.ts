import { readFileSync } from 'node:fs';
import { expandedBattleDeadline } from '../src/game/smallBattle';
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

const exitTrials = readFileSync(new URL('../docs/reviews/site-exits.csv', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .slice(1)
  .map((row) => row.split(','));

it.each(['canyon', 'marsh'])('pairs every %s opening by physical order and checks the recorded elimination rounds', (map) => {
  for (const labels of ['123', '1234'])
    for (const seed of labels.length === 3 ? ['341907', '341959', '342071', '348271'] : ['341907', '348271'])
      for (const tactics of ['0', '1']) {
        const games = exitTrials.filter((r) => r[1] === map && r[2] === seed && r[3] === tactics && r[4] === labels);
        const previous = map === 'canyon' && labels === '1234' ? '22' : '29';
        const orders = (version: string) =>
          games
            .filter((r) => r[0] === version)
            .map((r) => r[5])
            .sort();
        expect(new Set(orders(previous)).size).toBe(labels.length === 3 ? 6 : 24);
        expect(orders(previous)).toEqual(orders('30'));
        expect(games).toHaveLength(labels.length === 3 ? 12 : 48);
        for (const row of games) {
          expect(row[6]).toBe('0');
          expect(row[10]).toBe('0');
          expect(['victory', 'deadline']).toContain(row[8]);
          const rounds = row[14]!.split('/').map(Number);
          expect(rounds).toHaveLength(labels.length);
          expect(rounds.every((r) => Number.isInteger(r) && r >= 0 && r <= expandedBattleDeadline(map, labels.length, 'standard')!)).toBe(true);
          const first = Number(row[9]);
          expect(first ? rounds[first - 1] : Infinity).toBe(Math.min(...rounds.filter((r) => r > 0)));
        }
      }
});

const approachTrials = readFileSync(new URL('../docs/reviews/site-approach.csv', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .slice(1)
  .map((row) => row.split(','));

it.each([
  ['canyon', ['784091', '784117', '784153', '784177']],
  ['marsh', ['341907', '348271', '784209']],
] as const)('compares matching four-army %s starts in both directions', (source, seeds) => {
  const games = approachTrials.filter((r) => r[1] === source);
  expect(games).toHaveLength(seeds.length * 32);
  for (const seed of seeds)
    for (const tactics of ['0', '1'])
      for (const order of ['1234', '2341', '3412', '4123', '4321', '3214', '2143', '1432']) {
        const pair = games.filter((r) => r[2] === seed && r[3] === tactics && r[4] === '1234' && r[5] === order && r[6] === '0');
        expect(pair.map((r) => r[0])).toEqual(['30', '31']);
        for (const row of pair) {
          expect(row[10]).toBe('0');
          expect(['victory', 'deadline']).toContain(row[8]);
        }
      }
});
