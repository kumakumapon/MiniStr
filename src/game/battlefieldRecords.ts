import { armyCountOptions, multiplayerMaps, type ArmyCount } from './battlefieldFormats';
import type { FourArmyCommand } from './fourArmyEngine';
import { parseBoundedJson } from './jsonBoundary';
import type { OrderEffects } from './battlefieldActivity';
import { recordPlayerResult, type LossesByKind, type ResultDetails } from './playerStats';
import { maps, operationScenarios } from './maps';
import type { GameCommand, SavedMatchMode, StorageLike } from './session';
import { otherPlayer, type GameResult, type GameState, type PlayerId, type UnitKind } from './types';
import { unitKinds, unitKindSet } from './units';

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
  schemaVersion: 2;
  records: BattlefieldRecord[];
  usedKinds: UnitKind[];
}

export const medals = ['first', 'lossless', 'excellent', 'veteran', 'formats', 'allKinds'] as const;
export type Medal = (typeof medals)[number];
export type RecordChange = GameResult<{ changed: boolean; record?: BattlefieldRecord; newMedals?: Medal[]; statsFailed?: boolean }>;

// Derive the collection from verified records instead of trusting imported badges.
// v1 recorded victories and marks, but cannot tell us which units received orders.
export function medalProgress({ records, usedKinds }: BattlefieldRecords): Record<Medal, [number, number]> {
  const counts = new Set(records.map((r) => (r.format === 'classic' ? 2 : r.format)));
  return {
    first: [Number(records.length > 0), 1],
    lossless: [Number(records.some((r) => r.achievements.includes('lossless'))), 1],
    excellent: [Number(records.some((r) => r.bestGrade === 'S')), 1],
    veteran: [
      Math.min(
        5,
        records.reduce((sum, r) => sum + r.wins, 0),
      ),
      5,
    ],
    formats: [counts.size, 3],
    allKinds: [usedKinds.length, unitKinds.length],
  };
}

export function earnedMedals(progress: ReturnType<typeof medalProgress>): Medal[] {
  return medals.filter((id) => progress[id][0] === progress[id][1]);
}

// Count the player's orders from the validated log, including units subsequently
// lost. New units are already credited by their production command.
export function personalRoster(units: readonly { id: string; kind: UnitKind; owner: string }[], human: string) {
  const opening = new Map(units.filter((u) => u.owner === human).map((u) => [u.id, u.kind]));
  const usedKinds = new Set<UnitKind>();
  function credit(id: string) {
    const kind = opening.get(id);
    if (kind) usedKinds.add(kind);
  }
  let expected = opening.size;
  let captures: number | null = 0;
  let produced = 0;
  let known = true;
  const byKind: LossesByKind = {};
  for (const kind of opening.values()) byKind[kind] = (byKind[kind] ?? 0) + 1;
  return {
    usedKinds,
    losses: (surviving: number) => expected - surviving,
    details(survivors: readonly { kind: UnitKind }[]): ResultDetails {
      const losses = { ...byKind };
      for (const { kind } of survivors) losses[kind] = (losses[kind] ?? 0) - 1;
      for (const kind of unitKinds) if (losses[kind] === 0) delete losses[kind];
      return [captures, produced, known ? losses : null];
    },
    order(command: GameCommand | FourArmyCommand, effect?: boolean | UnitKind) {
      if (command.type === 'produce') {
        produced++;
        byKind[command.kind] = (byKind[command.kind] ?? 0) + 1;
        expected++;
        usedKinds.add(command.kind);
      }
      if (command.type === 'capture' && captures !== null) captures = typeof effect === 'boolean' ? captures + Number(effect) : null;
      if (command.type === 'merge') {
        expected--;
        const kind = typeof effect === 'string' ? effect : (opening.get(command.unitId) ?? opening.get(command.targetId));
        if (kind) byKind[kind] = (byKind[kind] ?? 0) - 1;
        else known = false;
      }
      if ('unitId' in command) credit(command.unitId);
      if ('transportId' in command) credit(command.transportId);
      if (command.type === 'embarkCargo') command.unitIds.forEach(credit);
      if (command.type === 'deployCargo') command.deployments.forEach((d) => credit(d.unitId));
    },
  };
}
const failure = (error: string) => ({ ok: false as const, error });
export const validMap = (id: unknown, format: unknown) =>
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
  const value = parsed.value as (Partial<Omit<BattlefieldRecords, 'schemaVersion'>> & { schemaVersion?: number }) | null;
  if (
    !value ||
    (value.schemaVersion !== 1 && value.schemaVersion !== 2) ||
    Object.keys(value).length !== (value.schemaVersion === 1 ? 2 : 3) ||
    !Array.isArray(value.records) ||
    value.records.length > 256
  )
    return failure('戦域別攻略記録の形式が不正です。');
  const usedKinds = value.schemaVersion === 1 ? [] : value.usedKinds;
  if (
    !Array.isArray(usedKinds) ||
    usedKinds.length > unitKinds.length ||
    (!value.records.length && usedKinds.length > 0) ||
    new Set(usedKinds).size !== usedKinds.length ||
    usedKinds.some((kind) => !unitKindSet.has(kind))
  )
    return failure('戦域別攻略記録の兵種が不正です。');
  const rows = new Set<string>();
  for (const record of value.records) {
    if (!validRecord(record)) return failure('戦域別攻略記録の内容が不正です。');
    const key = record.format + '/' + record.mapId;
    if (rows.has(key)) return failure('同じ戦域・形式の攻略記録が重複しています。');
    rows.add(key);
  }
  return { ok: true, value: { schemaVersion: 2, records: value.records, usedKinds } };
}

export function loadBattlefieldRecords(storage: StorageLike): GameResult<BattlefieldRecords> {
  try {
    const raw = storage.getItem(BATTLEFIELD_RECORDS_KEY);
    return raw === null ? { ok: true, value: { schemaVersion: 2, records: [], usedKinds: [] } } : parseBattlefieldRecords(raw);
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
  usedKinds: ReadonlySet<UnitKind> = new Set(),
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
  const next: BattlefieldRecords = {
    schemaVersion: 2,
    records: [...rows.filter((r) => r !== old), record],
    usedKinds: unitKinds.filter((kind) => loaded.value.usedKinds.includes(kind) || usedKinds.has(kind)),
  };
  const previous = earnedMedals(medalProgress(loaded.value));
  const newMedals = earnedMedals(medalProgress(next)).filter((id) => !previous.includes(id));
  try {
    storage.setItem(BATTLEFIELD_RECORDS_KEY, JSON.stringify(next));
    recorded.set(storage, seen.add(terminal));
    return { ok: true, value: { changed: true, record, newMedals } };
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
  play?: { effects?: OrderEffects; seconds?: number; difficulty?: import('./playerStats').Level };
}

export function recordClassicVictory(storage: StorageLike, { initial, final, commands, mode, human, replay, research, campaign, play }: ClassicResult): RecordChange {
  const id = initial.scenarioId;
  // The built-in catalog excludes generated, shared, campaign and daily maps.
  if (replay || research || campaign || mode !== 'cpu' || (!final.winner && !final.draw) || !id || id !== final.scenarioId || !validMap(id, 'classic') || !commands.length)
    return { ok: true, value: { changed: false } };
  const survivors = [...final.units, ...(final.evacuatedUnits ?? [])].filter((u) => u.owner === human);
  // Account for newly created or merged units without replaying the match.
  const roster = personalRoster(initial.units, human);
  let actor = initial.activePlayer;
  for (const [i, command] of commands.entries()) {
    if (command.type === 'endTurn') actor = otherPlayer(actor);
    else if (actor === human) roster.order(command, play?.effects?.get(i + 1));
  }
  const won = final.winner === human;
  const round = Math.max(1, final.turn - Number(commands.at(-1)?.type === 'endTurn' && final.activePlayer === 'red'));
  const stats =
    play &&
    recordPlayerResult(storage, final, 'classic', won ? 'wins' : final.draw ? 'draws' : 'losses', roster.usedKinds, play.seconds, {
      id,
      round,
      losses: roster.losses(survivors.length),
      details: roster.details(survivors),
      difficulty: play.difficulty,
    });
  if (!won) return withStatsReceipt({ ok: true, value: { changed: false } }, stats);

  return withStatsReceipt(saveBattlefieldVictory(storage, final, id, 'classic', round, roster.losses(survivors.length), survivors, roster.usedKinds), stats);
}

export function withStatsReceipt(record: RecordChange, stats?: GameResult<boolean>): RecordChange {
  return stats && !stats.ok && record.ok ? { ok: true, value: { ...record.value, statsFailed: true } } : record;
}
