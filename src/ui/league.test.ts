import { expect, it } from 'vitest';
import { LeagueBook, LEAGUE_HISTORY_LIMIT, matchesFor, type LeagueSeries, leagueMaps, schedule, standings, type LeagueMatch } from './league';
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

it.each(['solo', 'assisted'] as const)('starts a real 1 vs 2 fixture with the last seat alone (%s)', (teams) => {
  const game = schedule(3, 'canyon', 7919, true, 1, false, teams).at(-1)!;
  expect(game.solo).toBe(2);
  expect(() =>
    playFixture(game, (round) => {
      throw Error('Reached round ' + round);
    }),
  ).toThrow('Reached round 2');
});

function storage(initial: string | null = null) {
  let raw = initial;
  return {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value;
    },
    checkForChanges: () => false,
    persistent: true,
  };
}

const progress: LeagueSeries = { count: 3, map: 'outpost', byPolicy: true, seed: 0, updatedAt: 1, results: [{ winner: 'offense', rounds: 12 }] };
const complete: LeagueSeries = { ...progress, results: [...progress.results, { winner: null, rounds: 15 }, { winner: 'defense', rounds: 14 }] };

it('restores the original rotation and derives standings from completed results only', () => {
  const target = storage();
  const open = () => new LeagueBook(target, () => true);
  open().record(progress);
  const book = open();
  const { fixtures, results } = matchesFor(book.archive.pending!);
  expect(fixtures[results.length]).toEqual({ map: 'outpost', seats: ['offense', 'defense', 'hard'], seed: 0 });
  expect(standings(fixtures, results)[0]).toMatchObject({ id: 'offense', games: 1, points: 3 });
  book.record(complete);
  expect(open().archive).toEqual({ version: 1, pending: null, history: [complete] });
  for (let i = 1; i <= LEAGUE_HISTORY_LIMIT; i++) book.record({ ...complete, seed: i });
  expect(open().archive.history).toHaveLength(LEAGUE_HISTORY_LIMIT);
  expect(open().archive.history.at(-1)?.seed).toBe(1);
  expect(book.remove(book.archive.history[0]!)).toBe(true);
  book.record(progress);
  expect(book.remove(progress)).toBe(true);
  expect(open().archive.pending).toBeNull();
  expect(open().archive.history).toHaveLength(LEAGUE_HISTORY_LIMIT - 1);
});

it('retains an earlier checkpoint on quota, lock or conflict errors and allows a clean retry', () => {
  const target = storage();
  let writable = true;
  const book = new LeagueBook(target, () => writable);
  book.record(progress);
  const saved = target.getItem();
  const write = target.setItem;
  target.setItem = () => {
    throw Error('quota');
  };
  book.record(complete);
  expect(book.dirty).toBe(true);
  expect(book.archive.history).toEqual([complete]);
  expect(target.getItem()).toBe(saved);
  expect(book.remove(complete)).toBe(false);
  target.setItem = write;
  writable = false;
  expect(book.retry()).toBe(false);
  writable = true;
  target.persistent = false;
  expect(book.retry()).toBe(false);
  target.persistent = true;
  expect(book.retry()).toBe(true);
  expect(book.dirty).toBe(false);
  target.checkForChanges = () => true;
  expect(book.remove(complete)).toBe(false);
  target.checkForChanges = () => false;
  write('', 'newer');
  expect(book.remove(complete)).toBe(false);
  expect(book.archive.history).toEqual([complete]);
  expect(target.getItem()).toBe('newer');
});

it('does not replace an unreadable archive without explicit reset', () => {
  const target = storage('broken');
  const book = new LeagueBook(target, () => true);
  expect(book.invalid).toBe(true);
  expect(book.retry()).toBe(false);
  expect(target.getItem()).toBe('broken');
  expect(book.resetInvalid()).toBe(true);
  expect(book.invalid).toBe(false);
  expect(book.resetInvalid()).toBe(false);
  expect(JSON.parse(target.getItem()!)).toEqual({ version: 1, pending: null, history: [] });
});

it('rotates consecutive seeds and reports win rates per battlefield with one CSV row per game', async () => {
  const { schedule, leagueStats, leagueCsv, matchesFor } = await import('./league');
  const fixtures = schedule(3, 'skirmish', 7, false, 3);
  expect(fixtures.map((f) => f.seed)).toEqual([7, 7, 7, 8, 8, 8, 9, 9, 9]);
  expect(schedule(3, 'skirmish', 4294967295, false, 2)).toEqual([]);
  const series = {
    seed: 7,
    runs: 3,
    count: 3 as const,
    map: 'skirmish' as const,
    updatedAt: 1,
    byPolicy: false,
    results: fixtures.map((f) => ({ winner: f.seats[0]!, rounds: 12 })),
  };
  expect(leagueStats([series, { ...series, map: 'outpost' }])).toHaveLength(6);
  expect(leagueStats([series, series])[0]).toMatchObject({ rate: 33.3, games: 18 });
  expect(leagueCsv(matchesFor(series).results).split('\r\n')).toHaveLength(10);
});

it('uses actual seats and excludes legacy results from the finish rate only', async () => {
  const { seatStats, leagueCsv, matchesFor } = await import('./league');
  const series = {
    ...progress,
    map: 'skirmish' as const,
    all: true as const,
    results: [
      { winner: 'hard' as const, rounds: 4, ending: 'natural' as const },
      { winner: 'hard' as const, rounds: 8, ending: 'deadline' as const },
      { winner: null, rounds: 12 },
      { winner: 'offense' as const, rounds: 10, ending: 'natural' as const },
    ],
  };
  const rows = seatStats([series]);
  expect(rows).toMatchObject([
    { map: 'skirmish', mean: 8, classified: 2, natural: 1, wins: [1, 0, 1] },
    { map: 'outpost', mean: 10, wins: [0, 1, 0] },
  ]);
  expect(leagueCsv(matchesFor(series).results)).toContain('deadline,3');
});

it('compares matching league rates in time order across unrelated history', async () => {
  const { leagueTrends } = await import('./league');
  const previous = { ...progress, map: 'skirmish' as const, results: [{ winner: null, rounds: 5 }] };
  const latest = { ...previous, results: [{ winner: 'hard' as const, rounds: 4 }] };
  const rows = leagueTrends([latest, { ...previous, map: 'outpost' }, previous]);
  const hard = rows.find((r) => r.id === 'hard' && r.map === 'skirmish')!;
  expect(hard.samples.map((s) => s.rate)).toEqual([0, 100]);
  expect(hard.change).toBe(100);
  expect(rows.find((r) => r.map === 'outpost')?.change).toBeUndefined();
});

it('compares only matching seeds and ordered seats, without counting multiplayer as duels', async () => {
  const { leagueComparison, matchesFor } = await import('./league');
  const series = {
    ...progress,
    count: 2 as const,
    map: 'outpost-assault' as const,
    byPolicy: true,
    results: [
      { winner: 'hard' as const, rounds: 8 },
      { winner: null, rounds: 9 },
    ],
  };
  const games = matchesFor(series).results;
  const changed = [
    { ...games[0]!, winner: null, rounds: 10 },
    { ...games[1]!, seed: 9999 },
  ];
  const c = leagueComparison(changed, [series]);
  expect(c).toMatchObject({ matched: 1, changed: 1, roundDelta: 2 });
  expect(c.rates.find((r) => r.id === 'hard')?.delta).toBe(-1);
  expect(c.pairs[0]).toMatchObject({ draws: 1 });
  expect(leagueComparison(games, [series], series).matched).toBe(0);
  expect(leagueComparison([{ ...games[0]!, seats: [...games[0]!.seats].reverse() }], [series]).matched).toBe(0);
  expect(leagueComparison(matchesFor(progress).results, []).pairs).toEqual([]);
});

it('runs all three partnerships on every site, credits both winners, and keeps team history distinct', async () => {
  const { leagueBreakdown, leagueCsv, leagueComparison, leagueWinners, seatStats, leagueTrends } = await import('./league');
  const fixtures = schedule(4, 'canyon', 7, false, 1, false, true);
  expect(fixtures).toHaveLength(12);
  const results = fixtures.map((f) => ({ winner: f.seats[0]!, rounds: 10 }));
  const series = { ...progress, seed: 7, count: 4 as const, map: 'canyon' as const, byPolicy: false, teams: true as const, results };
  const games = matchesFor(series).results;
  const first = games[0]!;
  expect(leagueWinners(first)).toEqual([first.seats[0], first.seats[2]]);
  expect(leagueCsv(games)).toContain('normal+offense,10,unknown,1+3,2v2');
  expect(standings(fixtures, games).every((r) => r.games === 12 && r.points === 18 && r.wins === 6)).toBe(true);
  expect(seatStats([series])[0]?.wins).toEqual([12, 0, 12, 0]);
  const { sites, partners } = leagueBreakdown(games);
  expect(sites).toHaveLength(16);
  expect(sites.every((s) => s.games === 3)).toBe(true);
  expect(partners).toHaveLength(6);
  expect(partners.every((s) => s.games === 4 && s.wins === 2)).toBe(true);
  const other = { ...series, teams: undefined, results: results.slice(0, 4) };
  expect(leagueComparison(games, [other]).matched).toBe(0);
  expect(leagueTrends([series, other])).toHaveLength(8);
  const store = storage();
  const open = () => new LeagueBook(store, () => true);
  open().record({ ...series, results: results.slice(0, 7) });
  expect(open().archive.pending).toEqual({ ...series, results: results.slice(0, 7) });
  open().record(series);
  expect(open().archive.history).toEqual([series]);
});

it('compares both alliances once per fixture, separating maps, seeds and unfinished rotations', async () => {
  const { teamBalance } = await import('./league');
  const fixtures = schedule(4, 'skirmish', 15, false, 2, 'expanded', true);
  const games = fixtures.slice(0, 25).map((f, i) => ({
    ...f,
    winner: i % 3 === 0 ? null : f.seats[i % 2]!,
    rounds: 10,
    ending: i % 3 === 0 ? ('draw' as const) : i % 2 ? ('deadline' as const) : ('natural' as const),
  }));
  const balances = teamBalance([...games, { ...games[0]!, teams: undefined }]);
  expect(balances).toHaveLength(3);
  expect(balances[0]).toEqual({ map: 'skirmish', seed: 15, games: 12, first: 4, second: 4, draws: 4, natural: 4, deadline: 4 });
  expect(balances[1]).toMatchObject({ seed: 16, games: 12 });
  expect(balances[2]).toMatchObject({ seed: 15, map: 'outpost', games: 1 });
});

it('keeps the solo army distinct from the pair even when the solo seat is last', async () => {
  const { leagueBreakdown, leagueComparison, leagueCsv, leagueTrends, leagueWinners, teamBalance } = await import('./league');
  const fixtures = schedule(3, 'marsh', 9, true, 1, false, 'solo');
  const scores = fixtures.map((f) => ({ winner: f.seats[f.solo!]!, rounds: 15, ending: 'natural' as const }));
  const solo = { count: 3 as const, teams: 'solo' as const, seed: 9, map: 'marsh' as const, byPolicy: true, results: scores, updatedAt: 0 };
  const assisted = { ...solo, teams: 'assisted' as const };
  const matches = matchesFor(solo).results;
  const last = matches.at(-1)!;
  expect(leagueWinners(last)).toEqual([last.seats[2]]);
  expect(leagueWinners({ ...last, winner: last.seats[0]! })).toEqual(last.seats.slice(0, 2));
  expect(standings(fixtures, matches).map((row) => row.wins)).toEqual([6, 6, 6]);
  expect(teamBalance(matches)[0]).toMatchObject({ first: 18, second: 0, natural: 18 });
  const { solos, partners } = leagueBreakdown(matches);
  expect(solos).toHaveLength(3);
  expect(solos.every((row) => row.games === 6 && row.wins === 6)).toBe(true);
  expect(partners).toHaveLength(3);
  expect(partners.every((row) => row.games === 6 && row.wins === 0)).toBe(true);
  expect(leagueCsv(matches)).toContain('natural,3,1v2,3');
  expect(leagueCsv(matchesFor(assisted).results)).toContain('1v2-assisted,1');
  expect(leagueTrends([solo, assisted])).toHaveLength(6);
  expect(leagueComparison(matches, [assisted])).toMatchObject({ matched: 0 });
  expect(leagueComparison(matches, [solo])).toMatchObject({ matched: 18, changed: 0 });
  const store = storage();
  const open = () => new LeagueBook(store, () => true);
  open().record({ ...assisted, results: scores.slice(0, 8) });
  expect(open().archive.version).toBe(3);
  expect(matchesFor(open().archive.pending!).fixtures[8]).toEqual({ ...fixtures[8], teams: 'assisted' });
  open().record(assisted);
  const latest = open();
  expect(latest.archive.history).toEqual([assisted]);
  expect(latest.remove(latest.archive.history[0]!)).toBe(true);
  expect(open().archive.version).toBe(1);
});

it.each(['balanced', 'reinforced', 'armor', 'standardTeams'] as const)('replays adjusted schedules independently of legacy results (%s)', (teams) => {
  const count = teams === 'balanced' || teams === 'standardTeams' ? 4 : 3;
  const fixtures = schedule(count, 'skirmish', 7919, false, 1, 'expanded', teams);
  expect(fixtures).toHaveLength(count === 4 ? 60 : 90);
  const game = fixtures.find((f) => f.map === 'canyon')!;
  expect(game.teams).toBe(teams);
  expect(() =>
    playFixture(game, () => {
      throw Error('next round');
    }),
  ).toThrow('next round');
  const book = storage();
  const open = () => new LeagueBook(book, () => true);
  const entry: LeagueSeries = {
    count,
    teams,
    seed: 7919,
    all: 'expanded',
    byPolicy: false,
    map: 'skirmish',
    updatedAt: 0,
    results: [{ winner: fixtures[0]!.seats[0]!, rounds: 10 }],
  };
  open().record(entry);
  expect(open().archive).toMatchObject({ version: teams === 'armor' || teams === 'standardTeams' ? 5 : 4, pending: entry });
  expect(matchesFor(open().archive.pending!).fixtures).toEqual(fixtures);
});
