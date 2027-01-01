import type { BattlefieldFormat } from './battlefieldRecords';
import { parseBoundedJson } from './jsonBoundary';
import type { StorageLike } from './session';
import type { GameResult, UnitKind } from './types';
import { unitKindSet } from './units';

export const PLAYER_STATS_KEY = 'ministr.player.stats';
export const statFormats = ['classic', 2, 3, 4] as const;
export interface MatchTotals {
  wins: number;
  losses: number;
  draws: number;
  timed: number;
  seconds: number;
}
export type Level = 'easy' | 'normal' | 'hard' | 'mixed';
export type LossesByKind = Partial<Record<UnitKind, number>>;
export type ResultDetails = [captures: number | null, produced: number, losses: LossesByKind | null];
export type RecentResult = [string, BattlefieldFormat, 'wins' | 'losses' | 'draws', number, number?, Level?, number?, ResultDetails?];
export interface PlayerStats {
  recent?: RecentResult[];
  schemaVersion: 1;
  formats: Record<BattlefieldFormat, MatchTotals>;
  kinds: Partial<Record<UnitKind, { games: number; wins: number }>>;
}

function empty(): MatchTotals {
  return { wins: 0, losses: 0, draws: 0, timed: 0, seconds: 0 };
}

export function games(t: MatchTotals) {
  return t.wins + t.losses + t.draws;
}
export function overall(stats: PlayerStats): MatchTotals {
  const sum = empty();
  for (const format of statFormats) {
    const t = stats.formats[format];
    sum.wins += t.wins;
    sum.losses += t.losses;
    sum.draws += t.draws;
    sum.timed += t.timed;
    sum.seconds += t.seconds;
  }
  return sum;
}

function objectOfSize(value: unknown, size: number) {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === size;
}
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;

function validDetails(value: ResultDetails, total: number) {
  if (!Array.isArray(value) || value.length !== 3) return false;
  const [captures, produced, losses] = value;
  if (!count(produced) || (captures !== null && !count(captures))) return false;
  if (losses === null) return true;
  if (typeof losses !== 'object' || Array.isArray(losses)) return false;
  let sum = 0;
  for (const [kind, n] of Object.entries(losses)) {
    if (!unitKindSet.has(kind) || !count(n) || n === 0) return false;
    sum += n;
  }
  return sum === total;
}

function valid(stats: PlayerStats): boolean {
  if (!objectOfSize(stats, stats?.recent === undefined ? 3 : 4) || stats.schemaVersion !== 1 || !objectOfSize(stats.formats, statFormats.length)) return false;
  if (stats.recent !== undefined) {
    if (!Array.isArray(stats.recent) || stats.recent.length > 2400) return false;
    const counts = new Map<string, number>();
    for (const row of stats.recent) {
      if (!Array.isArray(row) || row.length < 4 || row.length > 8) return false;
      const [id, fmt, result, round] = row;
      if (typeof id !== 'string' || !/^[-a-zA-Z0-9_]{1,100}$/.test(id) || !statFormats.includes(fmt) || !['wins', 'draws', 'losses'].includes(result) || !count(round) || round < 1)
        return false;
      if (row.length >= 5 && !count(row[4]!)) return false;
      if (row.length === 8 && !validDetails(row[7]!, row[4]!)) return false;
      if (row.length >= 7 && (!count(row[6]!) || row[6]! > 8640000000000000)) return false;
      if (row.length >= 6 && !['easy', 'normal', 'hard', 'mixed'].includes(row[5]!)) return false;
      const key = fmt + '/' + id;
      const n = (counts.get(key) ?? 0) + 1;
      if (n > 100) return false;
      counts.set(key, n);
    }
  }
  for (const format of statFormats) {
    const t = stats.formats[format];
    if (!objectOfSize(t, 5) || ![t.wins, t.losses, t.draws, t.timed, t.seconds].every(count) || t.timed > games(t) || (!t.timed && t.seconds)) return false;
  }
  const total = overall(stats);
  if (!count(games(total)) || !count(total.seconds) || !stats.kinds || typeof stats.kinds !== 'object' || Array.isArray(stats.kinds)) return false;
  return Object.entries(stats.kinds).every(
    ([kind, usage]) =>
      unitKindSet.has(kind as UnitKind) &&
      objectOfSize(usage, 2) &&
      count(usage.games) &&
      usage.games > 0 &&
      count(usage.wins) &&
      usage.wins <= Math.min(total.wins, usage.games) &&
      usage.games - usage.wins <= total.losses + total.draws,
  );
}

const invalid = () => ({ ok: false as const, error: 'プレイヤー統計の内容が不正です。' });
const maxBytes = 512_000;
export function parsePlayerStats(raw: string): GameResult<PlayerStats> {
  const parsed = parseBoundedJson(raw, maxBytes, 100_000);
  if (!parsed.ok) return parsed;
  const value = parsed.value as PlayerStats;
  return valid(value) ? { ok: true, value } : invalid();
}
export function loadPlayerStats(storage: StorageLike): GameResult<PlayerStats> {
  try {
    const raw = storage.getItem(PLAYER_STATS_KEY);
    return raw === null ? { ok: true, value: { schemaVersion: 1, formats: { classic: empty(), 2: empty(), 3: empty(), 4: empty() }, kinds: {} } } : parsePlayerStats(raw);
  } catch {
    return { ok: false, error: 'プレイヤー統計を読み出せませんでした。' };
  }
}

// A terminal state belongs to a single live match. Separate rematches may
// have identical logs. Keep neither the logs nor a growing list of match IDs.
const recorded = new WeakMap<StorageLike, WeakSet<object>>();
export function recordPlayerResult(
  storage: StorageLike,
  terminal: object,
  format: BattlefieldFormat,
  result: 'wins' | 'draws' | 'losses',
  usedKinds: ReadonlySet<UnitKind>,
  seconds?: number,
  field?: { id: string; round: number; losses?: number; difficulty?: Level; details?: ResultDetails },
): GameResult<boolean> {
  const seen = recorded.get(storage) ?? new WeakSet<object>();
  if (seen.has(terminal)) return { ok: true, value: false };
  const loaded = loadPlayerStats(storage);
  if (!loaded.ok) return loaded;
  const totals = loaded.value.formats[format];
  totals[result]++;
  if (seconds !== undefined && count(seconds)) {
    totals.seconds += seconds;
    totals.timed++;
  }
  for (const kind of usedKinds) {
    const usage = (loaded.value.kinds[kind] ??= { games: 0, wins: 0 });
    usage.games++;
    if (result === 'wins') usage.wins++;
  }
  if (field) {
    const rows = (loaded.value.recent ??= []);
    const same = rows.filter(([id, fmt]) => id === field.id && fmt === format);
    if (same.length >= 100) rows.splice(rows.indexOf(same[0]!), 1);
    const row: RecentResult = [field.id, format, result, field.round];
    if (field.losses !== undefined && count(field.losses)) {
      row.push(field.losses);
      if (field.difficulty) {
        row.push(field.difficulty, Date.now());
        if (field.details) row.push(field.details);
      }
    }
    rows.push(row);
    if (rows.length > 2400) rows.shift();
  }
  if (!valid(loaded.value)) return invalid();
  try {
    // All stored strings are validated ASCII. Drop the oldest detailed rows
    // if an unusually long history would exceed the reader's byte limit.
    let raw = JSON.stringify(loaded.value);
    if (raw.length > maxBytes && loaded.value.recent) {
      const rows = loaded.value.recent;
      let length = raw.length;
      while (length > maxBytes && rows.length) length -= JSON.stringify(rows.shift()).length + 1;
      raw = JSON.stringify(loaded.value);
    }
    storage.setItem(PLAYER_STATS_KEY, raw);
    recorded.set(storage, seen.add(terminal));
    return { ok: true, value: true };
  } catch {
    return { ok: false, error: 'プレイヤー統計を保存できませんでした。' };
  }
}
