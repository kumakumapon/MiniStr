import { isCampaignAttemptId } from '../game/session';
/** Share setup text only. Never include packet contents, orders or private plans. */
export function invitation(host: HTMLElement, en: boolean, fields: string[], setup: unknown[]) {
  const box = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = en ? 'Share match setup' : '参加情報を共有';
  const text = document.createElement('textarea');
  text.readOnly = true;
  text.rows = 4;
  text.style.width = '100%';
  text.setAttribute('aria-label', summary.textContent);
  text.value = ['MiniStr', ...fields, 'MiniStr/1 ' + JSON.stringify(setup)].join('\n');
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = en ? 'Copy setup' : '参加情報をコピー';
  const status = document.createElement('small');
  status.role = 'status';
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text.value);
      status.textContent = en ? 'Copied.' : 'コピーしました。';
    } catch {
      text.focus();
      text.select();
      status.textContent = en ? 'Copy the selection.' : '選択した参加情報をコピーしてください。';
    }
  };
  box.append(summary, text, copy, status);
  host.append(box);
}

export function importSetup(host: HTMLElement, en: boolean, apply: (items: unknown[]) => boolean) {
  const box = document.createElement('details');
  box.className = 'invite-import';
  const title = document.createElement('summary');
  title.textContent = en ? 'Import setup from host' : '作成者の参加情報を取り込む';
  const text = document.createElement('textarea');
  text.maxLength = 2048;
  text.rows = 4;
  text.style.width = '100%';
  text.setAttribute('aria-label', title.textContent);
  const status = document.createElement('p');
  status.role = 'status';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = en ? 'Fill setup' : '設定に反映';
  button.onclick = () => {
    const lines = text.value
      .trim()
      .split(/\r?\n/)
      .filter((s) => s.startsWith('MiniStr/1 '));
    let data: unknown;
    try {
      if (lines.length === 1 && text.value.length <= 2048) data = JSON.parse(lines[0]!.slice(10));
    } catch {
      data = null;
    }
    status.textContent =
      Array.isArray(data) && isCampaignAttemptId(data[1]) && apply(data)
        ? en
          ? 'Check your army and settings before joining.'
          : '担当軍と設定を確認してから参加してください。'
        : en
          ? 'Check the host setup and exchange mode.'
          : '作成者の参加情報と対戦形式を確認してください。';
  };
  box.append(title, text, button, status);
  host.append(box);
}
