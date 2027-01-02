import { layoutKey, layoutKeys, readLayout } from './assistLayout';
import { PUZZLE_PROGRESS_KEY, puzzleProgress } from './tacticalPuzzles';
import { relayBytes, relayKeys, readBackupRelay, readRelay } from './asyncMulti';
import { LEAGUE_KEY, parseLeagueArchive } from './leagueArchive';
import { ASYNC_KEYS, isAsyncKey, parseAsyncMatch } from './asyncTurns';
import { MATCH_PRESETS_KEY, parseMatchPresets } from './matchPresets';
import { RECEIPTS, receipts } from './turnReceipts';
import { PLAYER_STATS_KEY, parsePlayerStats } from './playerStats';
import { BATTLEFIELD_RECORDS_KEY, parseBattlefieldRecords } from './battlefieldRecords';
import { ACTION_SCENE_SETTINGS_KEY, parseActionSceneSettings } from './actionSceneSettings';
import { BATTLE_SCENE_SETTINGS_KEY, parseBattleSceneSettings } from './battleSceneSettings';
import { isResearchKey, parseResearch } from './research';
import { isFourArmySaveKey, FOUR_ARMY_FILE_BYTES, FOUR_RESEARCH_KEY } from './fourArmySaveMetadata';
import { FOUR_ARMY_MUSIC_KEY, MUSIC_SETTINGS_KEY, parseFourArmyMusic, parseMusicSettings } from './musicSettings';
import { CAMPAIGN_STORAGE_KEY, NORTH_CORRIDOR_ID, NORTH_CORRIDOR_PROGRESS_KEY, parseCampaignProgress } from './campaign';
import { DAILY_GOAL_KEY, DAILY_RECORDS_KEY, WEEKLY_RECORDS_KEY, dailyGoal, parseDailyRecords } from './dailyChallenge';
import { DEPLOYMENT_PRESETS_KEY, parseDeploymentPresets } from './deploymentPresets';
import { OPERATION_RECORDS_KEY, parseOperationRecords } from './operationRecords';
import { parseBoundedJson } from './jsonBoundary';
import { captureCustomScenarioCatalog, CUSTOM_SCENARIOS_KEY, loadCustomScenarios, restoreCustomScenarioCatalog } from './maps';
import { AUTO_SAVE_KEY, MANUAL_SAVE_KEY, MAX_SAVE_SLOTS, parseSavedGame, SAVE_SLOT_INDEX_KEY, SAVE_SLOT_PREFIX, writeStorageChanges, type StorageLike } from './session';
import type { GameResult } from './types';

import { appEntries, MAX_BACKUP_BYTES } from './backupExport';
export interface BackupPreview {
  createdAt?: string;
  entryCount: number;
  saveCount: number;
  hasScenarios: boolean;
  hasCampaign: boolean;
  /** Present only when the backup carries daily challenge records, which versions before #230 reject. */
  hasDaily?: boolean;
  removedEntryCount: number;
  replacesAsync?: boolean;
  asyncChanges?: string[];
  asyncCount?: number;
}
const isMultiplayerRecord = (key: string) => isFourArmySaveKey(key) || key === FOUR_RESEARCH_KEY;
const validatedBackups = new WeakMap<BackupPreview, Map<string, string>>();

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

function inspectBackup(text: string, asyncMatches: Set<string>): GameResult<{ entries: Map<string, string>; createdAt?: string }> {
  const parsed = parseBoundedJson(text, MAX_BACKUP_BYTES);
  if (!parsed.ok) return parsed;
  const v = parsed.value;
  if (!isRecord(v) || v.schemaVersion !== 1 || !Array.isArray(v.entries) || v.entries.length > 256) return { ok: false, error: 'バックアップ形式が不正です。' };
  const entries = new Map<string, string>();
  for (const e of v.entries) {
    if (
      !Array.isArray(e) ||
      e.length !== 2 ||
      typeof e[0] !== 'string' ||
      !e[0].startsWith('ministr.') ||
      typeof e[1] !== 'string' ||
      e[1].length > (isMultiplayerRecord(e[0]) ? FOUR_ARMY_FILE_BYTES : relayKeys.includes(e[0]) ? relayBytes : 1_000_000) ||
      entries.has(e[0])
    )
      return { ok: false, error: 'バックアップの項目が不正です。' };
    entries.set(e[0], e[1]);
  }
  const valid = validateLegacyEntries(entries, asyncMatches);
  if (!valid.ok) return valid;
  return { ok: true, value: { entries, ...(typeof v.createdAt === 'string' ? { createdAt: v.createdAt } : {}) } };
}
function validateLegacyEntries(entries: Map<string, string>, asyncMatches: Set<string>): GameResult<void> {
  const candidate: StorageLike = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: () => {},
    removeItem: () => {},
  };
  const originalCatalog = captureCustomScenarioCatalog();
  try {
    const catalog = loadCustomScenarios(candidate);
    if (!catalog.ok) return catalog;

    for (const [key, raw] of entries) {
      if (key === CUSTOM_SCENARIOS_KEY) continue;
      if (key === MANUAL_SAVE_KEY || key === AUTO_SAVE_KEY || key.startsWith(SAVE_SLOT_PREFIX)) {
        const saved = parseSavedGame(raw);
        if (!saved.ok) return { ok: false, error: `${key}: ${saved.error}` };
      } else if (relayKeys.includes(key)) {
        // Full verification follows after restoring the live scenario catalog.
        continue;
      } else if (key === LEAGUE_KEY) {
        const archive = parseLeagueArchive(raw);
        if (!archive.ok) return archive;
      } else if (isAsyncKey(key)) {
        const match = parseAsyncMatch(raw);
        if (!match.ok || asyncMatches.has(match.value.matchId)) return { ok: false, error: '非同期対戦の保存データが不正または重複しています。' };
        asyncMatches.add(match.value.matchId);
      } else if (isResearchKey(key)) {
        const study = parseResearch(raw);
        if (!study.ok) return { ok: false, error: `${key}: ${study.error}` };
      } else if (isMultiplayerRecord(key)) {
        continue;
      } else if (key === CAMPAIGN_STORAGE_KEY || key === NORTH_CORRIDOR_PROGRESS_KEY) {
        const campaign = parseCampaignProgress(raw, key === NORTH_CORRIDOR_PROGRESS_KEY ? NORTH_CORRIDOR_ID : undefined);
        if (!campaign.ok) return campaign;
      } else if (key === SAVE_SLOT_INDEX_KEY) {
        const index = parseBoundedJson(raw, 32_000);
        if (!index.ok || !Array.isArray(index.value) || index.value.length > MAX_SAVE_SLOTS) return { ok: false, error: 'セーブ索引が不正です。' };
        const ids = new Set<string>();
        for (const slot of index.value) {
          if (
            !isRecord(slot) ||
            typeof slot.id !== 'string' ||
            !/^[a-z0-9][a-z0-9-]{0,47}$/.test(slot.id) ||
            ['manual', 'auto'].includes(slot.id) ||
            ids.has(slot.id) ||
            typeof slot.name !== 'string' ||
            !slot.name.trim() ||
            slot.name.length > 40 ||
            !entries.has(`${SAVE_SLOT_PREFIX}${slot.id}`)
          )
            return { ok: false, error: 'セーブ索引が不正です。' };
          ids.add(slot.id);
        }
      } else if (key === DEPLOYMENT_PRESETS_KEY) {
        const presets = parseDeploymentPresets(raw);
        if (!presets.ok) return presets;
      } else if (key === MATCH_PRESETS_KEY) {
        const presets = parseMatchPresets(raw);
        if (!presets.ok) return presets;
      } else if (key === PUZZLE_PROGRESS_KEY) {
        if (!puzzleProgress(raw)) return { ok: false, error: '詰め戦術の記録が不正です。' };
      } else if (key === RECEIPTS) {
        if (!receipts(raw)) return { ok: false, error: '手番受領記録が不正です。' };
      } else if (key === PLAYER_STATS_KEY) {
        const stats = parsePlayerStats(raw);
        if (!stats.ok) return stats;
      } else if (key === BATTLEFIELD_RECORDS_KEY) {
        const records = parseBattlefieldRecords(raw);
        if (!records.ok) return records;
      } else if (key === OPERATION_RECORDS_KEY) {
        const records = parseOperationRecords(raw);
        if (!records.ok) return records;
      } else if (key === DAILY_GOAL_KEY) {
        if (!dailyGoal(raw)) return { ok: false, error: '追加目標が不正です。' };
      } else if (key === DAILY_RECORDS_KEY || key === WEEKLY_RECORDS_KEY) {
        const daily = parseDailyRecords(raw, key === WEEKLY_RECORDS_KEY);
        if (!daily.ok) return daily;
      } else if (key === MUSIC_SETTINGS_KEY) {
        if (!parseMusicSettings(raw)) return { ok: false, error: 'BGM設定が不正です。' };
      } else if (key === FOUR_ARMY_MUSIC_KEY) {
        if (!parseFourArmyMusic(raw)) return { ok: false, error: '複数軍のBGM設定が不正です。' };
      } else if (key === 'ministr.sound.settings') {
        const settings = parseBoundedJson(raw, 1000);
        if (
          !settings.ok ||
          !isRecord(settings.value) ||
          typeof settings.value.muted !== 'boolean' ||
          typeof settings.value.volume !== 'number' ||
          settings.value.volume < 0 ||
          settings.value.volume > 1
        )
          return { ok: false, error: '音量設定が不正です。' };
      } else if (key === BATTLE_SCENE_SETTINGS_KEY) {
        if (!parseBattleSceneSettings(raw)) return { ok: false, error: 'バトルシーン設定が不正です。' };
      } else if (key === ACTION_SCENE_SETTINGS_KEY) {
        if (!parseActionSceneSettings(raw)) return { ok: false, error: '占領・補給演出の設定が不正です。' };
      } else if (key === layoutKey || Object.values(layoutKeys).includes(key)) {
        if (!readLayout(raw)) return { ok: false, error: '操作ボタンの配置が不正です。' };
      } else if (key === 'ministr.turnAssist') {
        if (!/^(always|important|manual)\/(yes|no)$/.test(raw)) return { ok: false, error: '手番の表示設定が不正です。' };
      } else if (key === 'ministr.confirmEndTurnWithUnacted') {
        if (!['true', 'false'].includes(raw)) return { ok: false, error: '操作設定が不正です。' };
      } else if (key === 'ministr.locale') {
        if (!['ja', 'en'].includes(raw)) return { ok: false, error: '言語設定が不正です。' };
      } else return { ok: false, error: `未対応の保存項目です: ${key}` };
    }
  } finally {
    // Validate legacy saves against the candidate catalog without changing the live catalog.
    restoreCustomScenarioCatalog(originalCatalog);
  }
  return { ok: true, value: undefined };
}
const exchangeKeys = [...ASYNC_KEYS, ...relayKeys];
function slotInfo(raw: string | null | undefined) {
  if (raw == null) return '—';
  try {
    const r = JSON.parse(raw);
    const id = String(r.packet?.id ?? r.matchId).slice(0, 8);
    if (!/^[a-f0-9]{8}$/i.test(id)) return '?';
    return id + (r.packet ? ' · C' + r.packet.commands.length : ' · T' + r.turns.length + ' +' + r.draft.length);
  } catch {
    return '?';
  }
}
function makePreview(storage: StorageLike, candidate: { entries: Map<string, string>; createdAt?: string }): GameResult<BackupPreview> {
  try {
    const { entries, createdAt } = candidate,
      keys = new Set(entries.keys());
    const replacesAsync = [...ASYNC_KEYS, ...relayKeys].some((key) => {
      const previous = storage.getItem(key);
      return previous !== null && previous !== entries.get(key);
    });
    const asyncChanges = exchangeKeys.flatMap((key) => {
      const a = storage.getItem(key),
        b = entries.get(key) ?? null;
      const name = isAsyncKey(key) ? '2 / #' + (ASYNC_KEYS.indexOf(key) + 1) : '3–4 / #' + (relayKeys.indexOf(key) + 1);
      return a === b ? [] : [name + '   ' + slotInfo(a) + ' → ' + slotInfo(b)];
    });
    const asyncCount = exchangeKeys.filter((k) => keys.has(k)).length;
    const preview: BackupPreview = {
      ...(asyncCount ? { asyncCount } : {}),
      ...(asyncChanges.length ? { asyncChanges } : {}),
      ...(replacesAsync ? { replacesAsync: true } : {}),
      ...(createdAt === undefined ? {} : { createdAt }),
      entryCount: keys.size,
      saveCount: [...keys].filter(
        (k) =>
          ((k === MANUAL_SAVE_KEY || k === AUTO_SAVE_KEY || k.startsWith(SAVE_SLOT_PREFIX)) && k !== SAVE_SLOT_INDEX_KEY) ||
          isMultiplayerRecord(k) ||
          isAsyncKey(k) ||
          relayKeys.includes(k),
      ).length,
      hasScenarios: keys.has(CUSTOM_SCENARIOS_KEY),
      hasCampaign: keys.has(CAMPAIGN_STORAGE_KEY) || keys.has(NORTH_CORRIDOR_PROGRESS_KEY),
      ...(keys.has(DAILY_RECORDS_KEY) ? { hasDaily: true } : {}),
      removedEntryCount: [...appEntries(storage).keys()].filter((k) => !keys.has(k)).length,
    };
    validatedBackups.set(preview, entries);
    return { ok: true, value: preview };
  } catch {
    return { ok: false, error: '現在の保存項目を読み出せませんでした。' };
  }
}
export function previewBackupSync(storage: StorageLike, text: string, verify: (raw: string, key: string) => GameResult<unknown>): GameResult<BackupPreview> {
  const asyncMatches = new Set<string>();
  const inspected = inspectBackup(text, asyncMatches);
  if (!inspected.ok) return inspected;
  for (const [key, raw] of inspected.value.entries)
    if (relayKeys.includes(key)) {
      const relay = readRelay(raw);
      if (!relay || asyncMatches.has(relay.packet.id)) return { ok: false, error: '複数軍の手番記録が不正です。' };
      asyncMatches.add(relay.packet.id);
    } else if (isMultiplayerRecord(key)) {
      const result = verify(raw, key);
      if (!result.ok) return { ok: false, error: `${key}: ${result.error}` };
    }
  return makePreview(storage, inspected.value);
}
/** Legacy candidates finish in one catalog transaction, before any asynchronous four-army replay. */
export async function previewBackupAsync(storage: StorageLike, text: string, current: () => boolean = () => true): Promise<GameResult<BackupPreview> | undefined> {
  if (!current()) return;
  const asyncMatches = new Set<string>();
  const inspected = inspectBackup(text, asyncMatches);
  if (!inspected.ok) return inspected;
  for (const [key, raw] of inspected.value.entries)
    if (relayKeys.includes(key)) {
      const relay = await readBackupRelay(raw, current);
      if (!current()) return;
      if (!relay || asyncMatches.has(relay.packet.id)) return { ok: false, error: '複数軍の手番記録が不正です。' };
      asyncMatches.add(relay.packet.id);
    } else if (isMultiplayerRecord(key)) {
      let verify: (raw: string, current: () => boolean) => Promise<GameResult<unknown> | undefined>;
      try {
        verify =
          key === FOUR_RESEARCH_KEY ? (await import('./fourArmyResearch')).verifyFourResearchAsync : (await import('./fourArmySpectatorSave')).verifyFourArmySpectatorSaveAsync;
      } catch {
        return current() ? { ok: false, error: '複数軍の保存検証を読み込めませんでした。ページを再読み込みしてください。' } : undefined;
      }
      if (!current()) return;
      const result = await verify(raw, current);
      if (!result) return;
      if (!result.ok) return { ok: false, error: `${key}: ${result.error}` };
    }
  return current() ? makePreview(storage, inspected.value) : undefined;
}
/** A prepared preview is branded locally and keeps its verified replacement set private. */
export function restorePreparedBackup(storage: StorageLike, source: BackupPreview, asyncOnly = false): GameResult<void> {
  const entries = validatedBackups.get(source);
  if (!entries) return { ok: false, error: 'バックアップの事前検証が必要です。' };

  try {
    if (asyncOnly) {
      if (!exchangeKeys.some((k) => entries.has(k))) return { ok: false, error: '非同期対戦の記録がありません。' };
      return writeStorageChanges(storage, new Map([...exchangeKeys, RECEIPTS].map((k) => [k, entries.get(k) ?? null])));
    }
    const changes = new Map<string, string | null>([...appEntries(storage).keys()].map((key) => [key, null]));
    for (const entry of entries) changes.set(...entry);
    return writeStorageChanges(storage, changes);
  } catch {
    return { ok: false, error: '復元前のデータを読み出せませんでした。' };
  }
}
