import type { PostMatch } from '../game/postMatch';

export interface CardContext<A extends string> {
  title: string;
  round: number;
  winners: readonly A[];
  name: (army: A) => string;
  en: boolean;
}

const colors: Record<string, string> = { red: '#ff9185', blue: '#78caff', army1: '#ffb544', army2: '#78caff', army3: '#7ee8ac', army4: '#f7a6d6' };

/** Only the final public totals and the strength curve go into the image. */
export function cardData<A extends string>(stats: PostMatch<A>, ctx: CardContext<A>) {
  const { title, round, winners, name, en } = ctx;
  const winner = winners.map(name).join(' + ');
  return {
    title,
    round,
    en,
    result: winner ? (en ? 'Victory · ' + winner : winner + ' 勝利') : en ? 'Draw' : '引き分け',
    armies: stats.armies.map(({ army, kills, losses, captures, income }) => ({
      name: name(army),
      color: colors[army] ?? '#ffffff',
      won: winners.includes(army),
      scores: [kills, losses, captures, income],
      strength: stats.trend.map((s) => s.armies.find((a) => a.army === army)?.value ?? 0),
    })),
  };
}

function paint(canvas: HTMLCanvasElement, data: ReturnType<typeof cardData>) {
  const { title, round, en, result, armies } = data;
  canvas.width = 1080;
  canvas.height = 712 + 70 * armies.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  const ink = '#eff5e9',
    muted = '#b5c8bb',
    gold = '#ffda82';
  const text = (value: string, x: number, y: number, size: number, color = ink, width = 970, right = false) => {
    ctx.font = 'bold ' + size + 'px system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillText(value, x, y, width);
  };
  ctx.fillStyle = '#10221f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = gold;
  ctx.fillRect(0, 0, canvas.width, 10);
  // A gridded header with a three-ridge insignia.
  ctx.strokeStyle = '#233d36';
  for (let x = 0; x <= 1100; x += 40) ctx.strokeRect(x, 10, 40, 226);
  ctx.fillStyle = gold;
  for (let i = 0; i < 3; i++) ctx.fillRect(56 + i * 14, 48 - i * 6, 9, 22 + i * 6);
  text('MiniStr', 110, 71, 38, gold);
  text(en ? 'AFTER ACTION REPORT' : '戦績レポート', 1024, 69, 26, muted, 620, true);
  text(result, 56, 153, 64, ink);
  text(title, 56, 211, 33, muted, 730);
  text(en ? 'Round ' + round : '第' + round + 'ラウンド', 1024, 211, 32, gold, 230, true);
  const columns = [386, 551, 718, 1000];
  const labels = en ? ['Kills', 'Losses', 'Captures', 'Income (G)'] : ['撃破', '損失', '占領', '収入 (G)'];
  text(en ? 'Army' : '陣営', 80, 294, 28, muted);
  labels.forEach((label, i) => text(label, columns[i]!, 294, 28, muted, 150, true));
  armies.forEach((a, i) => {
    const y = 316 + 70 * i;
    ctx.fillStyle = a.won ? '#354437' : '#1d342f';
    ctx.fillRect(56, y, 968, 64);
    ctx.fillStyle = a.color;
    ctx.fillRect(56, y, 9, 64);
    text(a.name, 80, y + 44, 32, a.color, 166);
    a.scores.forEach((v, j) => text(v.toLocaleString('en-US'), columns[j]!, y + 45, 34, ink, j === 3 ? 248 : 134, true));
  });
  const base = canvas.height - 96;
  text(en ? 'Strength by round' : '戦力推移', 56, base - 223, 31);
  const max = Math.max(1, ...armies.flatMap((a) => a.strength));
  ctx.strokeStyle = '#45605a';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(56, base - i * 60);
    ctx.lineTo(1024, base - i * 60);
    ctx.stroke();
  }
  armies.forEach(({ strength, color }, i) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.setLineDash([[], [20, 8], [6, 6], [22, 8, 6, 8]][i] ?? []);
    const points = strength.length === 1 ? [strength[0]!, strength[0]!] : strength;
    points.forEach((v, j) => ctx.lineTo(56 + (968 * j) / (points.length - 1), base - (180 * v) / max));
    ctx.stroke();
  });
  text(en ? 'Opening' : '開始時', 56, base + 49, 26, muted);
  text(en ? 'Final' : '終局時', 1024, base + 49, 26, muted, 300, true);
  canvas.setAttribute('aria-label', [title, result, en ? 'Round ' + round : '第' + round + 'ラウンド'].join(' · '));
}

export async function prepareCard(host: HTMLElement, data: ReturnType<typeof cardData>) {
  const t = (ja: string, en: string) => (data.en ? en : ja);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  paint(canvas, data);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw Error('Could not encode image');
  if (!host.isConnected) return;
  const file = new File([blob], 'MiniStr-result.png', { type: 'image/png' });
  const payload = { files: [file] };
  const actions = document.createElement('div');
  const status = document.createElement('small');
  status.setAttribute('role', 'status');
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'save-action';
  save.textContent = t('PNGを保存', 'Save PNG');
  save.onclick = () => {
    const link = document.createElement('a');
    link.download = file.name;
    link.href = URL.createObjectURL(file);
    try {
      link.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }
  };
  actions.append(save);
  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'save-action';
  share.textContent = t('画像を共有', 'Share image');
  const fallback = t('PNGを保存して共有してください。', 'Save the PNG to share it.');
  share.onclick = async () => {
    share.disabled = true;
    status.textContent = '';
    try {
      await navigator.share(payload);
    } catch (error) {
      status.textContent = error instanceof DOMException && error.name === 'AbortError' ? t('共有を取り消しました。', 'Sharing cancelled.') : fallback;
    } finally {
      share.disabled = false;
    }
  };
  try {
    if (typeof navigator.share === 'function' && navigator.canShare?.(payload)) actions.append(share);
    else status.textContent = fallback;
  } catch {
    status.textContent = fallback;
  }
  host.replaceChildren(canvas, actions, status);
}
