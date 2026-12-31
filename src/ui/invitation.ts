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
  const qr = document.createElement('button');
  qr.type = 'button';
  qr.textContent = en ? 'Show setup QR' : '参加情報QRを表示';
  qr.onclick = async () => {
    try {
      const { setupQr } = await import('./inviteQr');
      qr.replaceWith(setupQr('MiniStr/1 ' + JSON.stringify(setup), en));
    } catch {
      status.textContent = en ? 'Copy the setup text instead.' : '参加情報をテキストでコピーしてください。';
    }
  };
  box.append(summary, text, copy, qr, status);
  receipt(box, en, setup);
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
  qrReader(box, en, text, status, 'MiniStr/1 ');
  host.append(box);
}

export function qrReader(box: HTMLElement, en: boolean, text: HTMLInputElement | HTMLTextAreaElement, status: HTMLElement, prefix: 'MiniStr/1 ' | 'MiniStr/TURN ') {
  const Scanner = (window as Window & { BarcodeDetector?: new (options: { formats: string[] }) => { detect(image: ImageBitmap): Promise<{ rawValue: string }[]> } })
    .BarcodeDetector;
  if (Scanner) {
    const scan = document.createElement('button');
    scan.type = 'button';
    scan.textContent = en ? 'Read QR image' : 'QR画像を読み込む';
    scan.onclick = () => {
      const file = document.createElement('input');
      file.type = 'file';
      file.accept = 'image/png,image/jpeg,image/webp';
      file.onchange = async () => {
        const f = file.files?.[0];
        if (!f) return;
        let image: ImageBitmap | undefined;
        try {
          if (f.size > 5000000) throw Error();
          image = await createImageBitmap(f);
          const codes = await new Scanner({ formats: ['qr_code'] }).detect(image);
          if (codes.length !== 1 || !codes[0]?.rawValue.startsWith(prefix) || codes[0].rawValue.length > 2048) throw Error();
          text.value = codes[0].rawValue;
          status.textContent = en ? 'Review before confirming.' : '読み取り内容を確認してください。';
        } catch {
          status.textContent = en ? 'Cannot read QR. Paste text.' : '読み取れません。テキストを貼り付けてください。';
        } finally {
          image?.close();
        }
      };
      file.click();
    };
    box.append(scan);
  } else {
    const note = document.createElement('small');
    note.textContent = en ? 'Paste text from your QR reader.' : '端末でQRを読み取り、結果を貼り付けてください。';
    box.append(note);
  }
}

// A manual receipt binds a participant to this exact setup, without any orders.
// It is a convenience for trusted peers and does not authenticate a sender.
function receipt(box: HTMLElement, en: boolean, setup: unknown[]) {
  const count = Number(setup[0]);
  const local = String(setup.at(-1));
  const people = count === 2 ? ['red', 'blue'] : Array.from({ length: count }, (_, i) => 'army' + (i + 1)).filter((a) => !(setup[5] as string[]).includes(a));
  const token = (who: string) => 'MiniStr/ACK ' + JSON.stringify([...setup.slice(0, -1), who]);
  const note = document.createElement('p');
  const area = document.createElement('input');
  area.type = 'text';
  area.maxLength = 256;
  area.style.width = '100%';
  const check = document.createElement('button');
  check.type = 'button';
  const status = document.createElement('small');
  status.role = 'status';
  if (people[0] !== local) {
    note.textContent = en ? 'Send this receipt to the host after joining.' : '参加済みの受信確認を作成者へ返してください。';
    area.value = token(local);
    check.textContent = en ? 'Copy receipt' : '受信確認をコピー';
    check.onclick = async () => {
      try {
        await navigator.clipboard.writeText(area.value);
        status.textContent = en ? 'Copied' : 'コピーしました';
      } catch {
        area.select();
      }
    };
  } else {
    note.textContent = en
      ? 'Paste a participant receipt. Confirmation lasts while this panel stays open.'
      : '参加者からの受信確認を貼り付けます。確認状態はこの画面内のみ有効です。';
    check.textContent = en ? 'Check receipt' : '受信確認を照合';
    const confirmed = new Set<string>();
    check.onclick = () => {
      const who = people.slice(1).find((a) => token(a) === area.value.trim());
      if (!who) {
        status.textContent = en ? 'Receipt mismatch' : '受信確認が一致しません';
        return;
      }
      confirmed.add(who);
      status.textContent = (en ? 'Confirmed ' : '確認済み ') + [...confirmed].join(', ') + ' (' + confirmed.size + '/' + (people.length - 1) + ')';
    };
  }
  area.setAttribute('aria-label', en ? 'Participation receipt' : '参加の受信確認');
  area.className = 'invite-receipt';
  check.className = 'invite-verify';
  box.append(note, area, check, status);
}
