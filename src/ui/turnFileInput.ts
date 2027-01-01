import { downloadJson } from './download';

// All input paths use the same size, stale-request and replay checks.
export function turnFileInput(input: HTMLInputElement, t: (ja: string, en: string) => string, read: (file?: File) => Promise<void>) {
  const target = document.createElement('div');
  target.textContent = t('ここに手番ファイルを1件ドロップ、または下から選択', 'Drop one turn file here or choose below');
  target.style.cssText = 'padding:0.75rem;border:1px dashed currentColor;border-radius:6px';
  const paste = document.createElement('button');
  paste.type = 'button';
  paste.textContent = t('手番JSONを貼り付け', 'Paste turn JSON');
  input.before(target, paste);
  paste.onclick = () => {
    const box = document.createElement('textarea');
    box.spellcheck = false;
    box.rows = 3;
    box.style.cssText = 'display:block;width:100%;box-sizing:border-box';
    box.placeholder = t('手番JSONを貼り付けてください', 'Paste turn JSON here');
    box.setAttribute('aria-label', paste.textContent!);
    const check = document.createElement('button');
    check.type = 'button';
    check.textContent = t('貼り付けた手番を検証', 'Validate pasted turn');
    check.onclick = () => {
      const data = box.value;
      box.value = '';
      void read(new File([data], 'turn.json', { type: 'application/json' }));
    };
    paste.replaceWith(box, check);
    box.focus();
  };
  target.ondragover = (e) => e.preventDefault();
  target.ondrop = (e) => {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (files?.length === 1) {
      void read(files[0]);
      return;
    }
    target.textContent = t('手番ファイルを1件だけドロップしてください。', 'Drop exactly one turn file.');
  };
  input.onchange = () => void read(input.files?.[0]);
}

type Translate = (ja: string, en: string) => string;

export function copyTurn(after: HTMLElement, t: Translate, data: string, sent: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = t('手番JSONをコピー', 'Copy turn JSON');
  after.after(button);
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(data);
    } catch {
      button.textContent = t('コピー不可 · ファイルで保存してください', 'Copy unavailable · save the file instead');
      return;
    }
    if (button.isConnected) sent();
  };
}

// A slot backup carries private annotations. Never use it as a turn packet.
export function slotBackup(panel: HTMLElement, t: Translate, action: (() => string) | { deleted?: string; max: number; restore: (text: string) => void; invalid: () => void }) {
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = t('この枠のバックアップ・復旧', 'Slot backup & recovery');
  const note = document.createElement('p');
  note.textContent = t(
    '作戦メモを含む自分用です。相手には渡さず、空き枠で復元してください。受領記録があれば一緒に復元します。',
    'Private backup including notes. Do not send it to opponents. Restore in an empty slot. Includes any receipt.',
  );
  summary.style.cssText = 'cursor:pointer;padding-block:12px';
  details.append(summary, note);
  panel.append(details);
  if (typeof action === 'function') {
    const save = document.createElement('button');
    save.type = 'button';
    save.textContent = t('自分用バックアップを保存', 'Save personal backup');
    save.onclick = () => downloadJson('MiniStr-private-slot.json', action());
    details.append(save);
    return;
  }
  const { max, restore, invalid } = action;
  const deleted = action.deleted;
  if (deleted) {
    const undo = document.createElement('button');
    undo.type = 'button';
    undo.textContent = t('直前の削除を取り消す（この画面を閉じるまで）', 'Undo deletion before leaving this screen');
    undo.onclick = () => {
      request++;
      restore(deleted);
    };
    details.before(undo);
  }
  const label = document.createElement('label');
  label.textContent = t('空き枠に復元', 'Restore to empty slot');
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  label.append(picker);
  details.ontoggle = () => {
    if (details.open) details.append(label);
    else {
      request++;
      label.remove();
    }
  };
  let request = 0;
  picker.onchange = async () => {
    const file = picker.files?.[0];
    picker.value = '';
    const id = ++request;
    if (!file) return;
    if (file.size > max) return invalid();
    let data: string;
    try {
      data = await file.text();
    } catch {
      if (picker.isConnected && id === request) invalid();
      return;
    }
    if (picker.isConnected && id === request) restore(data);
  };
}
