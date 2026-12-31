import { qrReader } from './invitation';
import { receipt, receipts, RECEIPTS, trackTurn, turnCode } from '../game/turnReceipts';
import type { StorageLike } from '../game/session';
export { trackTurn };
export function turnLabel(store: StorageLike, slot: string, id: string, en: boolean) {
  const r = receipt(store, slot, id);
  if (!r) return '';
  const labels = {
    sent: ['受領待ち', 'Awaiting receipt'],
    confirmed: ['受領確認済・返信待ち', 'Confirmed · waiting for reply'],
    received: ['受領済・未返信', 'Received · reply due'],
  };
  return ' · ' + labels[r.status][en ? 1 : 0] + ' · ' + new Date(r.time).toLocaleDateString(en ? 'en' : 'ja');
}
export function showReceipt(panel: HTMLElement, store: StorageLike, slot: string, id: string, en: boolean, refresh: () => void) {
  const r = receipt(store, slot, id);
  if (!r) return;
  const box = document.createElement('details');
  const title = document.createElement('summary');
  title.textContent = (en ? 'Turn receipt' : '手番受領確認') + turnLabel(store, slot, id, en);
  box.append(title);
  const note = document.createElement('p');
  note.textContent = en ? 'Manual exchange only. The code does not verify identity.' : 'コードは手動で交換します。本人確認や自動送信は行いません。';
  box.append(note);
  if (r.status !== 'confirmed') {
    const input = document.createElement('input');
    input.className = 'turn-receipt';
    input.style.width = '95%';
    const sending = r.status === 'received';
    const label = document.createElement('label');
    label.textContent = sending
      ? en
        ? 'Send this receipt to the previous player'
        : '前の担当者にこの受領コードを伝えてください'
      : en
        ? 'Paste the receipt from the next player'
        : '次の担当者の受領コードを貼り付け';
    label.append(input);
    box.append(label);
    if (sending) {
      input.value = turnCode(r);
      input.readOnly = true;
      input.onclick = () => input.select();
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = en ? 'Copy turn receipt' : '受領コードをコピー';
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(input.value);
          note.textContent = en ? 'Copied' : 'コピーしました。';
        } catch {
          input.focus();
          input.select();
          note.textContent = en ? 'Copy the selection.' : '選択部分をコピーしてください。';
        }
      };
      const qr = document.createElement('button');
      qr.type = 'button';
      qr.textContent = en ? 'Show receipt QR' : '受領QRを表示';
      qr.onclick = async () => {
        try {
          const { setupQr } = await import('./inviteQr');
          const canvas = setupQr(input.value, en);
          canvas.setAttribute('aria-label', en ? 'Turn receipt QR' : '手番受領QR');
          qr.replaceWith(canvas);
          canvas.scrollIntoView?.({ block: 'nearest' });
        } catch {
          note.textContent = en ? 'Copy the receipt text.' : '受領コードをコピーしてください。';
        }
      };
      box.append(copy, qr);
    } else {
      const check = document.createElement('button');
      check.type = 'button';
      check.textContent = en ? 'Confirm receipt' : '受領を確認';
      check.onclick = () => {
        if (input.value.trim() !== turnCode(r) || !trackTurn(store, slot, undefined, input.value)) {
          note.textContent = en ? 'Check the match, turn, army and storage.' : '対局・手番・担当軍または保存状態を確認してください。';
          return;
        }
        refresh();
      };
      input.maxLength = 128;
      box.append(check);
      qrReader(box, en, input, note, 'MiniStr/TURN ');
    }
  }
  panel.append(box);
}

// Only resolve slot metadata when the player opens the inbox. A saved match
// still goes through the regular full validator before it can be played.
export function showInbox(box: HTMLDetailsElement, store: StorageLike, en: boolean, describe: (slot: string, id: string) => string | undefined, open: (slot: string) => void) {
  const rows = receipts(store.getItem(RECEIPTS)) ?? [];
  const summary = document.createElement('summary');
  summary.textContent = en ? 'Pending matches · 2–4 armies' : '未返信・返信待ち一覧（2〜4軍）';
  box.replaceChildren(summary);
  box.hidden = !rows.length;
  const controls = document.createElement('div');
  const list = document.createElement('div');
  let ownOnly = false;
  let oldest = true;
  const filter = document.createElement('button'),
    sort = document.createElement('button');
  filter.type = sort.type = 'button';
  controls.append(filter, sort);
  box.append(controls, list);
  function draw() {
    if (!box.open) return;
    list.replaceChildren();
    filter.textContent = en ? 'Reply due only' : '自分の未返信のみ';
    filter.setAttribute('aria-pressed', String(ownOnly));
    sort.textContent = oldest ? (en ? 'Oldest first' : '古い順') : en ? 'Newest first' : '新しい順';
    for (const r of rows.filter((r) => !ownOnly || r.status === 'received').sort((a, b) => (oldest ? a.time - b.time : b.time - a.time))) {
      const label = describe(r.slot, r.id);
      if (!label) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.status = r.status;
      button.textContent = label + ' · ' + r.id.slice(0, 8) + turnLabel(store, r.slot, r.id, en);
      button.onclick = () => open(r.slot);
      list.append(button);
    }
    if (!list.childElementCount) list.textContent = en ? 'No matching turns.' : '該当する手番はありません。';
  }
  filter.onclick = () => {
    ownOnly = !ownOnly;
    draw();
  };
  sort.onclick = () => {
    oldest = !oldest;
    draw();
  };
  box.ontoggle = draw;
  draw();
}
