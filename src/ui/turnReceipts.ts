import { receipt, trackTurn, turnCode } from '../game/turnReceipts';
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
      box.append(check);
    }
  }
  panel.append(box);
}
