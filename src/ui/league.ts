import type { FourArmyCpuOptions } from '../ai/fourArmyCpu';

import {
  LEAGUE_KEY,
  LEAGUE_HISTORY_LIMIT,
  parseLeagueArchive,
  schedule,
  type Fixture,
  type LeagueMatch,
  type LeagueSeries,
  type LeagueArchive,
  type Profile,
} from '../game/leagueArchive';
import type { createBrowserStorage } from './storage';

export {
  leagueMaps,
  leagueProfiles,
  schedule,
  validLeagueResult,
  LEAGUE_HISTORY_LIMIT,
  type Fixture,
  type LeagueCount,
  type LeagueMap,
  type LeagueSeries,
  type LeagueMatch,
  type LeagueResult,
} from '../game/leagueArchive';
export const profileSettings: Record<Profile, FourArmyCpuOptions> = {
  easy: { difficulty: 'easy', policy: 'balanced' },
  normal: { difficulty: 'normal', policy: 'balanced' },
  hard: { difficulty: 'hard', policy: 'balanced' },
  offense: { difficulty: 'hard', policy: 'offensive' },
  defense: { difficulty: 'hard', policy: 'defensive' },
};

export function standings(fixtures: Fixture[], completed: LeagueMatch[]) {
  const players = new Set(fixtures.flatMap((f) => f.seats));
  const rows = [...players]
    .map((id) => {
      const games = completed.filter((m) => m.seats.includes(id));
      const wins = games.filter((m) => m.winner === id).length;
      const draws = games.filter((m) => m.winner === null).length;
      return { id, games: games.length, wins, draws, losses: games.length - wins - draws, points: 3 * wins + draws };
    })
    .sort((a, b) => b.points - a.points || b.wins - a.wins);
  return rows.map((row) => ({ ...row, rank: 1 + rows.findIndex((r) => r.points === row.points && r.wins === row.wins) }));
}

export function matchesFor(series: LeagueSeries) {
  const fixtures = schedule(series.count, series.map, series.seed, series.byPolicy, series.runs, series.all);
  const results = series.results.map((result, i) => ({ ...fixtures[i]!, ...result }));
  return { fixtures, results };
}

export type LeagueStorage = Pick<ReturnType<typeof createBrowserStorage>, 'getItem' | 'setItem' | 'checkForChanges' | 'persistent'>;

/** Keep computed results in this dialog if a write fails. Destructive operations take effect only on successful persistence. */
export class LeagueBook {
  private original: string | null;
  archive: LeagueArchive = { version: 1, pending: null, history: [] };
  invalid = false;
  dirty = false;
  constructor(
    private storage: LeagueStorage,
    private writable: () => boolean,
  ) {
    this.original = storage.getItem(LEAGUE_KEY);
    if (this.original === null) return;
    const parsed = parseLeagueArchive(this.original);
    if (parsed.ok) this.archive = parsed.value;
    else this.invalid = true;
  }
  private save(next: LeagueArchive) {
    if (this.storage.checkForChanges() || !this.storage.persistent || !this.writable() || this.storage.getItem(LEAGUE_KEY) !== this.original) return false;
    const raw = JSON.stringify(next);
    try {
      this.storage.setItem(LEAGUE_KEY, raw);
    } catch {
      return false;
    }
    this.original = raw;
    this.archive = next;
    this.dirty = false;
    this.invalid = false;
    return true;
  }
  record(series: LeagueSeries) {
    const { history } = this.archive;
    const complete = series.results.length === schedule(series.count, series.map, series.seed, series.byPolicy, series.runs, series.all).length;
    this.archive = complete ? { version: 1, pending: null, history: [series, ...history].slice(0, LEAGUE_HISTORY_LIMIT) } : { version: 1, pending: series, history };
    this.dirty = true;
    this.retry();
  }
  retry() {
    return !this.invalid && this.save(this.archive);
  }
  remove(series: LeagueSeries) {
    const { pending, history } = this.archive;
    if (this.dirty || this.invalid || (series !== pending && !history.includes(series))) return false;
    return this.save({ version: 1, pending: series === pending ? null : pending, history: history.filter((s) => s !== series) });
  }
  resetInvalid() {
    return this.invalid && this.save({ version: 1, pending: null, history: [] });
  }
}

function grouped(history: LeagueSeries[]) {
  const groups = new Map<string, LeagueMatch[]>();
  for (const series of history)
    for (const match of matchesFor(series).results) {
      const key = [series.count, match.map, series.byPolicy].join('/');
      const group = groups.get(key) ?? [];
      group.push(match);
      groups.set(key, group);
    }
  return [...groups.values()];
}
export function leagueStats(history: LeagueSeries[]) {
  return grouped(history).flatMap((matches) =>
    standings(matches, matches).map((row) => ({
      ...row,
      map: matches[0]!.map,
      count: matches[0]!.seats.length,
      policy: matches.some((m) => m.seats.includes('offense')),
      rate: Math.round((1000 * row.wins) / row.games) / 10,
    })),
  );
}
export function seatStats(history: LeagueSeries[]) {
  return grouped(history).map((matches) => {
    const first = matches[0]!;
    const classified = matches.filter((m) => m.ending !== undefined);
    return {
      map: first.map,
      count: first.seats.length,
      policy: matches.some((m) => m.seats.includes('offense')),
      games: matches.length,
      mean: Math.round((matches.reduce((n, m) => n + m.rounds, 0) * 10) / matches.length) / 10,
      classified: classified.length,
      natural: classified.filter((m) => m.ending === 'natural').length,
      wins: first.seats.map((_, i) => matches.filter((m) => m.winner === m.seats[i]).length),
    };
  });
}
export function leagueCsv(matches: LeagueMatch[]) {
  return [
    'map,armies,seed,seat1,seat2,seat3,seat4,winner,rounds,ending,winningSeat',
    ...matches.map((m) =>
      [
        m.map,
        m.seats.length,
        m.seed,
        ...Array.from({ length: 4 }, (_, i) => m.seats[i] ?? ''),
        m.winner ?? 'draw',
        m.rounds,
        m.ending ?? 'unknown',
        m.winner ? m.seats.indexOf(m.winner) + 1 : '',
      ].join(','),
    ),
  ].join('\r\n');
}

// Archive order is newest first. Compare only the same roster and battlefield,
// even when a series was run across multiple fields.
export function leagueTrends(history: LeagueSeries[]) {
  const series = [...history].reverse().map((entry) => leagueStats([entry]));
  return leagueStats(history).map((row) => {
    const samples = series.flatMap((rows) => rows.filter((r) => r.map === row.map && r.count === row.count && r.policy === row.policy && r.id === row.id));
    const last = samples.at(-1)!;
    const previous = samples.at(-2);
    return { ...row, samples, change: previous ? Math.round((last.wins / last.games - previous.wins / previous.games) * 1000) / 10 : undefined };
  });
}

// Compare exactly the same battlefield, ordered seats and seed. A multiplayer
// result belongs to the entire fixture and is never treated as a duel.
export function leagueComparison(results: LeagueMatch[], history: LeagueSeries[], selected?: LeagueSeries) {
  const key = (m: LeagueMatch) => [m.map, m.seed, ...m.seats].join('/');
  const reference = new Map<string, LeagueMatch>();
  const index = selected ? history.indexOf(selected) : -1;
  for (const series of history.slice(index + 1)) {
    for (const previous of matchesFor(series).results) {
      if (!reference.has(key(previous))) reference.set(key(previous), previous);
    }
  }
  const paired = results.flatMap((match) => {
    const previous = reference.get(key(match));
    return previous ? [{ match, previous }] : [];
  });
  const profiles = [...new Set(results.flatMap((r) => r.seats))];
  const pairs = profiles.flatMap((left, i) =>
    profiles.slice(i + 1).flatMap((right) => {
      const duels = results.filter((r) => r.seats.length === 2 && r.seats.includes(left) && r.seats.includes(right));
      if (!duels.length) return [];
      const wins = duels.filter((r) => r.winner === left).length,
        losses = duels.filter((r) => r.winner === right).length;
      return [{ left, right, wins, losses, draws: duels.length - wins - losses }];
    }),
  );
  const rates = profiles.map((id) => {
    const played = results.filter((m) => m.seats.includes(id));
    const wins = played.filter((m) => m.winner === id).length;
    const same = paired.filter((p) => p.match.seats.includes(id));
    const delta = same.reduce((d, p) => d + Number(p.match.winner === id) - Number(p.previous.winner === id), 0);
    return { id, wins, games: played.length, matched: same.length, delta };
  });
  return {
    rates,
    pairs,
    matched: paired.length,
    changed: paired.filter((p) => p.match.winner !== p.previous.winner).length,
    roundDelta: paired.length ? Math.round((10 * paired.reduce((d, p) => d + p.match.rounds - p.previous.rounds, 0)) / paired.length) / 10 : 0,
  };
}
