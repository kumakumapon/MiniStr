import type { StorageLike } from './session';
import type { GameResult } from './types';

export const MAX_BACKUP_BYTES = 40_000_000;

export function appEntries(storage: StorageLike): Map<string, string> {
  if (storage.length === undefined || !storage.key) throw Error('Storage enumeration unavailable');
  const result = new Map<string, string>();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith('ministr.')) {
      const value = storage.getItem(key);
      if (value !== null) result.set(key, value);
    }
  }
  return result;
}

/** Preserve raw corrupt entries too, so recovery never destroys the evidence. */
export function exportBackup(storage: StorageLike): GameResult<string> {
  try {
    const text = JSON.stringify({
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      entries: [...appEntries(storage)],
    });
    return new TextEncoder().encode(text).byteLength <= MAX_BACKUP_BYTES ? { ok: true, value: text } : { ok: false, error: 'バックアップ容量が上限を超えています。' };
  } catch {
    return { ok: false, error: 'バックアップを読み出せませんでした。' };
  }
}
