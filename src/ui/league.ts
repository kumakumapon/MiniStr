import type { FourArmyCpuOptions } from '../ai/fourArmyCpu';

import {
  LEAGUE_KEY,
  LEAGUE_HISTORY_LIMIT,
  parseLeagueArchive,
  leagueArchive,
  leagueSides,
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
  type LeagueBatch,
  type LeagueTeams,
} from '../game/leagueArchive';
export const profileSettings: Record<Profile, FourArmyCpuOptions> = {
  easy: { difficulty: 'easy', policy: 'balanced' },
  normal: { difficulty: 'normal', policy: 'balanced' },
  hard: { difficulty: 'hard', policy: 'balanced' },
  offense: { difficulty: 'hard', policy: 'offensive' },
  defense: { difficulty: 'hard', policy: 'defensive' },
};

export function leagueWinners(m: LeagueMatch): Profile[] {
  if (m.winner === null) return [];
  if (!m.teams) return [m.winner];
  const seat = m.seats.indexOf(m.winner);
  const side = leagueSides(m).find((members) => members.includes(seat));
  return side?.map((i) => m.seats[i]!) ?? [];
}
const won = (match: LeagueMatch, id: Profile) => leagueWinners(match).includes(id);
export function standings(fixtures: Fixture[], completed: LeagueMatch[]) {
  const players = new Set(fixtures.flatMap((f) => f.seats));
  const rows = [...players]
    .map((id) => {
      const games = completed.filter((m) => m.seats.includes(id));
      const wins = games.filter((m) => won(m, id)).length;
      const draws = games.filter((m) => m.winner === null).length;
      return { id, games: games.length, wins, draws, losses: games.length - wins - draws, points: 3 * wins + draws };
    })
    .sort((a, b) => b.points - a.points || b.wins - a.wins);
  return rows.map((row) => ({ ...row, rank: 1 + rows.findIndex((r) => r.points === row.points && r.wins === row.wins) }));
}

export function matchesFor(series: LeagueSeries) {
  const fixtures = schedule(series.count, series.map, series.seed, series.byPolicy, series.runs, series.all, series.teams);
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
    const complete = series.results.length === schedule(series.count, series.map, series.seed, series.byPolicy, series.runs, series.all, series.teams).length;
    this.archive = complete ? leagueArchive(null, [series, ...history].slice(0, LEAGUE_HISTORY_LIMIT)) : leagueArchive(series, history);
    this.dirty = true;
    this.retry();
  }
  retry() {
    return !this.invalid && this.save(this.archive);
  }
  remove(series: LeagueSeries) {
    const { pending, history } = this.archive;
    if (this.dirty || this.invalid || (series !== pending && !history.includes(series))) return false;
    return this.save(
      leagueArchive(
        series === pending ? null : pending,
        history.filter((s) => s !== series),
      ),
    );
  }
  resetInvalid() {
    return this.invalid && this.save({ version: 1, pending: null, history: [] });
  }
}

function grouped(history: LeagueSeries[]) {
  const groups = new Map<string, LeagueMatch[]>();
  for (const series of history)
    for (const match of matchesFor(series).results) {
      const key = [series.count, match.map, series.byPolicy, series.teams].join('/');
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
      teams: matches[0]!.teams,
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
      teams: matches[0]!.teams,
      policy: matches.some((m) => m.seats.includes('offense')),
      games: matches.length,
      mean: Math.round((matches.reduce((n, m) => n + m.rounds, 0) * 10) / matches.length) / 10,
      classified: classified.length,
      natural: classified.filter((m) => m.ending === 'natural').length,
      wins: first.seats.map((_, i) => matches.filter((m) => won(m, m.seats[i]!)).length),
    };
  });
}
export function leagueCsv(matches: LeagueMatch[]) {
  const asymmetric = matches.some((m) => m.solo !== undefined);
  return [
    'map,armies,seed,seat1,seat2,seat3,seat4,winner,rounds,ending,winningSeat,format' + (asymmetric ? ',soloSeat' : ''),
    ...matches.map((m) =>
      [
        m.map,
        m.seats.length,
        m.seed,
        ...Array.from({ length: 4 }, (_, i) => m.seats[i] ?? ''),
        leagueWinners(m).join('+') || 'draw',
        m.rounds,
        m.ending ?? 'unknown',
        leagueWinners(m)
          .map((id) => m.seats.indexOf(id) + 1)
          .join('+'),
        m.teams === 'armor'
          ? '1v2-armor'
          : m.teams === 'standardTeams'
            ? '2v2-standard'
            : m.teams === 'balanced'
              ? '2v2-balanced'
              : m.teams === 'reinforced'
                ? '1v2-reinforced'
                : m.teams === 'assisted'
                  ? '1v2-assisted'
                  : m.teams === 'solo'
                    ? '1v2'
                    : m.teams
                      ? '2v2'
                      : m.seats.length === 2
                        ? 'duel'
                        : 'ffa',
        ...(asymmetric ? [m.solo === undefined ? '' : m.solo + 1] : []),
      ].join(','),
    ),
  ].join('\r\n');
}

// Archive order is newest first. Compare only the same roster and battlefield,
// even when a series was run across multiple fields.
export function leagueTrends(history: LeagueSeries[]) {
  const series = [...history].reverse().map((entry) => leagueStats([entry]));
  return leagueStats(history).map((row) => {
    const samples = series.flatMap((rows) => rows.filter((r) => r.map === row.map && r.count === row.count && r.policy === row.policy && r.teams === row.teams && r.id === row.id));
    const last = samples.at(-1)!;
    const previous = samples.at(-2);
    return { ...row, samples, change: previous ? Math.round((last.wins / last.games - previous.wins / previous.games) * 1000) / 10 : undefined };
  });
}

// Compare exactly the same battlefield, ordered seats and seed. A multiplayer
// result belongs to the entire fixture and is never treated as a duel.
export function leagueComparison(results: LeagueMatch[], history: LeagueSeries[], selected?: LeagueSeries) {
  const key = (m: LeagueMatch) => [m.map, m.seed, m.teams, m.solo, ...m.seats].join('/');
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
    const wins = played.filter((m) => won(m, id)).length;
    const same = paired.filter((p) => p.match.seats.includes(id));
    const delta = same.reduce((d, p) => d + Number(won(p.match, id)) - Number(won(p.previous, id)), 0);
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

// Outcomes by profile and starting site, and by partner pair for fixed teams.
export function leagueBreakdown(results: LeagueMatch[]) {
  const sites = new Map<string, { map: LeagueMatch['map']; seat: number; id: Profile; games: number; wins: number }>();
  const solos = new Map<string, { map: LeagueMatch['map']; id: Profile; games: number; wins: number; draws: number }>();
  const partners = new Map<string, { map: LeagueMatch['map']; ids: Profile[]; games: number; wins: number; draws: number }>();
  for (const match of results) {
    match.seats.forEach((id, i) => {
      const key = [match.map, i, id].join('/');
      const row = sites.get(key) ?? { map: match.map, id, seat: i + 1, games: 0, wins: 0 };
      row.games++;
      if (won(match, id)) row.wins++;
      sites.set(key, row);
    });
    if (!match.teams) continue;
    for (const side of leagueSides(match)) {
      const ids = side.map((i) => match.seats[i]!).sort();
      const key = [match.map, ...ids].join('/');
      const id = ids[0]!;
      if (ids.length === 1) {
        const row = solos.get(key) ?? { map: match.map, id, games: 0, wins: 0, draws: 0 };
        row.games++;
        if (match.winner === null) row.draws++;
        else if (won(match, id)) row.wins++;
        solos.set(key, row);
      } else {
        const row = partners.get(key) ?? { map: match.map, ids, games: 0, wins: 0, draws: 0 };
        row.games++;
        if (match.winner === null) row.draws++;
        else if (won(match, id)) row.wins++;
        partners.set(key, row);
      }
    }
  }
  return {
    solos: [...solos.values()],
    sites: [...sites.values()].sort((a, b) => a.map.localeCompare(b.map) || a.seat - b.seat || a.id.localeCompare(b.id)),
    partners: [...partners.values()],
  };
}

// One win per alliance. Comparing seats separately would double-count each win.
// Keep seeds separate so an unfinished rotation cannot be mistaken for a full one.
export function teamBalance(matches: LeagueMatch[]) {
  const rows = new Map<string, { map: LeagueMatch['map']; seed: number; games: number; first: number; second: number; draws: number; natural: number; deadline: number }>();
  for (const m of matches) {
    if (!m.teams) continue;
    const key = [m.map, m.seed, m.teams].join('/');
    const row = rows.get(key) ?? { map: m.map, seed: m.seed, games: 0, first: 0, second: 0, draws: 0, natural: 0, deadline: 0 };
    row.games++;
    if (!m.winner) row.draws++;
    else if (won(m, m.seats[m.solo ?? 0]!)) row.first++;
    else row.second++;
    if (m.ending === 'natural') row.natural++;
    if (m.ending === 'deadline') row.deadline++;
    rows.set(key, row);
  }
  return [...rows.values()];
}
