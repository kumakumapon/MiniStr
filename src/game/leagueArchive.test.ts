import { expect, it } from 'vitest';
import { LEAGUE_COMMAND_LIMIT, LEAGUE_HISTORY_LIMIT, leagueMaps, parseLeagueArchive, schedule, type LeagueSeries } from './leagueArchive';

const league: LeagueSeries = { count: 2, map: 'canyon-passes', seed: 1, byPolicy: false, updatedAt: 123, results: [{ winner: 'easy', rounds: 1 }] };
const pending = (items: unknown) => JSON.stringify({ version: 1, pending: items, history: [] });

it('validates a completed fixture prefix for each lineup and all three sizes', () => {
  for (const count of [2, 3, 4] as const)
    for (const byPolicy of count === 4 ? [false] : [false, true]) {
      for (const map of count === 2 ? leagueMaps.duel : leagueMaps.multi) {
        const matches = schedule(count, map, 0xffffffff, byPolicy);
        const results = matches.map((fixture, i) => ({ winner: i === 1 ? null : fixture.seats[0]!, rounds: i + 1 }));
        const series = { count, map, byPolicy, seed: 0xffffffff, updatedAt: 0, results };
        for (let n = 0; n < results.length; n++) {
          const saved = { version: count !== 2 && !['skirmish', 'outpost'].includes(map) ? 2 : 1, pending: { ...series, results: results.slice(0, n) }, history: [series] };
          expect(parseLeagueArchive(JSON.stringify(saved))).toEqual({ ok: true, value: saved });
        }
        expect(parseLeagueArchive(pending(series)).ok).toBe(false);
        expect(parseLeagueArchive(JSON.stringify({ version: 1, pending: null, history: Array(LEAGUE_HISTORY_LIMIT + 1).fill(series) })).ok).toBe(false);
      }
    }
});

it('refuses unknown versions, impossible seats, injected scores and malformed or oversized history', () => {
  for (const raw of [
    '{bad',
    '{}',
    ' '.repeat(32001),
    JSON.stringify({ version: 2, pending: league, history: [] }),
    JSON.stringify({ version: 1, pending: null, history: [league] }),
    JSON.stringify({ version: 1, pending: league, history: [], rank: 1 }),
  ])
    expect(parseLeagueArchive(raw).ok).toBe(false);
  for (const patch of [
    { points: 99 },
    { count: 1 },
    { count: 4, map: 'skirmish', byPolicy: true },
    { count: 3, map: 'outpost', results: [{ winner: null, rounds: 23 }] },
    { count: 4, map: 'skirmish', results: [{ winner: null, rounds: 22 }] },
    { seed: 1.1 },
    { seed: -1 },
    { seed: 2 ** 32 },
    { updatedAt: -1 },
    { updatedAt: 9e15 },
    { map: 'outpost' },
    { map: 'user-defined' },
    { results: null },
    { results: [{ winner: 'hard', rounds: 5 }] },
    { results: [league.results[0], { winner: 'normal', rounds: 3 }] },
    { results: [{ winner: 'easy', rounds: 0 }] },
    { results: [{ winner: 'easy', rounds: LEAGUE_COMMAND_LIMIT + 2 }] },
    { results: [{ winner: 'easy', rounds: 5, seats: ['easy', 'normal'] }] },
  ])
    expect(parseLeagueArchive(pending({ ...league, ...patch })).ok).toBe(false);
});
it('resumes a multi-seed league beyond its first rotation and rejects overflow', () => {
  const series = { ...league, runs: 2, results: Array(7).fill({ winner: null, rounds: 8 }) };
  expect(parseLeagueArchive(pending(series)).ok).toBe(true);
  for (const runs of [0, 6, 2.5, '2']) expect(parseLeagueArchive(pending({ ...series, runs })).ok).toBe(false);
  expect(parseLeagueArchive(pending({ ...series, seed: 4294967295 })).ok).toBe(false);
});

it('fits ten maximum batches and one resumable prefix with validated ending reasons', () => {
  const results = schedule(2, 'outpost-assault', 2, false, 5, true).map((f) => ({ winner: f.seats[0], ending: 'deadline', rounds: 24 }));
  expect(results).toHaveLength(90);
  const series = { ...league, map: 'outpost-assault', runs: 5, all: true, seed: 2, results };
  const raw = JSON.stringify({ version: 1, history: Array(10).fill(series), pending: { ...series, results: results.slice(0, 89) } });
  expect(parseLeagueArchive(raw).ok).toBe(true);
  expect(parseLeagueArchive(raw.replace('deadline', 'draw')).ok).toBe(false);
  expect(parseLeagueArchive(raw.replace('"all":true', '"all":false')).ok).toBe(false);
});

it('archives all five fields for team matches while preserving v1 batch order and bounds', () => {
  expect(schedule(3, 'skirmish', 9, false, 1, true)).toHaveLength(6);
  expect(schedule(3, 'skirmish', 9, false, 1, 'expanded')).toHaveLength(15);
  expect(schedule(3, 'canyon', 9, false, 1, false, true)).toEqual([]);
  const fixtures = schedule(4, 'skirmish', 9, false, 5, 'expanded', true);
  expect(fixtures).toHaveLength(300);
  const results = fixtures.map((f) => ({ winner: f.seats[0], rounds: 21, ending: 'deadline' }));
  const series = { count: 4, teams: true, map: 'skirmish', seed: 9, byPolicy: false, all: 'expanded', runs: 5, updatedAt: 0, results };
  const pending = { ...series, results: results.slice(0, -1) };
  const archive = { version: 2, history: Array(10).fill(series), pending };
  expect(parseLeagueArchive(JSON.stringify(archive)).ok).toBe(true);
  expect(parseLeagueArchive(JSON.stringify({ ...archive, version: 1 })).ok).toBe(false);
  for (const patch of [{ teams: false }, { count: 3 }, { all: true }, { results: [{ winner: fixtures[0]!.seats[2], rounds: 2 }] }]) {
    expect(parseLeagueArchive(JSON.stringify({ ...archive, pending: { ...pending, ...patch } })).ok).toBe(false);
  }
});

it('rotates solo sites and swaps the allied seats for each profile, with and without aid', () => {
  for (const teams of ['solo', 'assisted'] as const) {
    for (const byPolicy of [true, false]) {
      const fixtures = schedule(3, 'skirmish', 0, byPolicy, 1, false, teams);
      expect(fixtures).toHaveLength(18);
      for (const solo of [0, 1, 2]) {
        const atSite = fixtures.filter((f) => f.solo === solo);
        expect(new Set(atSite.map((f) => f.seats.join('/'))).size).toBe(6);
        for (const id of fixtures[0]!.seats) expect(atSite.filter((f) => f.seats[solo] === id)).toHaveLength(2);
      }
    }
    expect(schedule(2, 'marsh-causeway', 1, false, 1, false, teams)).toEqual([]);
    expect(schedule(4, 'marsh', 1, false, 1, false, teams)).toEqual([]);
    expect(schedule(3, 'skirmish', 1, false, 1, true, teams)).toEqual([]);
    expect(schedule(3, 'skirmish', -1, false, 2, 'expanded', teams)).toEqual([]);
  }
});
it('keeps v3 within bounds at 450 games and rejects altered team results, formats and versions', () => {
  const results = schedule(3, 'skirmish', 1, true, 5, 'expanded', 'assisted').map((f) => ({ winner: f.seats[f.solo!]!, rounds: 22, ending: 'deadline' }));
  expect(results).toHaveLength(450);
  const series = { count: 3, byPolicy: true, map: 'skirmish', all: 'expanded', teams: 'assisted', seed: 1, runs: 5, updatedAt: 123, results };
  const partial = { ...series, results: results.slice(0, -1) };
  const archive = { version: 3, history: Array(10).fill(series), pending: partial };
  expect(parseLeagueArchive(JSON.stringify(archive))).toEqual({ ok: true, value: archive });
  const check = (fields: object, version = 3) => parseLeagueArchive(JSON.stringify({ version, history: [], pending: { ...partial, ...fields } })).ok;
  expect(check({ teams: 'solo' })).toBe(true);
  for (const patch of [{ teams: 'arbitrary' }, { count: 4 }, { solo: 1 }, { results }, { results: [{ winner: 'defense', rounds: 1 }] }]) expect(check(patch)).toBe(false);
  expect(check({}, 2)).toBe(false);
  expect(check({}, 1)).toBe(false);
});

it('rejects the wrong army count or version for adjusted openings', () => {
  for (const teams of ['balanced', 'reinforced'] as const) {
    const count = teams === 'balanced' ? 4 : 3;
    const pending = { ...league, count, teams, map: 'marsh', results: [] };
    const valid = { version: 4, pending, history: [] };
    expect(parseLeagueArchive(JSON.stringify(valid)).ok).toBe(true);
    expect(parseLeagueArchive(JSON.stringify({ ...valid, version: 3 })).ok).toBe(false);
    expect(parseLeagueArchive(JSON.stringify({ ...valid, pending: { ...pending, count: 7 - count } })).ok).toBe(false);
  }
});

it('bounds standard league deadlines separately from the short legacy formats', () => {
  for (const teams of ['armor', 'standardTeams'] as const) {
    const count = teams === 'armor' ? 3 : 4;
    const limit = count === 3 ? 31 : 33;
    const parse = (rounds: number, version = 5, mode: string = teams) =>
      parseLeagueArchive(
        JSON.stringify({
          version,
          history: [],
          pending: { ...league, count, map: 'canyon', teams: mode, results: [{ winner: count === 4 ? 'normal' : 'easy', rounds, ending: 'deadline' }] },
        }),
      ).ok;
    expect(parse(limit)).toBe(true);
    expect(parse(limit + 1)).toBe(false);
    expect(parse(limit, 4)).toBe(false);
    expect(parse(limit, 4, count === 3 ? 'reinforced' : 'balanced')).toBe(false);
  }
});
