import { afterEach, expect, it, vi } from 'vitest';
import { MAX_BACKUP_BYTES } from '../game/backupExport';
import { ASYNC_KEY } from '../game/asyncTurns';
import { createScenarioInitialState, maps } from '../game/maps';
import { saveGame } from '../game/session';
import { restoreFile } from './restorePrompts';
import { createBrowserStorage } from './storage';

const file = (text: string) => Object.assign(new File([], 'backup.json'), { text: async () => text });
const backup = JSON.stringify({ schemaVersion: 1, entries: [['ministr.locale', 'ja']] });
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it('checks length before reading and ignores a file that became stale', async () => {
  const storage = createBrowserStorage(() => localStorage);
  const notify = vi.fn();
  const read = vi.fn(async () => backup);
  await restoreFile(storage, Object.defineProperty(Object.assign(file(backup), { text: read }), 'size', { value: MAX_BACKUP_BYTES + 1 }), false, () => true, notify);
  expect(read).not.toHaveBeenCalled();
  expect(notify).toHaveBeenCalledOnce();
  await restoreFile(storage, file(backup), false, () => false, notify);
  expect(notify).toHaveBeenCalledOnce();
  expect(storage.length).toBe(0);
});

it('requires both confirmations to delete an existing async slot and checks the current screen after confirmation', async () => {
  const storage = createBrowserStorage(() => localStorage);
  storage.setItem(ASYNC_KEY, 'damaged');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  const restore = (current = () => true) => restoreFile(storage, file(backup), false, current, vi.fn());
  expect(await restore()).toBeUndefined();
  expect(confirm).toHaveBeenCalledOnce();
  expect(storage.getItem(ASYNC_KEY)).toBe('damaged');
  expect(await restore(() => confirm.mock.calls.length < 3)).toBeUndefined();
  expect(storage.getItem(ASYNC_KEY)).toBe('damaged');
  expect((await restore())?.ok).toBe(true);
  expect(confirm).toHaveBeenCalledTimes(5);
  expect(storage.getItem(ASYNC_KEY)).toBeNull();
  expect(storage.getItem('ministr.locale')).toBe('ja');
});

it('recovers a normal save into a new slot without replacing the async match', async () => {
  const storage = createBrowserStorage(() => localStorage);
  storage.setItem(ASYNC_KEY, 'keep');
  const map = maps[0]!;
  const state = createScenarioInitialState(map);
  expect(saveGame(storage, 'source', { mapId: map.id, difficulty: 'normal', initialState: state, gameState: state, commands: [] }).ok).toBe(true);
  const notify = vi.fn();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  await restoreFile(storage, file('{}'), true, () => true, notify);
  expect(confirm).not.toHaveBeenCalled();
  await restoreFile(storage, file(storage.getItem('source')!), true, () => true, notify);
  expect(confirm).toHaveBeenCalledOnce();
  expect(notify).toHaveBeenCalledTimes(2);
  expect(storage.getItem(ASYNC_KEY)).toBe('keep');
  expect(Object.keys(localStorage).some((key) => key.startsWith('ministr.save.slot.recovered-'))).toBe(true);
});

it('rejects a full backup without any exchange slots in selective restore', async () => {
  const storage = createBrowserStorage(() => localStorage);
  storage.setItem(ASYNC_KEY, 'retain');
  const notify = vi.fn();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  await restoreFile(storage, file(backup), false, () => true, notify, true);
  expect(confirm).not.toHaveBeenCalled();
  expect(storage.getItem(ASYNC_KEY)).toBe('retain');
  expect(storage.getItem('ministr.locale')).toBeNull();
});
