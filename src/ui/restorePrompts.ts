import { MAX_BACKUP_BYTES } from '../game/backupExport';
import type { BackupPreview } from '../game/backupValidation';
import { previewSaveRecovery, restoreRecoveredSaves } from '../game/saveRecovery';
import type { StorageLike } from '../game/session';
import { featureLoadError, getLocale, translateGameText, translateText } from './locale';

/** Recovery only adds valid ordinary saves. A full restore can replace every slot. */
function recoverMatches(storage: StorageLike, text: string, current: () => boolean, notify: (message: string) => void) {
  const preview = previewSaveRecovery(text);
  if (!preview.ok) {
    notify(getLocale() === 'en' ? preview.error : '救出できる対局がありません。元のファイルを保持してください。');
    return;
  }
  const prompt =
    getLocale() === 'en'
      ? `Add ${preview.value.recovered} valid matches as new slots? ${preview.value.rejected} damaged matches skipped. Existing data will be retained.`
      : `正常な対局${preview.value.recovered}件を新しいスロットへ追加しますか？破損した対局${preview.value.rejected}件は除外します。既存データは保持します。`;
  if (!window.confirm(prompt) || !current()) return;
  const restored = restoreRecoveredSaves(storage, preview.value, () => `recovered-${crypto.randomUUID().slice(0, 20)}`);
  notify(
    restored.ok
      ? getLocale() === 'en'
        ? 'Recovered matches added. Original data retained.'
        : '対局を救出しました。元のデータは保持しています。'
      : getLocale() === 'en'
        ? restored.error
        : '救出できませんでした。スロットの空き容量と保存領域を確認してください。',
  );
}

function confirmRestore(preview: BackupPreview): boolean {
  if (
    preview.replacesAsync &&
    !window.confirm(
      getLocale() === 'en'
        ? 'This will replace or remove your asynchronous match, including unsent orders. Older backups cannot detect turns sent later. Continue?'
        : '非同期対戦の専用枠と未送信の命令が上書きまたは削除されます。古いバックアップではその後に送った手番を検出できません。続けますか？',
    )
  )
    return false;
  const details =
    `${preview.entryCount}件の項目、${preview.saveCount}件のセーブ` +
    `${preview.hasScenarios ? '、カスタムシナリオあり' : ''}${preview.hasCampaign ? '、キャンペーン記録あり' : ''}${preview.hasDaily ? '、日替わりチャレンジ記録あり（旧版では復元できません）' : ''}` +
    `。復元により現在のアプリ項目${preview.removedEntryCount}件が削除されます。内容を完全検証してから書き込みます。`;
  return window.confirm(translateText(`バックアップ内容を確認してください。\n\n${translateGameText(details)}\n\n現在のデータを先にバックアップしてください。復元しますか？`));
}

/** Only a complete backup restore requires the caller to reload the active settings and catalogs. */
export async function restoreFile(storage: StorageLike, file: File, recoverOnly: boolean, current: () => boolean, notify: (message: string) => void) {
  if (file.size > MAX_BACKUP_BYTES) {
    notify(translateText('バックアップが大きすぎます。'));
    return;
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    if (current())
      notify(
        recoverOnly
          ? getLocale() === 'en'
            ? 'Could not read recovery file.'
            : '救出ファイルを読み込めませんでした。'
          : translateText('バックアップファイルを読み込めませんでした。'),
      );
    return;
  }
  if (!current()) return;
  if (recoverOnly) {
    recoverMatches(storage, text, current, notify);
    return;
  }
  notify(getLocale() === 'en' ? 'Verifying backup history…' : 'バックアップの履歴を検証しています…');
  const backup = await import('../game/backupValidation').catch(() => undefined);
  if (!current()) return;
  if (!backup) {
    notify(featureLoadError());
    return;
  }
  const preview = await backup.previewBackupAsync(storage, text, current);
  if (!preview || !current()) return;
  if (!preview.ok) {
    notify(preview.error);
    return;
  }
  if (!confirmRestore(preview.value)) {
    notify(getLocale() === 'en' ? 'Restore cancelled.' : '復元を取り消しました。');
    return;
  }
  if (current()) return backup.restorePreparedBackup(storage, preview.value);
}
