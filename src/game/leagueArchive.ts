import { parseBoundedJson } from './jsonBoundary';
import type { GameResult } from './types';

export const leagueMaps = {
  duel: ['outpost-assault', 'marsh-causeway', 'canyon-passes'],
  multi: ['skirmish', 'outpost', 'canyon', 'marsh', 'strait'],
} as const;
export type LeagueCount = 2 | 3 | 4;
export type LeagueMap = (typeof leagueMaps)[keyof typeof leagueMaps][number];
export const leagueProfiles = ['easy', 'normal', 'hard', 'offense', 'defense'] as const;
export type Profile = (typeof leagueProfiles)[number];
export type LeagueBatch = true | 'expanded';
export type LeagueTeams = true | 'solo' | 'assisted' | 'reinforced' | 'balanced' | 'armor' | 'standardTeams';
export interface Fixture {
  teams?: LeagueTeams;
  // Zero-based solo position is derived from the schedule, never serialized in a result.
  solo?: number;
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

/** The first seat of each side is its stable result ID, even if it is eliminated. */
export function leagueSides(fixture: Fixture): number[][] {
  if (fixture.teams === true || fixture.teams === 'balanced' || fixture.teams === 'standardTeams')
    return [
      [0, 2],
      [1, 3],
    ];
  const seats = fixture.seats.map((_, i) => i);
  if (fixture.solo !== undefined) return [[fixture.solo], seats.filter((i) => i !== fixture.solo)];
  return seats.map((i) => [i]);
}

/** A home-and-away series or a full rotation of the opening positions. */
export function schedule(
  count: LeagueCount,
  map: LeagueMap,
  seed: number,
  byPolicy: boolean,
  runs = 1,
  all: LeagueBatch | false = false,
  teams: LeagueTeams | false = false,
): Fixture[] {
  if (
    teams === true || teams === 'balanced' || teams === 'standardTeams'
      ? count !== 4
      : teams !== false && (count !== 3 || (teams !== 'solo' && teams !== 'assisted' && teams !== 'reinforced' && teams !== 'armor'))
  )
    return [];
  if (![2, 3, 4].includes(count) || !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) return [];
  if (all) {
    // Older all-field multiplayer schedules always contain just the original two fields.
    const fields = count === 2 ? leagueMaps.duel : all === 'expanded' ? leagueMaps.multi : leagueMaps.multi.slice(0, 2);
    if (map !== fields[0] || (all === 'expanded' && count === 2) || (teams && all === true)) return [];
    return fields.flatMap((field) => schedule(count, field, seed, byPolicy, runs, false, teams));
  }
  if (!Number.isInteger(runs) || runs < 1 || runs > 5 || seed + runs - 1 > 0xffffffff) return [];
  if (runs > 1) return Array.from({ length: runs }, (_, i) => schedule(count, map, seed + i, byPolicy, 1, false, teams)).flat();
  const options: readonly LeagueMap[] = count === 2 ? leagueMaps.duel : leagueMaps.multi;
  if (!options.includes(map)) return [];
  const entrants: Profile[] = count === 4 ? ['normal', 'hard', 'offense', 'defense'] : byPolicy ? ['hard', 'offense', 'defense'] : ['easy', 'normal', 'hard'];
  if (count === 2) return entrants.flatMap((a) => entrants.filter((b) => a !== b).map((b) => ({ map, seed, seats: [a, b] })));
  if (teams === 'solo' || teams === 'assisted' || teams === 'reinforced' || teams === 'armor') {
    // Rotate the solo army through all three sites. Swap the allies as well
    // so the same partner never has to take the same flank every time.
    return entrants.flatMap((_, solo) =>
      entrants.flatMap((player) => {
        const others = entrants.filter((id) => id !== player);
        return [others, [...others].reverse()].map((allies) => {
          const seats = [...allies];
          seats.splice(solo, 0, player);
          return { map, seed, teams, solo, seats };
        });
      }),
    );
  }
  // Seats 1+3 face 2+4. Cycle all three possible partnerships through every site.
  const lineups = teams
    ? [
        [0, 1, 2, 3],
        [0, 2, 1, 3],
        [0, 1, 3, 2],
      ].map((order) => order.map((index) => entrants[index]!))
    : [entrants];
  return lineups.flatMap((lineup) => lineup.map((_, i) => ({ map, seed, seats: [...lineup.slice(i), ...lineup.slice(0, i)], ...(teams ? { teams } : {}) })));
}

/** Bump the archive version when changing league lineups, maps, scheduling or match rules. */
export const LEAGUE_RULES = { classic: 17, cpu: 'four-army-cpu-v27', layout: { skirmish: [3, 2], outpost: [3, 2], canyon: [30, 31], marsh: [30, 31], strait: [21, 32] } } as const;
export const LEAGUE_COMMAND_LIMIT = 8_000;
export const LEAGUE_KEY = 'ministr.league.v1';
export const LEAGUE_HISTORY_LIMIT = 10;

export interface LeagueSeries {
  runs?: number;
  all?: LeagueBatch;
  teams?: LeagueTeams;
  count: LeagueCount;
  map: LeagueMap;
  seed: number;
  byPolicy: boolean;
  updatedAt: number;
  results: LeagueResult[];
}
export interface LeagueArchive {
  version: 1 | 2 | 3 | 4 | 5;
  pending: LeagueSeries | null;
  history: LeagueSeries[];
}

// Retain v1 for archives that still contain only the original fixture formats.
export function leagueArchive(pending: LeagueSeries | null, history: LeagueSeries[]): LeagueArchive {
  const standard = (s: LeagueSeries) => s.teams === 'armor' || s.teams === 'standardTeams';
  if ((pending && standard(pending)) || history.some(standard)) return { version: 5, pending, history };
  const adjusted = (s: LeagueSeries) => s.teams === 'reinforced' || s.teams === 'balanced';
  if ((pending && adjusted(pending)) || history.some(adjusted)) return { version: 4, pending, history };
  const asymmetric = (s: LeagueSeries) => s.teams === 'solo' || s.teams === 'assisted';
  if ((pending && asymmetric(pending)) || history.some(asymmetric)) return { version: 3, pending, history };
  const expanded = (s: LeagueSeries) => s.teams || s.all === 'expanded' || (s.count !== 2 && s.map !== 'skirmish' && s.map !== 'outpost');
  return { version: (pending && expanded(pending)) || history.some(expanded) ? 2 : 1, pending, history };
}

function exact(value: unknown, fields: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length && fields.every((k) => Object.hasOwn(value, k));
}
export function validLeagueResult(value: unknown, fixture: Fixture): value is LeagueResult {
  // Multiplayer deadlines settle at the next round boundary.
  const maxRound =
    fixture.teams === 'armor' ? 31 : fixture.teams === 'standardTeams' ? 33 : fixture.seats.length === 2 ? LEAGUE_COMMAND_LIMIT + 1 : fixture.seats.length === 3 ? 22 : 21;
  return (
    exact(value, ['winner', 'rounds', ...(value && typeof value === 'object' && 'ending' in value ? ['ending'] : [])]) &&
    (value.ending === undefined || (value.winner === null ? value.ending === 'draw' : value.ending === 'natural' || value.ending === 'deadline')) &&
    // Team results store one canonical leader. Derive both winners from the fixed seats.
    (value.winner === null || leagueSides(fixture).some((side) => fixture.seats[side[0]!] === value.winner)) &&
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
      ...(value && typeof value === 'object' && 'teams' in value ? ['teams'] : []),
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
  if (value.all !== undefined && value.all !== true && value.all !== 'expanded') return false;
  if (
    value.teams !== undefined &&
    value.teams !== true &&
    value.teams !== 'solo' &&
    value.teams !== 'assisted' &&
    value.teams !== 'reinforced' &&
    value.teams !== 'balanced' &&
    value.teams !== 'armor' &&
    value.teams !== 'standardTeams'
  )
    return false;
  if (value.runs !== undefined && typeof value.runs !== 'number') return false;
  const fixtures = schedule(count, map as LeagueMap, seed, byPolicy, value.runs, value.all, value.teams);
  return (
    fixtures.length > 0 &&
    (completed ? results.length === fixtures.length : results.length < fixtures.length) &&
    results.every((result, i) => validLeagueResult(result, fixtures[i]!))
  );
}

/** Only store the completed prefix. Seats, ranks and points are always derived from the original schedule. */
export function parseLeagueArchive(raw: string): GameResult<LeagueArchive> {
  // Up to 10 completed 450-game rotations and one unfinished rotation.
  const decoded = parseBoundedJson(raw, 320_000, 22_000);
  if (!decoded.ok) return decoded;
  const v = decoded.value;
  if (
    !exact(v, ['version', 'pending', 'history']) ||
    (v.version !== 1 && v.version !== 2 && v.version !== 3 && v.version !== 4 && v.version !== 5) ||
    !(v.pending === null || validSeries(v.pending, false)) ||
    !Array.isArray(v.history) ||
    v.history.length > LEAGUE_HISTORY_LIMIT ||
    !v.history.every((entry): entry is LeagueSeries => validSeries(entry, true)) ||
    v.version !== leagueArchive(v.pending, v.history).version
  )
    return { ok: false, error: 'CPUリーグ戦の保存データが不正です。' };
  return { ok: true, value: { version: v.version, pending: v.pending, history: v.history } };
}
