import { expect, it } from 'vitest';
import { leagueMaps, schedule, standings, type LeagueMatch } from './league';
import { playFixture } from './leagueMatch';

it('swaps colors in every pairing with identical seeds, and rotates each profile through each multiplayer seat', () => {
  for (const map of leagueMaps.duel) {
    const games = schedule(2, map, 42, true);
    expect(games).toHaveLength(6);
    expect(new Set(games.map((g) => g.seats.join('-'))).size).toBe(6);
    for (const game of games) {
      expect(game.seats[0]).not.toBe(game.seats[1]);
      expect(games).toContainEqual({ ...game, seats: [...game.seats].reverse() });
    }
  }
  for (const n of [3, 4] as const)
    for (const map of leagueMaps.multi) {
      const games = schedule(n, map, 0, false);
      expect(games).toHaveLength(n);
      games.forEach((game, i) => {
        expect(new Set(game.seats).size).toBe(n);
        expect(new Set(games.map((g) => g.seats[i])).size).toBe(n);
        expect(game.seed).toBe(0);
      });
    }
  for (const seed of [NaN, 1.3, -1, 4294967296]) expect(schedule(2, 'outpost-assault', seed, false)).toEqual([]);
  expect(schedule(3, 'canyon-passes', 0, false)).toEqual([]);
  expect(schedule(2, 'outpost', 0, false)).toEqual([]);
});

it('counts only played seats, gives one point per draw and shares ranks after the win tiebreak', () => {
  const games = schedule(2, 'outpost-assault', 123, false);
  const finished: LeagueMatch[] = games.map((g, i) => ({ ...g, rounds: i + 1, winner: g.seats[0]! }));
  const first = standings(games, finished.slice(0, 1));
  expect(first[0]).toMatchObject({ id: 'easy', games: 1, points: 3, wins: 1 });
  expect(first.find((x) => x.id === 'hard')?.games).toBe(0);
  expect(standings(games, finished).map((r) => r.rank)).toEqual([1, 1, 1]);
  const tied: LeagueMatch[] = [finished[0]!, ...Array.from({ length: 3 }, () => ({ ...games[3]!, winner: null, rounds: 1 }))];
  expect(standings(games, tied).map((r) => [r.id, r.rank, r.points])).toEqual([
    ['easy', 1, 3],
    ['normal', 2, 3],
    ['hard', 2, 3],
  ]);
});

it('advances real duel and multiplayer fixtures using their respective engines', () => {
  for (const game of [schedule(2, 'marsh-causeway', 7, false)[0]!, schedule(3, 'outpost', 7, true)[0]!]) {
    const visits: number[] = [];
    expect(() =>
      playFixture(game, (r) => {
        visits.push(r);
        throw Error('first round complete');
      }),
    ).toThrow('first round complete');
    expect(visits).toEqual([2]);
  }
});
