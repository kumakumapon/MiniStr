import { PUZZLE_PROGRESS_KEY } from './tacticalPuzzles';
import { restorePreparedBackup } from './backupValidation';
import { createRelay, relaySave, relayKey, relayBytes } from './asyncMulti';
import { LEAGUE_KEY } from './leagueArchive';
import { ASYNC_KEY, ASYNC_KEYS, advanceAsyncMatch, createAsyncMatch, exportTurn, serializeAsyncMatch } from './asyncTurns';
import { valueOf } from './operations.fixture';
import { loadMusicSettings, MUSIC_SETTINGS_KEY, defaultMusicSettings, loadFourArmyMusic, FOUR_ARMY_MUSIC_KEY, saveFourArmyMusic } from './musicSettings';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DAILY_RECORDS_KEY, loadDailyRecords, saveDailyVictory } from './dailyChallenge';
import { MATCH_PRESETS_KEY } from './matchPresets';
import { PLAYER_STATS_KEY, recordPlayerResult } from './playerStats';
import { exportBackup, previewBackup, previewBackupAsync, restoreBackup } from './backup';
import { CUSTOM_SCENARIOS_KEY, createScenarioInitialState, loadCustomScenarios, maps, saveGameToSlot, scenarioById, scenarioDefinitionToData, type StorageLike } from './index';

class Store implements StorageLike {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}
const pack = (entries: unknown) => JSON.stringify({ schemaVersion: 1, entries });
describe('complete local backup', () => {
  it('restores all asynchronous slots, warns for replacement in any slot and rejects duplicate match IDs', async () => {
    const store = new Store();
    const entries = ASYNC_KEYS.map((key, i) => [
      key,
      serializeAsyncMatch(valueOf(createAsyncMatch('b862427e-92cb-4ee7-891d-2e57bd800c2' + i, 'blue', i === 0 ? 'skirmish' : 'canyon'))),
    ]);
    const backup = pack(entries);
    const preview = await previewBackupAsync(store, backup);
    if (!preview?.ok) throw Error('slots');
    expect(preview.value.saveCount).toBe(3);
    expect(restoreBackup(store, preview.value).ok).toBe(true);
    expect([...store.data]).toEqual(entries);
    expect(valueOf(previewBackup(store, backup)).replacesAsync).toBeUndefined();
    for (const [index, key] of ASYNC_KEYS.entries()) {
      expect(valueOf(previewBackup(store, pack(entries.filter((_, i) => i !== index)))).replacesAsync).toBe(true);
      for (const value of ['{broken', entries[(index + 1) % 3]![1]]) {
        expect(restoreBackup(store, pack(entries.map((e, i) => (i === index ? [key, value] : e)))).ok).toBe(false);
        expect([...store.data]).toEqual(entries);
      }
    }
  });
  it('validates both the complete async history and the local draft before replacing a slot', async () => {
    const store = new Store();
    const match = valueOf(createAsyncMatch('b862427e-92cb-4ee7-891d-2e57bd800c2e', 'red'));
    const pass = valueOf(advanceAsyncMatch(match, [{ type: 'endTurn' }]));
    const draft = valueOf(advanceAsyncMatch(match, [{ type: 'wait', unitId: 'r1' }]));
    const original = serializeAsyncMatch(draft);
    store.setItem(ASYNC_KEY, original);
    const backup = valueOf(exportBackup(store));
    expect(valueOf(previewBackup(store, backup))).toEqual(expect.objectContaining({ saveCount: 1, removedEntryCount: 0 }));
    expect(valueOf(previewBackup(store, backup)).replacesAsync).toBeUndefined();
    expect(valueOf(previewBackup(store, pack([]))).replacesAsync).toBe(true);
    for (const raw of [
      valueOf(exportTurn(pass)),
      serializeAsyncMatch({ ...pass, draft: draft.draft }),
      serializeAsyncMatch({ ...draft, turns: [draft.draft] }),
      serializeAsyncMatch({ ...draft, draft: [...draft.draft, ...draft.draft] }),
    ]) {
      const invalid = pack([[ASYNC_KEY, raw]]);
      expect((await previewBackupAsync(store, invalid))?.ok).toBe(false);
      expect(restoreBackup(store, invalid).ok).toBe(false);
      expect(store.getItem(ASYNC_KEY)).toBe(original);
    }
    store.setItem(ASYNC_KEY, serializeAsyncMatch(pass));
    const preview = await previewBackupAsync(store, backup);
    if (!preview?.ok) throw Error('valid draft rejected');
    expect(preview.value.replacesAsync).toBe(true);
    expect(preview.value.asyncChanges?.[0]).toContain('T1 +0 → b862427e · T0 +1');
    store.setItem('ministr.assistLayout', '0/plan/commander/organizer/compare/groups');
    expect(restorePreparedBackup(store, preview.value, true).ok).toBe(true);
    expect(store.getItem(ASYNC_KEY)).toBe(original);
    expect(store.getItem('ministr.assistLayout')).toBeTruthy();
    expect(restorePreparedBackup(store, valueOf(previewBackup(store, pack([]))), true).ok).toBe(false);
    expect(restoreBackup(store, preview.value).ok).toBe(true);
    expect(store.getItem(ASYNC_KEY)).toBe(original);
  });
  it('restores a v3 solo league prefix and refuses a forged solo position', async () => {
    const series = { count: 3, teams: 'assisted', map: 'canyon', seed: 0, byPolicy: false, updatedAt: 10, results: [{ winner: 'easy', rounds: 10, ending: 'natural' }] };
    const raw = (pending: object) => JSON.stringify({ version: 3, history: [], pending });
    const target = new Store();
    const preview = await previewBackupAsync(target, pack([[LEAGUE_KEY, raw(series)]]));
    if (!preview?.ok) throw Error('Backup rejected');
    expect(restoreBackup(target, preview.value).ok).toBe(true);
    expect(restoreBackup(target, pack([[LEAGUE_KEY, raw({ ...series, solo: 1 })]])).ok).toBe(false);
    expect(target.getItem(LEAGUE_KEY)).toBe(raw(series));
  });
  it('validates league results, favorite setups and player totals before either restore path writes to storage', async () => {
    const source = new Store();
    source.setItem(LEAGUE_KEY, JSON.stringify({ version: 1, pending: null, history: [] }));
    source.setItem(MATCH_PRESETS_KEY, JSON.stringify({ version: 1, presets: [] }));
    source.setItem(PUZZLE_PROGRESS_KEY, JSON.stringify(['crossfire', 'convoy']));
    expect(recordPlayerResult(source, {}, 4, 'wins', new Set(['infantry']), 123).ok).toBe(true);
    const target = new Store();
    const data = pack([...source.data]);
    expect(previewBackup(target, data).ok).toBe(true);
    const prepared = await previewBackupAsync(target, data);
    if (!prepared?.ok) throw Error('Backup rejected');
    expect(restoreBackup(target, prepared.value).ok).toBe(true);
    expect(target.data).toEqual(source.data);
    for (const key of [LEAGUE_KEY, MATCH_PRESETS_KEY, PLAYER_STATS_KEY, PUZZLE_PROGRESS_KEY]) {
      const corrupt = pack([[key, '{}']]);
      expect(restoreBackup(target, corrupt).ok).toBe(false);
      expect((await previewBackupAsync(target, corrupt))?.ok).toBe(false);
      expect(target.data).toEqual(source.data);
    }
  });
  it('round trips data without touching another app and removes obsolete app entries', () => {
    const source = new Store();
    const initialState = createScenarioInitialState(maps[0]!);
    saveGameToSlot(source, 'one', 'match', {
      mapId: maps[0]!.id,
      difficulty: 'normal',
      initialState,
      gameState: initialState,
      commands: [],
    });
    source.setItem('ministr.sound.settings', '{"muted":true,"volume":0.5}');
    source.setItem('ministr.confirmEndTurnWithUnacted', 'true');
    source.setItem('ministr.turnAssist', 'always/yes');
    source.setItem('ministr.locale', 'ja');
    const backup = exportBackup(source);
    if (!backup.ok) throw Error(backup.error);
    const target = new Store();
    target.setItem('another.app', 'private');
    target.setItem('ministr.save.manual', 'old');
    expect(restoreBackup(target, backup.value).ok).toBe(true);
    expect(target.getItem('another.app')).toBe('private');
    expect(target.getItem('ministr.save.manual')).toBeNull();
    for (const [key, value] of source.data) expect(target.getItem(key)).toBe(value);
  });
  it('rejects invalid entries before writing and still exports corrupt data for recovery', () => {
    const storage = new Store();
    storage.setItem('ministr.save.manual', 'broken');
    const old = new Map(storage.data);
    for (const entries of [
      null,
      [['other', 'x']],
      [['ministr.locale', 'xx']],
      [['ministr.sound.settings', '{"muted":true,"volume":8}']],
      [['ministr.confirmEndTurnWithUnacted', 'x']],
      [['ministr.turnAssist', 'always/maybe']],
      [['ministr.unknown', 'x']],
      [['ministr.save.slots', '[{"id":"missing","name":"x"}]']],
      [['ministr.save.manual', 'broken']],
      [['ministr.scenarios.custom', '{}']],
      [['ministr.campaign.progress', '{}']],
      [
        ['ministr.locale', 'ja'],
        ['ministr.locale', 'en'],
      ],
    ]) {
      expect(restoreBackup(storage, pack(entries)).ok).toBe(false);
      expect(storage.data).toEqual(old);
    }
    expect(restoreBackup(storage, '{').ok).toBe(false);
    expect(exportBackup(storage).ok).toBe(true);
    expect(
      exportBackup({
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      }).ok,
    ).toBe(false);
  });
  it('previews the scope of a backup replacement before restore', () => {
    const storage = new Store();
    storage.setItem('ministr.locale', 'ja');
    storage.setItem('ministr.sound.settings', '{"muted":true,"volume":0.5}');
    const preview = previewBackup(
      storage,
      JSON.stringify({
        schemaVersion: 1,
        createdAt: '2026-10-04T00:00:00.000Z',
        entries: [['ministr.locale', 'en']],
      }),
    );
    expect(preview).toEqual({
      ok: true,
      value: {
        createdAt: '2026-10-04T00:00:00.000Z',
        entryCount: 1,
        saveCount: 0,
        hasScenarios: false,
        hasCampaign: false,
        removedEntryCount: 1,
      },
    });
    expect(previewBackup(storage, pack([['ministr.save.manual', 'broken']]))).toMatchObject({
      ok: false,
      error: expect.stringContaining('ministr.save.manual'),
    });
  });
  it('rolls back when storage fails in the middle of restore', () => {
    const storage = new Store();
    storage.setItem('ministr.locale', 'ja');
    const original = storage.setItem.bind(storage);
    storage.setItem = (key, value) => {
      if (key.endsWith('settings')) throw Error('quota');
      original(key, value);
    };
    expect(
      restoreBackup(
        storage,
        pack([
          ['ministr.locale', 'en'],
          ['ministr.sound.settings', '{"muted":false,"volume":0.5}'],
        ]),
      ).ok,
    ).toBe(false);
    expect([...storage.data]).toEqual([['ministr.locale', 'ja']]);
  });

  it('restores the live scenario catalog after a candidate backup fails validation', () => {
    const live = new Store();
    const liveScenario = {
      ...scenarioDefinitionToData(maps[0]!),
      id: 'live-catalog-scenario',
    };
    live.setItem(
      CUSTOM_SCENARIOS_KEY,
      JSON.stringify({
        schemaVersion: 1,
        scenarios: [liveScenario],
        history: [],
      }),
    );
    expect(loadCustomScenarios(live).ok).toBe(true);
    const target = new Store();
    target.setItem(CUSTOM_SCENARIOS_KEY, '{broken persisted catalog');
    const candidateScenario = {
      ...scenarioDefinitionToData(maps[1]!),
      id: 'candidate-catalog-scenario',
    };
    const restored = restoreBackup(
      target,
      pack([
        [
          CUSTOM_SCENARIOS_KEY,
          JSON.stringify({
            schemaVersion: 1,
            scenarios: [candidateScenario],
            history: [],
          }),
        ],
        ['ministr.save.manual', 'broken'],
      ]),
    );
    expect(restored.ok).toBe(false);
    expect(scenarioById('live-catalog-scenario')?.name).toBe(liveScenario.name);
    expect(scenarioById('candidate-catalog-scenario')).toBeUndefined();
  });

  describe('daily challenge records (#230)', () => {
    const daily = (patch: object = {}) => ({
      date: '2026-02-03',
      generation: 'd1',
      ruleVersion: 10,
      bestTurns: 12,
      bestLosses: 1,
      updatedAt: '2026-02-03T10:00:00.000Z',
      ...patch,
    });
    const text = (records: unknown[]) => JSON.stringify({ schemaVersion: 1, records });

    it('round trips the records and reloads them after a restore', () => {
      const source = new Store();
      expect(saveDailyVictory(source, { ...daily(), ruleVersion: 10 } as never).ok).toBe(true);
      const backup = exportBackup(source);
      if (!backup.ok) throw Error(backup.error);
      const target = new Store();
      target.setItem(DAILY_RECORDS_KEY, text([daily({ date: '2026-01-01' })]));
      const preview = previewBackup(target, backup.value);
      expect(preview).toMatchObject({ ok: true, value: { hasDaily: true } });
      expect(restoreBackup(target, preview.ok ? preview.value : backup.value).ok).toBe(true);
      const reloaded = loadDailyRecords(target);
      expect(reloaded.ok && reloaded.value.records.map((record) => record.date)).toEqual(['2026-02-03']);
    });
    it('rejects invalid or corrupt daily records without touching existing data', () => {
      const storage = new Store();
      storage.setItem(DAILY_RECORDS_KEY, text([daily()]));
      storage.setItem('ministr.locale', 'ja');
      const old = new Map(storage.data);
      for (const raw of [
        '{broken',
        text([daily({ date: '2026-02-30' })]),
        text([daily({ bestTurns: 0 })]),
        text([daily(), daily()]),
        JSON.stringify({ schemaVersion: 2, records: [] }),
      ]) {
        expect(restoreBackup(storage, pack([[DAILY_RECORDS_KEY, raw]])).ok, raw).toBe(false);
        expect(previewBackup(storage, pack([[DAILY_RECORDS_KEY, raw]])).ok, raw).toBe(false);
        expect(storage.data).toEqual(old);
      }
    });
    it('removes the records on restore when the backup does not contain them', () => {
      const storage = new Store();
      storage.setItem(DAILY_RECORDS_KEY, text([daily()]));
      expect(restoreBackup(storage, pack([['ministr.locale', 'en']])).ok).toBe(true);
      expect(storage.getItem(DAILY_RECORDS_KEY)).toBeNull();
    });
  });

  it('round trips independent multi-army music and rejects forged tracks atomically', () => {
    const source = new Store(),
      target = new Store();
    const settings = { ...loadFourArmyMusic(source), armyTracks: true, tracks: { army1: 'march', army2: 'rock-blue', army3: 'mist', army4: 'dawn' } } as const;
    expect(saveFourArmyMusic(source, settings)).toBe(true);
    source.setItem(MUSIC_SETTINGS_KEY, JSON.stringify({ ...defaultMusicSettings, volume: 0.17 }));
    const exported = exportBackup(source);
    if (!exported.ok) throw Error(exported.error);
    expect(restoreBackup(target, exported.value).ok).toBe(true);
    expect(loadFourArmyMusic(target)).toEqual(settings);
    expect(loadMusicSettings(target).volume).toBe(0.17);
    const previous = new Map(target.data);
    const invalid = JSON.stringify({ ...settings, tracks: { ...settings.tracks, army4: 'unrecognized' } });
    expect(restoreBackup(target, pack([[FOUR_ARMY_MUSIC_KEY, invalid]])).ok).toBe(false);
    expect(target.data).toEqual(previous);
  });

  it('knows every persisted key the application source mentions, so a new key cannot be forgotten by backup', () => {
    const files = (directory: string): string[] =>
      readdirSync(directory).flatMap((name) => {
        const path = join(directory, name);
        if (statSync(path).isDirectory()) return files(path);
        return /\.ts$/.test(name) && !/\.(test|fixture|d)\.ts$/.test(name) ? [path] : [];
      });
    const keys = new Set<string>();
    for (const file of files('src')) for (const match of readFileSync(file, 'utf8').matchAll(/'(ministr\.[A-Za-z.]*[A-Za-z])\.?'/g)) keys.add(match[1]!);
    expect([...keys]).toContain(DAILY_RECORDS_KEY);
    const unsupported = [...keys].filter((key) => {
      const result = restoreBackup(new Store(), pack([[key.endsWith('.slot') ? `${key}.probe` : key, 'x']]));
      return !result.ok && result.error.includes('未対応の保存項目');
    });
    expect(unsupported).toEqual([]);
  });
});

it.each([
  { muted: false, volume: 0.5 },
  { muted: true, volume: 0.4, fieldTrack: 'dawn', blueFieldTrack: 'drive', armyTracks: true },
  { ...defaultMusicSettings, arrangement: 'arrange1' },
  { ...defaultMusicSettings, arrangement: 'marching' },
  { ...defaultMusicSettings, arrangement: 'orchestra', volume: 0.23, fieldTrack: 'mist' },
  { ...defaultMusicSettings, arrangement: 'rock', fieldTrack: 'rock-red', blueFieldTrack: 'mist', armyTracks: false },
])('restores legacy/current BGM settings atomically: %j', (settings) => {
  const source = new Store();
  source.setItem(MUSIC_SETTINGS_KEY, JSON.stringify(settings));
  const exported = exportBackup(source);
  if (!exported.ok) throw Error(exported.error);
  const target = new Store();
  const preview = previewBackup(target, exported.value);
  if (!preview.ok) throw Error(preview.error);
  expect(restoreBackup(target, preview.value).ok).toBe(true);
  const expected = 'arrangement' in settings && settings.arrangement === 'orchestra' ? { ...settings, arrangement: 'marching' } : settings;
  expect(loadMusicSettings(target)).toEqual({ ...defaultMusicSettings, ...expected });
});
it.each([
  '{',
  '[]',
  'null',
  JSON.stringify({ muted: false, volume: 1.1 }),
  JSON.stringify({ muted: false, volume: -1 }),
  JSON.stringify({ muted: 'false', volume: 0.5 }),
  JSON.stringify({ ...defaultMusicSettings, arrangement: 'unknown' }),
  JSON.stringify({ ...defaultMusicSettings, arrangement: null }),
  JSON.stringify({ ...defaultMusicSettings, fieldTrack: 'unknown' }),
  JSON.stringify({ ...defaultMusicSettings, blueFieldTrack: null }),
  JSON.stringify({ ...defaultMusicSettings, armyTracks: 1 }),
  JSON.stringify({ ...defaultMusicSettings, extra: 'a'.repeat(1001) }),
])('rejects invalid BGM before any writes: %s', (raw) => {
  const target = new Store();
  target.setItem('ministr.locale', 'ja');
  target.setItem(MUSIC_SETTINGS_KEY, JSON.stringify(defaultMusicSettings));
  const before = new Map(target.data);
  const backup = pack([
    ['ministr.locale', 'en'],
    [MUSIC_SETTINGS_KEY, raw],
  ]);
  expect(previewBackup(target, backup).ok).toBe(false);
  expect(restoreBackup(target, backup).ok).toBe(false);
  expect(target.data).toEqual(before);
});

it('restores relay backups above the old entry limit without relaxing other record bounds', async () => {
  const storage = new Store();
  const raw = relaySave(createRelay('b862427e-92cb-4ee7-891d-2e57bd800c2e', 4, true, 'army1', 'wide', 0, 'extended')!).padEnd(1_000_001);
  const preview = await previewBackupAsync(storage, pack([[relayKey, raw]]));
  if (!preview?.ok) throw Error('long relay');
  expect(restoreBackup(storage, preview.value).ok).toBe(true);
  expect(storage.getItem(relayKey)).toBe(raw);
  expect(previewBackup(storage, pack([[relayKey, raw.padEnd(relayBytes + 1)]])).ok).toBe(false);
  expect(previewBackup(storage, pack([[ASYNC_KEY, serializeAsyncMatch(valueOf(createAsyncMatch('b862427e-92cb-4ee7-891d-2e57bd800c2e', 'red'))).padEnd(1_000_001)]])).ok).toBe(
    false,
  );
});

it('cancels long relay preview and rejects a duplicate ID across exchange formats', async () => {
  const store = new Store();
  const id = 'b862427e-92cb-4ee7-891d-2e57bd800c2e';
  const match = createRelay(id, 4, false, 'army1', 'frontier', 0, 'unlimited')!;
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < 4; i++) match.packet.commands.push({ actor: (['army1', 'army2', 'army3', 'army4'] as const)[(round + i) % 4]!, type: 'endTurn' });
  }
  const raw = relaySave(match);
  const single = pack([[relayKey, raw]]);
  expect((await previewBackupAsync(store, single))?.ok).toBe(true);
  let reads = 0;
  expect(await previewBackupAsync(store, single, () => ++reads < 3)).toBeUndefined();
  const duplicate = pack([
    [relayKey, raw],
    [ASYNC_KEY, serializeAsyncMatch(valueOf(createAsyncMatch(id, 'red')))],
  ]);
  expect((await previewBackupAsync(store, duplicate))?.ok).toBe(false);
  expect(previewBackup(store, duplicate).ok).toBe(false);
  expect(store.getItem(relayKey)).toBeNull();
});
