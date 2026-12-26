import { MATCH_PRESETS_KEY, MAX_MATCH_PRESETS, matchPresetId, parseMatchPresets, type MatchPreset } from '../game/matchPresets';
import { scenarioById } from '../game/maps';
import type { StorageLike } from '../game/session';
import { getLocale } from './locale';
import { multiplayerName } from './matchVariants';
import { scenarioDisplayName } from './scenarioText';

interface PresetStore {
  storage: StorageLike;
  writable(): boolean;
  persistent(): boolean;
  conflicted(): boolean;
}
const text = (ja: string, en: string) => (getLocale() === 'en' ? en : ja);
const busy = () => text('別のタブで保存中です。再読み込みしてください。', 'Another tab is saving. Reload this tab.');
const unreadable = () => text('お気に入りを読み込めません。', 'Could not read favorites.');
const failed = () => text('保存できませんでした。設定と空き容量を確認してください。', 'Could not save. Check the setup and available storage.');
const read = (storage: StorageLike) => {
  const raw = storage.getItem(MATCH_PRESETS_KEY);
  return raw === null ? { ok: true as const, value: [] as MatchPreset[] } : parseMatchPresets(raw);
};

function write(store: PresetStore, presets: MatchPreset[]): string | undefined {
  if (!store.writable() || store.conflicted()) return busy();
  if (!presets.length) store.storage.removeItem(MATCH_PRESETS_KEY);
  else {
    const raw = JSON.stringify({ version: 1, presets });
    if (!parseMatchPresets(raw).ok) return failed();
    store.storage.setItem(MATCH_PRESETS_KEY, raw);
  }
}
function describe(p: MatchPreset): string {
  const format = p.format === 'classic' ? text('通常2軍', 'Classic') : text('複数軍・' + p.count + '軍', 'Multiplayer · ' + p.count + ' armies');
  const name = p.format === 'classic' ? scenarioDisplayName(scenarioById(p.map)!) : multiplayerName(p.map);
  const mode =
    p.mode === 'spectate' || p.mode === 'spectator'
      ? text('観戦', 'Watch')
      : p.mode === 'hotseat'
        ? text('対人', 'Hotseat')
        : p.mode === 'custom'
          ? text('自由設定', 'Custom')
          : p.format === 'classic'
            ? text(p.human === 'red' ? '赤軍' : '青軍', p.human === 'red' ? 'Red' : 'Blue')
            : text('第' + p.human.slice(-1) + '軍', 'Army ' + p.human.slice(-1));
  return [name, format, mode].join(' · ');
}

export function saveMatchPreset(store: PresetStore, preset: MatchPreset): string {
  try {
    if (!store.writable() || store.conflicted()) return busy();
    const result = read(store.storage);
    if (!result.ok) return unreadable();
    const rows = result.value.filter((row) => matchPresetId(row) !== matchPresetId(preset));
    if (rows.length === MAX_MATCH_PRESETS)
      return text('お気に入りは12件までです。タイトルから不要な設定を削除してください。', 'Limit of 12 favorites reached. Remove one from the title screen.');
    if (
      rows.length !== result.value.length &&
      !window.confirm(describe(preset) + '\n' + text('この戦域・形式の開始設定を上書きしますか？', 'Replace the saved setup for this battlefield and format?'))
    )
      return '';
    return (
      write(store, [preset, ...rows]) ??
      (store.persistent()
        ? text('お気に入りに保存しました。タイトルから開けます。', 'Saved. Open Favorites on the title screen.')
        : text('このタブだけに保存しました。', 'Saved for this tab only.'))
    );
  } catch {
    return failed();
  }
}

// Draw only when opened. Keep the title's default quick start path independent
// of the storage validator and multiplayer modules.
export function showMatchPresets(host: HTMLElement, store: PresetStore, open: (preset: MatchPreset) => void): void {
  host.replaceChildren();
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  host.append(message);
  function action(label: string, run: () => void) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'save-action';
    button.textContent = label;
    button.onclick = run;
    return button;
  }
  function remove(item?: MatchPreset) {
    if (
      !window.confirm(
        item
          ? describe(item) + '\n' + text('お気に入りから削除しますか？', 'Remove from favorites?')
          : text('読み込めないお気に入りをすべて削除しますか？', 'Clear all unreadable favorites?'),
      )
    )
      return;
    try {
      const latest = read(store.storage);
      if (latest.ok !== !!item) {
        message.textContent = unreadable();
        return;
      }
      const error = write(store, latest.ok && item ? latest.value.filter((v) => matchPresetId(v) !== matchPresetId(item)) : []);
      if (error) {
        message.textContent = error;
        return;
      }
      showMatchPresets(host, store, open);
      host.parentElement?.querySelector('summary')?.focus();
    } catch {
      message.textContent = failed();
    }
  }
  try {
    const result = read(store.storage);
    if (!result.ok) {
      message.textContent = unreadable();
      host.append(action(text('お気に入りをリセット', 'Reset favorites'), () => remove()));
      return;
    }
    message.textContent = result.value.length
      ? text('戦域を選び、開始設定を確認できます。', 'Choose a battlefield to review its setup.')
      : text('戦域の開始画面で「お気に入りに保存」を選んでください。', 'Select “Save to favorites” on the briefing screen.');
    for (const item of result.value) {
      const row = document.createElement('div');
      row.className = 'match-preset-row';
      const label = describe(item);
      const del = action(text('削除', 'Remove'), () => remove(item));
      del.setAttribute('aria-label', del.textContent + ' ' + label);
      row.append(
        action(label, () => open(item)),
        del,
      );
      host.append(row);
    }
  } catch {
    message.textContent = unreadable();
  }
}
