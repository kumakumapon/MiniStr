import { parseBoundedJson } from './jsonBoundary';
import type { GameResult } from './types';

export const leagueMaps = {
  duel: ['outpost-assault', 'marsh-causeway', 'canyon-passes'],
  multi: ['skirmish', 'outpost'],
} as const;
export type LeagueCount = 2 | 3 | 4;
export type LeagueMap = (typeof leagueMaps)[keyof typeof leagueMaps][number];
export const leagueProfiles = ['easy', 'normal', 'hard', 'offense', 'defense'] as const;
export type Profile = (typeof leagueProfiles)[number];
export interface Fixture {
  seats: Profile[];
  map: LeagueMap;
  seed: number;
}
export interface LeagueResult {
  ending?: 'natural' | 'deadline' | 'draw';
  winner: Profile | null;
  rounds: number;
}
export type LeagueMatch = Fixture & LeagueResult;

/** A home-and-away series or a full rotation of the opening positions. */
export function schedule(count: LeagueCount, map: LeagueMap, seed: number, byPolicy: boolean, runs = 1, all = false): Fixture[] {
  if (all) {
    const fields = count === 2 ? leagueMaps.duel : leagueMaps.multi;
    if (map !== fields[0]) return [];
    return fields.flatMap((field) => schedule(count, field, seed, byPolicy, runs));
  }
  if (!Number.isInteger(runs) || runs < 1 || runs > 5 || seed + runs - 1 > 0xffffffff) return [];
  if (runs > 1) return Array.from({ length: runs }, (_, i) => schedule(count, map, seed + i, byPolicy)).flat();
  if (![2, 3, 4].includes(count) || !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) return [];
  const options: readonly LeagueMap[] = count === 2 ? leagueMaps.duel : leagueMaps.multi;
  if (!options.includes(map)) return [];
  const entrants: Profile[] = count === 4 ? ['normal', 'hard', 'offense', 'defense'] : byPolicy ? ['hard', 'offense', 'defense'] : ['easy', 'normal', 'hard'];
  if (count === 2) return entrants.flatMap((a) => entrants.filter((b) => a !== b).map((b) => ({ map, seed, seats: [a, b] })));
  return entrants.map((_, i) => ({ map, seed, seats: [...entrants.slice(i), ...entrants.slice(0, i)] }));
}

/** Bump the archive version when changing league lineups, maps, scheduling or match rules. */
export const LEAGUE_RULES = { classic: 17, cpu: 'four-army-cpu-v27', setup: { skirmish: 5, outpost: 2 }, layout: { three: 3, four: 2 } } as const;
export const LEAGUE_COMMAND_LIMIT = 8_000;
export const LEAGUE_KEY = 'ministr.league.v1';
export const LEAGUE_HISTORY_LIMIT = 10;

export interface LeagueSeries {
  runs?: number;
  all?: true;
  count: LeagueCount;
  map: LeagueMap;
  seed: number;
  byPolicy: boolean;
  updatedAt: number;
  results: LeagueResult[];
}
export interface LeagueArchive {
  version: 1;
  pending: LeagueSeries | null;
  history: LeagueSeries[];
}

function exact(value: unknown, fields: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length && fields.every((k) => Object.hasOwn(value, k));
}
export function validLeagueResult(value: unknown, fixture: Fixture): value is LeagueResult {
  // Short multiplayer games settle on the boundary immediately after round 21 or 20.
  const maxRound = fixture.seats.length === 2 ? LEAGUE_COMMAND_LIMIT + 1 : fixture.seats.length === 3 ? 22 : 21;
  return (
    exact(value, ['winner', 'rounds', ...(value && typeof value === 'object' && 'ending' in value ? ['ending'] : [])]) &&
    (value.ending === undefined || (value.winner === null ? value.ending === 'draw' : value.ending === 'natural' || value.ending === 'deadline')) &&
    (value.winner === null || fixture.seats.some((id) => id === value.winner)) &&
    typeof value.rounds === 'number' &&
    Number.isSafeInteger(value.rounds) &&
    value.rounds > 0 &&
    value.rounds <= maxRound
  );
}
function validSeries(value: unknown, completed: boolean): value is LeagueSeries {
  if (
    !exact(value, [
      ...(value && typeof value === 'object' && 'runs' in value ? ['runs'] : []),
      ...(value && typeof value === 'object' && 'all' in value ? ['all'] : []),
      'count',
      'map',
      'seed',
      'byPolicy',
      'updatedAt',
      'results',
    ])
  )
    return false;
  const { count, map, seed, byPolicy, updatedAt, results } = value;
  if (
    (count !== 2 && count !== 3 && count !== 4) ||
    typeof byPolicy !== 'boolean' ||
    (count === 4 && byPolicy) ||
    typeof seed !== 'number' ||
    typeof updatedAt !== 'number' ||
    !Number.isSafeInteger(updatedAt) ||
    updatedAt < 0 ||
    updatedAt > 8_640_000_000_000_000 ||
    !Array.isArray(results)
  )
    return false;
  if (value.all !== undefined && value.all !== true) return false;
  if (value.runs !== undefined && typeof value.runs !== 'number') return false;
  const fixtures = schedule(count, map as LeagueMap, seed, byPolicy, value.runs, value.all);
  return (
    fixtures.length > 0 &&
    (completed ? results.length === fixtures.length : results.length < fixtures.length) &&
    results.every((result, i) => validLeagueResult(result, fixtures[i]!))
  );
}

/** Only store the completed prefix. Seats, ranks and points are always derived from the original schedule. */
export function parseLeagueArchive(raw: string): GameResult<LeagueArchive> {
  const decoded = parseBoundedJson(raw, 96_000, 6000);
  if (!decoded.ok) return decoded;
  const v = decoded.value;
  if (
    !exact(v, ['version', 'pending', 'history']) ||
    v.version !== 1 ||
    !(v.pending === null || validSeries(v.pending, false)) ||
    !Array.isArray(v.history) ||
    v.history.length > LEAGUE_HISTORY_LIMIT ||
    !v.history.every((entry): entry is LeagueSeries => validSeries(entry, true))
  )
    return { ok: false, error: 'CPUリーグ戦の保存データが不正です。' };
  return { ok: true, value: { version: 1, pending: v.pending, history: v.history } };
}
