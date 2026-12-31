/** Share setup text only. Never include packet contents, orders or private plans. */
export function invitation(host: HTMLElement, en: boolean, fields: string[]) {
  const box = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = en ? 'Share match setup' : '参加情報を共有';
  const text = document.createElement('textarea');
  text.readOnly = true;
  text.rows = 4;
  text.style.width = '100%';
  text.setAttribute('aria-label', summary.textContent);
  text.value = ['MiniStr', ...fields].join('\n');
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
