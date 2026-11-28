import { previewBackupSync, restorePreparedBackup, type BackupPreview } from './backupValidation';
import { parseFourArmySpectatorSave } from './fourArmySpectatorSave';
import type { StorageLike } from './session';
import type { GameResult } from './types';

export { exportBackup, MAX_BACKUP_BYTES } from './backupExport';
export { previewBackupAsync, type BackupPreview } from './backupValidation';

export function previewBackup(storage: StorageLike, text: string): GameResult<BackupPreview> {
  return previewBackupSync(storage, text, parseFourArmySpectatorSave);
}

export function restoreBackup(storage: StorageLike, source: string | BackupPreview): GameResult<void> {
  const prepared = typeof source === 'string' ? previewBackup(storage, source) : { ok: true as const, value: source };
  return prepared.ok ? restorePreparedBackup(storage, prepared.value) : prepared;
}
