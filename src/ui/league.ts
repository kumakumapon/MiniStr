import type { FourArmyCpuOptions } from '../ai/fourArmyCpu';

export const leagueMaps = {
  duel: ['outpost-assault', 'marsh-causeway', 'canyon-passes'],
  multi: ['skirmish', 'outpost'],
} as const;
export type LeagueCount = 2 | 3 | 4;
export type LeagueMap = (typeof leagueMaps)[keyof typeof leagueMaps][number];
export const leagueProfiles = ['easy', 'normal', 'hard', 'offense', 'defense'] as const;
type Profile = (typeof leagueProfiles)[number];
export const profileSettings: Record<Profile, FourArmyCpuOptions> = {
  easy: { difficulty: 'easy', policy: 'balanced' },
  normal: { difficulty: 'normal', policy: 'balanced' },
  hard: { difficulty: 'hard', policy: 'balanced' },
  offense: { difficulty: 'hard', policy: 'offensive' },
  defense: { difficulty: 'hard', policy: 'defensive' },
};
export interface Fixture {
  seats: Profile[];
  map: LeagueMap;
  seed: number;
}
export interface LeagueResult {
  winner: Profile | null;
  rounds: number;
}
export type LeagueMatch = Fixture & LeagueResult;

/** A home-and-away series or a full rotation of the opening positions. */
export function schedule(count: LeagueCount, map: LeagueMap, seed: number, byPolicy: boolean): Fixture[] {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) return [];
  const options: readonly LeagueMap[] = count === 2 ? leagueMaps.duel : leagueMaps.multi;
  if (!options.includes(map)) return [];
  const entrants: Profile[] = count === 4 ? ['normal', 'hard', 'offense', 'defense'] : byPolicy ? ['hard', 'offense', 'defense'] : ['easy', 'normal', 'hard'];
  if (count === 2) return entrants.flatMap((a) => entrants.filter((b) => a !== b).map((b) => ({ map, seed, seats: [a, b] })));
  return entrants.map((_, i) => ({ map, seed, seats: [...entrants.slice(i), ...entrants.slice(0, i)] }));
}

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
