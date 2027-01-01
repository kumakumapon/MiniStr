import { privateSlot, openPrivateSlot, matchesReceipt, restoreReceipt } from '../game/turnReceipts';
import { parseBoundedJson } from '../game/jsonBoundary';
import { showInbox, showReceipt, trackTurn, turnLabel } from './turnReceipts';
import { invitation, importSetup } from './invitation';
import { turnFileInput, copyTurn, slotBackup } from './turnFileInput';
import {
  ASYNC_KEY,
  ASYNC_KEYS,
  type AsyncKey,
  asyncSlotLabel,
  ASYNC_MAX_BYTES,
  ASYNC_REVISION,
  senderFor,
  createAsyncMatch,
  exportTurn,
  parseAsyncMatch,
  phase,
  receiveTurn,
  serializeAsyncMatch,
  type AsyncMatch,
} from '../game/asyncTurns';
import { asyncMaps } from '../game/asyncMap';
import { scenarioDisplayBriefing, scenarioDisplayName } from './scenarioText';
import type { PlayerId } from '../game/types';
import { AsyncRequestGate } from './asyncRequest';
import { downloadJson } from './download';
import { escapeHtml } from './escapeHtml';
import type { createBrowserStorage } from './storage';
import './asyncLobby.css';

interface LobbyOptions {
  storage: ReturnType<typeof createBrowserStorage>;
  writable: () => boolean;
  start: (match: AsyncMatch, key: AsyncKey) => void;
  back: () => void;
  en: boolean;
}

// Remember only the in-tab selection so returning from the board reopens its exact slot.
const selection = new WeakMap<LobbyOptions['storage'], AsyncKey>();

/** Never apply a received position until the player accepts and the write succeeds. */
export function openAsyncLobby({ storage, writable, start, back, en }: LobbyOptions) {
  if (document.getElementById('async-lobby')) return;
  const t = (ja: string, english: string) => (en ? english : ja);
  const army = (side: PlayerId) => (side === 'red' ? t('赤軍', 'Red') : t('青軍', 'Blue'));
  const name = (mapId: string) => scenarioDisplayName(asyncMaps.find((map) => map.id === mapId)!);
  const gate = new AsyncRequestGate();
  const deleted = new Map<string, string>();
  let key = selection.get(storage) ?? ASYNC_KEY;
  let saved = storage.getItem(key);
  let parsed = saved === null ? undefined : parseAsyncMatch(saved);
  let match = parsed?.ok ? parsed.value : undefined;
  const dialog = document.createElement('dialog');
  dialog.id = 'async-lobby';
  dialog.setAttribute('aria-labelledby', 'async-heading');
  dialog.innerHTML = `<header><h2 id="async-heading">${t('非同期対戦', 'Asynchronous match')}</h2>
    <button id="async-close" autofocus>${t('閉じる', 'Close')}</button></header>
    <div class="async-body">
    <details id="async-inbox"></details>
    <button id="async-multi">${t('3・4軍の手番交換', '3–4 army exchange')}</button>
    <label for="async-slot">${t('非同期対戦の保存枠', 'Asynchronous match slot')}</label>
    <select id="async-slot"></select>
    <p>${t('通常2軍・赤先手・固定配置・補給有限', 'Two armies · Red first · Fixed deployment · Finite supplies')}</p>
    <div id="async-panel"></div></div><div id="async-status" role="status"></div>`;
  const get = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#async-' + id)!;
  const panel = get('panel');
  const status = get('status');
  const slots = get<HTMLSelectElement>('slot');
  function slotName(slot: AsyncKey) {
    return t('保存枠', 'Slot') + ' ' + (ASYNC_KEYS.indexOf(slot) + 1);
  }
  function describe(slot: AsyncKey) {
    const raw = storage.getItem(slot);
    const label = slotName(slot);
    if (raw === null) return label + t(' · 空き', ' · Empty');
    const info = asyncSlotLabel(raw);
    if (!info) return label + t(' · 要確認', ' · Check file');
    return [
      label,
      name(info.mapId),
      army(info.side),
      info.matchId.slice(0, 8),
      t('完了手番 ', 'Turns ') + info.turns + turnLabel(storage, slot, info.matchId, en),
      ...(info.draft ? [t('下書き ', 'Draft ') + info.draft] : []),
    ].join(' · ');
  }
  function selectSlot(slot: AsyncKey) {
    key = slot;
    selection.set(storage, slot);
    saved = storage.getItem(slot);
    parsed = saved === null ? undefined : parseAsyncMatch(saved);
    match = parsed?.ok ? parsed.value : undefined;
    show();
    dialog.querySelector('.async-body')!.scrollTop = 0;
  }
  slots.onchange = () => {
    const slot = ASYNC_KEYS[slots.selectedIndex];
    if (slot && key !== slot) selectSlot(slot);
  };
  function removeSlot(event: MouseEvent) {
    if (event.currentTarget !== get('delete') || saved === null || !available()) return;
    const label = describe(key);
    const prompt = t(label + ' を削除しますか？ この対局の手番を再出力できなくなります。', 'Delete ' + label + '? You will lose this match and cannot re-export its turn.');
    if (!window.confirm(prompt) || !available()) return;
    try {
      const backup = match ? privateSlot(storage, key, match.matchId, saved, match.turns.length, senderFor(match.turns.length + 1), match.side) : undefined;
      storage.removeItem(key);
      if (backup) deleted.set(key, backup);
      else deleted.delete(key);
      trackTurn(storage, key);
    } catch {
      fail(storage.conflicted ? 'conflict' : 'save');
      return;
    }
    selectSlot(key);
  }
  function notice(text = '', error = '') {
    status.textContent = text;
    status.dataset.error = error;
  }
  function fail(code: string) {
    const next = (match?.turns.length ?? 0) + 1;
    const { schemaVersion, mapRevision, ruleVersion } = ASYNC_REVISION;
    const field = match ? name(match.mapId) : t('対応戦域', 'a supported map');
    const errors: Record<string, string> = {
      id: t('相手から届いた対局IDを確認してください。', 'Check the match ID from your opponent.'),
      version: t(
        `形式${schemaVersion}・${field} 第${mapRevision}版・ルール${ruleVersion}のファイルが必要です。`,
        `Requires format ${schemaVersion}, ${field} revision ${mapRevision}, rules ${ruleVersion}.`,
      ),
      'wrong-map': t('対局の戦域が一致しません。担当と保存枠を確認してください。', 'The battlefield does not match. Check your army and slot.'),
      'wrong-match': t('対局IDが一致しません。', 'The match ID does not match.'),
      sender: t('相手の軍が確定したファイルを選んでください。', 'Choose a turn from your opponent.'),
      duplicate: t('この手番は受取済みです。', 'Turn already received.'),
      fork: t('確定済みの履歴と分岐しています。相手と記録を確認してください。', 'The history has diverged. Compare records with your opponent.'),
      sequence: t(`第${next}手番のファイルが必要です。`, `Choose the file for turn ${next}.`),
      phase: t('現在は受け取れません。', 'Cannot receive a turn now.'),
      illegal: t('実行できない命令が含まれています。', 'The file contains an illegal order.'),
      boundary: t('手番の区切りが正しくありません。', 'Invalid turn boundary.'),
      limit: t('ファイル容量または命令数の上限を超えています。', 'The file or order count exceeds the limit.'),
      save: t('保存できませんでした。以前の記録を維持しています。空き容量を確認してください。', 'Could not save. The previous record is unchanged. Check available space.'),
      conflict: t('保存内容が変わりました。この画面を閉じて再読み込みしてください。', 'Saved data changed. Close this dialog and reload.'),
      unavailable: t('このタブでは保存できません。ブラウザーの保存設定と他のタブを確認してください。', 'Cannot save in this tab. Check browser storage and other tabs.'),
    };
    notice(errors[code] ?? t('データを検証できませんでした。ファイルを確認してください。', 'Validation failed. Check the selected file.'), code);
  }
  function available() {
    if (!dialog.open) return false;
    if (storage.checkForChanges() || storage.getItem(key) !== saved) fail('conflict');
    else if (!storage.persistent || !writable()) fail('unavailable');
    else return true;
    return false;
  }
  function commit(next: AsyncMatch) {
    if (!available()) return false;
    try {
      const raw = serializeAsyncMatch(next);
      storage.setItem(key, raw);
      deleted.delete(key);
      saved = raw;
      match = next;
      return true;
    } catch {
      fail(storage.conflicted ? 'conflict' : 'save');
      return false;
    }
  }

  function setup() {
    gate.invalidate();
    notice();
    panel.innerHTML = `<p>${t('2人で同じ戦域を選び、手番ごとにJSONファイルを渡し合います。', 'Choose the same battlefield on both devices and exchange a JSON file after each turn.')}</p>
      <label for="async-map">${t('戦域', 'Battlefield')}</label>
      <select id="async-map"></select><p id="async-brief"></p>
      <label class="async-safety"><input type="checkbox" id="async-consent">
        ${t('信頼できる相手と遊びます。画面では自軍の視界に限りますが、ファイルから両軍の配置・資金・命令を復元できます。送信者の本人確認や新しい手番の合法な差し替えの検出はできません。', 'I trust my opponent. The screen shows only my view, but the file reveals both armies, funds and orders. The game cannot verify who sent it or detect a new turn replaced with different legal orders.')}</label>
      <div class="async-setup">
        <section><h3>${t('赤軍で始める', 'Play as Red')}</h3>
          <p>${t('対局IDを発行し、相手に伝えます。', 'Create a match ID to send to your opponent.')}</p>
          <button id="async-create" class="async-primary" disabled>${t('新規作成', 'Create match')}</button></section>
        <section><label for="async-join-id">${t('相手から届いた対局ID', 'Match ID from Red')}</label>
          <input id="async-join-id" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="64" placeholder="xxxxxxxx-xxxx-4xxx-…">
          <button id="async-join" disabled>${t('青軍で参加', 'Join as Blue')}</button></section>
      </div>
      ${saved !== null ? `<button id="async-return">${t('元の対局に戻る', 'Back to current match')}</button>` : ''}`;
    const mapChoice = get<HTMLSelectElement>('map');
    const consent = get<HTMLInputElement>('consent');
    const create = get<HTMLButtonElement>('create');
    const join = get<HTMLButtonElement>('join');
    consent.onchange = () => {
      create.disabled = join.disabled = !consent.checked || !available();
    };
    for (const map of asyncMaps) mapChoice.add(new Option(`${name(map.id)} · ${map.board.width} × ${map.board.height}`, map.id));
    const updateMap = () => {
      const map = asyncMaps[mapChoice.selectedIndex];
      get('brief').textContent = map ? scenarioDisplayBriefing(map) : '';
      consent.checked = false;
      create.disabled = join.disabled = true;
    };
    mapChoice.onchange = updateMap;
    updateMap();
    importSetup(panel, en, (items) => {
      const [count, id, map, side] = items;
      if (items.length !== 4 || count !== 2 || side !== 'red' || !asyncMaps.some((m) => m.id === map)) return false;
      mapChoice.value = String(map);
      updateMap();
      get<HTMLInputElement>('join-id').value = String(id);
      return true;
    });
    function begin(side: PlayerId) {
      if (!mapChoice.isConnected || !consent.checked || !available()) return;
      const id = side === 'red' ? globalThis.crypto?.randomUUID?.() : get<HTMLInputElement>('join-id').value.trim();
      if (!id) return fail(side === 'red' ? 'unavailable' : 'id');
      const existing = ASYNC_KEYS.find((slot) => asyncSlotLabel(storage.getItem(slot))?.matchId === id);
      if (existing) {
        const label = slotName(existing);
        return notice(t(`この対局IDは${label}で使用中です。`, `This match ID is in use in ${label}.`), 'duplicate');
      }
      const result = createAsyncMatch(id, side, mapChoice.value);
      if (!result.ok) return fail(result.error);
      if (
        saved !== null &&
        !window.confirm(
          t(
            describe(key) + ' を上書きします。以前の手番は再出力できなくなります。続けますか？',
            'Replace ' + describe(key) + '? You will lose the previous match and cannot re-export its turn.',
          ),
        )
      )
        return;
      if (commit(result.value)) {
        trackTurn(storage, key);
        show();
      }
    }
    if (saved === null)
      slotBackup(panel, t, {
        deleted: deleted.get(key),
        max: ASYNC_MAX_BYTES + 4096,
        restore: (text) => {
          if (saved !== null || !available()) return;
          const backup = openPrivateSlot(text, ASYNC_MAX_BYTES);
          if (!backup) return fail('invalid');
          const result = parseAsyncMatch(backup.record);
          if (!result.ok) return fail(result.error);
          const m = result.value;
          if (!matchesReceipt(backup.row, key, m.matchId, m.turns.length, senderFor(m.turns.length + 1), m.side)) return fail('invalid');
          if (ASYNC_KEYS.some((k) => asyncSlotLabel(storage.getItem(k))?.matchId === m.matchId))
            return notice(t('同じ対局IDが別の保存枠にあります。', 'This match ID is in another slot.'), 'duplicate');
          if (
            !window.confirm(
              slotName(key) +
                t('（空き）に復元しますか？', ' (empty) · Restore this private record?') +
                ' ' +
                name(m.mapId) +
                ' · ' +
                army(m.side) +
                ' · ' +
                m.matchId +
                t(' · 確定手番 ', ' · Turns ') +
                m.turns.length +
                t(' · 下書き ', ' · Draft ') +
                m.draft.length +
                (backup.row ? t(' · 受領記録あり', ' · With receipt') : ''),
            )
          )
            return;
          if (commit(m)) {
            const ok = restoreReceipt(storage, key, backup.row);
            show();
            if (!ok) notice(t('受領記録の保存に失敗しました。', 'Receipt storage failed.'));
          }
        },
        invalid: () => fail('invalid'),
      });
    create.onclick = () => begin('red');
    join.onclick = () => begin('blue');
    if (saved !== null) get('return').onclick = show;
    available();
  }

  function resume(current: AsyncMatch) {
    if (current !== match || phase(current) !== 'play' || !available()) return;
    dialog.close();
    cleanup();
    start(current, key);
  }

  function bindReceive(current: AsyncMatch) {
    const file = get<HTMLInputElement>('file');
    const preview = get('preview');
    const cancel = get('cancel');
    function reset() {
      gate.invalidate();
      preview.replaceChildren();
      cancel.hidden = true;
      notice();
    }
    cancel.onclick = () => {
      reset();
      file.focus();
    };
    turnFileInput(file, t, async (selected) => {
      reset();
      file.value = '';
      if (!selected || !available()) return;
      if (selected.size > ASYNC_MAX_BYTES) return fail('limit');
      const request = gate.begin();
      const active = () => gate.isCurrent(request) && current === match && dialog.open && file.isConnected && available();
      cancel.hidden = false;
      notice(t('手番を検証中…', 'Checking turn…'));
      let text: string;
      try {
        text = await selected.text();
      } catch {
        if (active()) {
          reset();
          fail('invalid');
        }
        return;
      }
      if (!active()) return;
      const result = receiveTurn(current, text);
      if (!result.ok) {
        reset();
        return fail(result.error);
      }
      const sequence = result.value.turns.length;
      const sender = army(senderFor(sequence));
      const warning = result.droppedPlans
        ? t(
            '保存容量の上限に達します。受け取ると、この対局の自軍の作戦メモが消えます。',
            'This slot is at its limit. Accepting will erase your private annotations for this match.',
          )
        : '';
      notice(warning);
      preview.innerHTML = `<section><h3>${t('受け取り内容', 'Incoming turn')}</h3>
        <p>${escapeHtml(name(current.mapId))} · ${sender} · ${t(`第${sequence}手番`, `Turn ${sequence}`)}</p>
        <p>${t('対局ID', 'Match ID')} <code>${escapeHtml(current.matchId)}</code></p>
        <button id="async-accept" class="async-primary">${t('受け取る', 'Accept turn')}</button></section>`;
      get('accept').onclick = () => {
        if (!active() || (warning && !window.confirm(warning)) || !commit(result.value)) return;
        const recorded = trackTurn(storage, key, phase(result.value) === 'play' ? { id: current.matchId, to: result.value.side, seq: sequence, status: 'received' } : undefined);
        if (!recorded) {
          show();
          notice(t('手番は保存済み。受領記録の保存に失敗しました。', 'Turn saved. Receipt storage failed.'));
          return;
        }
        if (phase(result.value) === 'play') resume(result.value);
        else show();
      };
      cancel.focus();
    });
  }

  function updateInbox() {
    const inbox = get<HTMLDetailsElement>('inbox');
    showInbox(
      inbox,
      storage,
      en,
      (slot, id) => {
        const index = ASYNC_KEYS.findIndex((k) => k === slot);
        const raw = storage.getItem(slot);
        if (!raw) return;
        if (index >= 0) {
          const info = asyncSlotLabel(raw);
          if (info?.matchId === id) return t('2軍 枠', '2 armies · Slot ') + (index + 1) + ' · ' + name(info.mapId);
          return;
        }
        const parsed = parseBoundedJson(raw, 2_000_000);
        const packet = parsed.ok ? (parsed.value as { packet?: { id?: unknown; count?: unknown; format?: unknown } } | null)?.packet : undefined;
        if (packet?.id !== id || packet.format !== 'ministr-relay-1' || (packet.count !== 3 && packet.count !== 4)) return;
        return packet.count + t('軍 枠', ' armies · Slot ') + (slot.endsWith('v1') ? '1' : slot.slice(-1));
      },
      (slot) => {
        if (!available()) return;
        const classic = ASYNC_KEYS.find((k) => k === slot);
        if (classic) {
          inbox.open = false;
          selectSlot(classic);
          get('slot').focus();
        } else void multi(slot);
      },
    );
  }
  function show() {
    updateInbox();
    gate.invalidate();
    notice();
    slots.replaceChildren(...ASYNC_KEYS.map((slot) => new Option(describe(slot), slot, false, key === slot)));
    slots.value = key;
    const current = match;
    const actions = `<div class="async-manage"><button id="async-new">${t('別の対局を始める', 'Start another match')}</button>
      <button id="async-delete">${t('この枠を削除', 'Delete this slot')}</button></div>`;
    if (!current) {
      if (saved === null) return setup();
      panel.innerHTML = `<p>${t('専用枠を読み込めません。元データを保存し、対局前のバックアップがあれば「記録・その他」から復元してください。', 'The slot cannot be opened. Save the original data, then restore a backup from Records if available.')}</p>
        <button id="async-raw">${t('元データを保存', 'Save original data')}</button>
        ${actions}`;
      if (parsed && !parsed.ok) fail(parsed.error);
      get('raw').onclick = () => downloadJson('ministr-async-raw.json', saved!);
      get('new').onclick = setup;
      get('delete').onclick = removeSlot;
      return;
    }
    const n = current.turns.length;
    const mode = phase(current);
    const winner = current.state.winner;
    const outcome = winner ? t(army(winner) + 'の勝利', army(winner) + ' wins') : t('引き分け', 'Draw');
    const local = current.side;
    const mine = n > 0 && local === senderFor(n);
    const stage = mode === 'finished' ? outcome : mode === 'play' ? t('あなたの手番', 'Your turn') : t('相手の手番を待っています', 'Waiting for opponent');
    panel.innerHTML = `<section id="async-phase" data-phase="${mode}" ${mode === 'finished' ? `data-winner="${winner ?? 'draw'}"` : ''}>
        <strong>${escapeHtml(name(current.mapId))}</strong>
        <small>${t('担当', 'Playing as')} ${army(local)} · ${mode === 'finished' ? t(`第${n}手番で終局`, `Finished on turn ${n}`) : t(`第${n + 1}手番`, `Turn ${n + 1}`)}</small>
        <h3>${stage}</h3>
        ${
          mode === 'play'
            ? `<p>${t(`自軍の命令を${current.draft.length}件保存済み。行動ごとに自動保存します。`, `${current.draft.length} orders saved this turn. Each action saves automatically.`)}</p>
        <button id="async-resume" class="async-primary">${t(current.draft.length ? '手番を再開' : '手番を開始', current.draft.length ? 'Resume turn' : 'Play turn')}</button>`
            : ''
        }
      </section>
      <label for="async-id">${t('対局ID', 'Match ID')}</label><div class="async-id-row">
        <input id="async-id" readonly value="${escapeHtml(current.matchId)}"><button id="async-copy">${t('コピー', 'Copy')}</button></div>
      ${n === 0 && local === 'red' ? `<p>${t('対局IDと戦域名を青軍の相手に伝えてください。', 'Send the match ID and battlefield name to Blue.')}</p>` : ''}
      ${
        mine
          ? `<button id="async-export" class="async-primary">${t('手番ファイルを保存', 'Save turn file')}</button>
        <p>${t(`第${n}手番のJSONを相手に渡してください。何度でも保存できます。`, `Send turn ${n} as JSON to your opponent. Save it again if needed.`)}</p>`
          : ''
      }
      ${
        mode === 'wait'
          ? `<label for="async-file">${t('手番を取り込む', 'Import turn')}</label>
        <input id="async-file" type="file" accept=".json,application/json">
        <div id="async-preview"></div>
        <button id="async-cancel" hidden>${t('取消', 'Cancel')}</button>`
          : ''
      }
      ${actions}`;
    showReceipt(panel, storage, key, current.matchId, en, show);
    if (mode === 'play') get('resume').onclick = () => resume(current);
    if (mode === 'wait') bindReceive(current);
    slotBackup(panel, t, () => privateSlot(storage, key, current.matchId, saved!, n, senderFor(n + 1), local));
    if (mine) {
      const result = exportTurn(current);
      const sent = () => {
        if (current !== match || !available()) return;
        if (mode === 'wait') {
          if (trackTurn(storage, key, { id: current.matchId, to: senderFor(n + 1), seq: n, status: 'sent' })) show();
          else return notice(t('受領記録の保存に失敗しました。', 'Receipt storage failed.'));
        }
        return true;
      };
      get('export').onclick = () => {
        if (current !== match || !available()) return;
        if (!result.ok) return fail(result.error);
        downloadJson(`MiniStr-${current.matchId}-${n}.json`, result.value);
        sent();
      };
      if (result.ok)
        copyTurn(get('export'), t, result.value, () => {
          if (sent()) notice(t('手番JSONをコピーしました。', 'Turn JSON copied.'));
        });
    }
    invitation(
      get('phase'),
      en,
      [t('通常2軍', 'Two armies'), name(current.mapId), 'ID ' + current.matchId, t('参加側 ', 'Join as ') + army(local === 'red' ? 'blue' : 'red')],
      [2, current.matchId, current.mapId, local],
    );
    get('copy').onclick = async () => {
      const id = get<HTMLInputElement>('id');
      try {
        await navigator.clipboard.writeText(current.matchId);
        if (id.isConnected) notice(t('対局IDをコピーしました。', 'Match ID copied.'));
      } catch {
        if (!id.isConnected) return;
        id.select();
        notice(t('選択したIDをコピーしてください。', 'Copy the selected ID.'));
      }
    };
    get('new').onclick = setup;
    get('delete').onclick = removeSlot;
    available();
  }

  function changed(event: StorageEvent) {
    if (event.key !== null && !event.key.startsWith('ministr.')) return;
    gate.invalidate();
    fail('conflict');
  }
  function cleanup() {
    gate.invalidate();
    window.removeEventListener('pagehide', close);
    window.removeEventListener('storage', changed);
    dialog.onclose = null;
    dialog.remove();
  }
  function close() {
    dialog.close();
  }
  async function multi(slot?: string) {
    const { openRelay } = await import('./relayView');
    if (dialog.open) openRelay(storage, writable, en, slot, updateInbox);
  }
  get('multi').onclick = () => multi();
  get('close').onclick = close;
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  window.addEventListener('pagehide', close, { once: true });
  window.addEventListener('storage', changed);
  dialog.onclose = () => {
    cleanup();
    back();
  };
  document.body.append(dialog);
  dialog.showModal();
  show();
}
