import { armyCountOptions, multiplayerMaps, type ArmyCount } from './battlefieldFormats';
import { parseBoundedJson } from './jsonBoundary';
import { maps, operationScenarios } from './maps';
import type { GameCommand, SavedMatchMode, StorageLike } from './session';
import { otherPlayer, type GameResult, type GameState, type PlayerId } from './types';

export const BATTLEFIELD_RECORDS_KEY = 'ministr.battlefields.records';
export const SWIFT_ROUND = 15;
export const STRONG_HP = 80;
export const achievements = ['swift', 'lossless', 'strong'] as const;
export type Achievement = (typeof achievements)[number];
const grades = ['C', 'B', 'A', 'S'] as const;
export type BattlefieldFormat = 'classic' | ArmyCount;
export interface BattlefieldRecord {
  mapId: string;
  format: BattlefieldFormat;
  wins: number;
  bestRound: number;
  bestGrade: (typeof grades)[number];
  achievements: Achievement[];
}
interface BattlefieldRecords {
  schemaVersion: 1;
  records: BattlefieldRecord[];
}
export type RecordChange = GameResult<{ changed: boolean; record?: BattlefieldRecord }>;
const failure = (error: string) => ({ ok: false as const, error });
const validMap = (id: unknown, format: unknown) =>
  format === 'classic'
    ? maps.some((m) => m.id === id) || operationScenarios.some((m) => m.id === id)
    : multiplayerMaps.some((map) => map === id && armyCountOptions(map).some((n) => n === format));

function validRecord(record: unknown): record is BattlefieldRecord {
  if (!record || typeof record !== 'object' || Array.isArray(record) || Object.keys(record).length !== 6) return false;
  const r = record as BattlefieldRecord;
  if (!validMap(r.mapId, r.format) || !Number.isSafeInteger(r.wins) || r.wins < 1 || !Number.isSafeInteger(r.bestRound) || r.bestRound < 1) return false;
  if (
    !Array.isArray(r.achievements) ||
    r.achievements.length > achievements.length ||
    r.achievements.some((a) => !achievements.includes(a)) ||
    new Set(r.achievements).size !== r.achievements.length
  )
    return false;
  // Marks accumulate across games. A grade is earned in a single victory.
  const swift = r.bestRound <= SWIFT_ROUND;
  const rank = grades.indexOf(r.bestGrade);
  return rank >= 0 && rank <= r.achievements.length && r.achievements.length <= rank * r.wins && r.achievements.includes('swift') === swift;
}

export function parseBattlefieldRecords(raw: string): GameResult<BattlefieldRecords> {
  const parsed = parseBoundedJson(raw, 64_000, 4096);
  if (!parsed.ok) return parsed;
  const value = parsed.value as Partial<BattlefieldRecords> | null;
  if (!value || value.schemaVersion !== 1 || Object.keys(value).length !== 2 || !Array.isArray(value.records) || value.records.length > 256)
    return failure('戦域別攻略記録の形式が不正です。');
  const rows = new Set<string>();
  for (const record of value.records) {
    if (!validRecord(record)) return failure('戦域別攻略記録の内容が不正です。');
    const key = record.format + '/' + record.mapId;
    if (rows.has(key)) return failure('同じ戦域・形式の攻略記録が重複しています。');
    rows.add(key);
  }
  return { ok: true, value: { schemaVersion: 1, records: value.records } };
}

export function loadBattlefieldRecords(storage: StorageLike): GameResult<BattlefieldRecords> {
  try {
    const raw = storage.getItem(BATTLEFIELD_RECORDS_KEY);
    return raw === null ? { ok: true, value: { schemaVersion: 1, records: [] } } : parseBattlefieldRecords(raw);
  } catch {
    return failure('戦域別攻略記録を読み出せませんでした。');
  }
}

// Called only on the transition to a live victory. Loading a completed save
// never fires it. Equal command sequences in separate rematches still count.
const recorded = new WeakMap<StorageLike, WeakSet<object>>();
export function saveBattlefieldVictory(
  storage: StorageLike,
  terminal: object,
  mapId: string,
  format: BattlefieldFormat,
  round: number,
  losses: number,
  survivors: readonly { hp: number }[],
): RecordChange {
  const seen = recorded.get(storage) ?? new WeakSet<object>();
  if (seen.has(terminal)) return { ok: true, value: { changed: false } };
  const loaded = loadBattlefieldRecords(storage);
  if (!loaded.ok) return loaded;
  const rows = loaded.value.records;
  const old = rows.find((r) => r.mapId === mapId && r.format === format);
  const earned = achievements.filter((a) =>
    a === 'swift' ? round <= SWIFT_ROUND : a === 'lossless' ? losses === 0 : survivors.length > 0 && survivors.reduce((sum, u) => sum + u.hp, 0) >= STRONG_HP * survivors.length,
  );
  const record: BattlefieldRecord = {
    mapId,
    format,
    wins: (old?.wins ?? 0) + 1,
    bestRound: Math.min(old?.bestRound ?? round, round),
    bestGrade: grades[Math.max(earned.length, old ? grades.indexOf(old.bestGrade) : 0)]!,
    achievements: achievements.filter((a) => earned.includes(a) || old?.achievements.includes(a)),
  };
  if (!validRecord(record) || losses < 0) return failure('対局の結果を確認できませんでした。');
  const next = { schemaVersion: 1, records: [...rows.filter((r) => r !== old), record] };
  try {
    storage.setItem(BATTLEFIELD_RECORDS_KEY, JSON.stringify(next));
    recorded.set(storage, seen.add(terminal));
    return { ok: true, value: { changed: true, record } };
  } catch {
    return failure('戦域別攻略記録を保存できませんでした。');
  }
}

interface ClassicResult {
  initial: GameState;
  final: GameState;
  commands: readonly GameCommand[];
  mode: SavedMatchMode;
  human: PlayerId;
  replay: boolean;
  research: boolean;
  campaign: boolean;
}

export function recordClassicVictory(storage: StorageLike, { initial, final, commands, mode, human, replay, research, campaign }: ClassicResult): RecordChange {
  const id = initial.scenarioId;
  // The built-in catalog excludes generated, shared, campaign and daily maps.
  if (replay || research || campaign || mode !== 'cpu' || final.winner !== human || !id || id !== final.scenarioId || !validMap(id, 'classic') || !commands.length)
    return { ok: true, value: { changed: false } };
  const survivors = [...final.units, ...(final.evacuatedUnits ?? [])].filter((u) => u.owner === human);
  // Account for newly created or merged units without replaying the match.
  let losses = initial.units.filter((u) => u.owner === human).length - survivors.length;
  let actor = initial.activePlayer;
  for (const command of commands) {
    if (command.type === 'endTurn') actor = otherPlayer(actor);
    else if (actor === human) losses += Number(command.type === 'produce') - Number(command.type === 'merge');
  }
  const round = Math.max(1, final.turn - Number(commands.at(-1)?.type === 'endTurn' && final.activePlayer === 'red'));
  return saveBattlefieldVictory(storage, final, id, 'classic', round, losses, survivors);
}
