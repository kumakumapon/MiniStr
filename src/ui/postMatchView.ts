import type { PostMatch, StrengthSample } from '../game/postMatch';
import type { CardContext } from './resultCard';
import type { Position } from '../game/types';
import { escapeHtml } from './escapeHtml';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';

const metrics = ['value', 'units', 'sites', 'income', 'gold'] as const;
const dashes = ['', '8 3', '2 3', '12 3 2 3'];
const number = (n: number) => n.toLocaleString('en-US');

function seriesFor(samples: StrengthSample[]) {
  return samples.map((s) => [s.index ? s.round : 0, ...s.armies.flatMap((a) => metrics.map((key) => a[key]))]);
}

/** Preserve the selected metric and historical cursor across a spectator tick. */
export function updateStrengthChart(root: HTMLElement, samples: StrengthSample[]) {
  const graph = root.querySelector<HTMLElement>('.post-trend');
  if (!graph) return;
  const slider = graph.querySelector('input')!;
  const old = JSON.parse(graph.dataset.series!) as number[][];
  const pinned = slider.value === slider.max ? undefined : old[slider.valueAsNumber]?.[0];
  const series = seriesFor(samples);
  graph.dataset.series = JSON.stringify(series);
  slider.disabled = series.length <= 1;
  slider.max = String(series.length - 1);
  slider.value =
    pinned === undefined
      ? slider.max
      : String(
          Math.max(
            0,
            series.findIndex((row) => row[0] === pinned),
          ),
        );
  bindChart(root);
}

export function strengthChart<A extends string>(samples: StrengthSample<A>[], armyName: (army: A) => string, en: boolean, live = false): string {
  if (!samples.length) return '';
  const labels = en ? ['Strength', 'Units', 'Facilities', 'Round income', 'Funds'] : ['戦力', '部隊数', '施設数', 'ラウンド収入', '所持金'];
  const hint = live ? (en ? 'Right edge shows the current position.' : '右端は現在の戦況です。') : en ? 'The last point is the final position.' : '右端は終局時点です。';
  const options = metrics.map((key, i) => `<option value="${key}">${labels[i]}</option>`).join('');
  const lines = samples[0]!.armies
    .map(({ army }, i) => `<li><svg viewBox="0 0 30 8" aria-hidden="true"><path d="M0 4h30" stroke-dasharray="${dashes[i]}"/></svg>${armyName(army)} <b></b></li>`)
    .join('');
  // A numeric series keeps the graph interactive without retaining the game states or user text.
  const series = seriesFor(samples);
  return `<section class="post-trend" data-series="${escapeHtml(JSON.stringify(series))}" data-en="${en}">
    <label>${en ? 'Force trends' : '戦力推移グラフ'}<select>${options}</select></label>
    <div class="post-plot"></div>
    <label><output aria-live="polite"></output><input type="range" min="0" max="${series.length - 1}" value="${series.length - 1}" ${series.length === 1 ? 'disabled' : ''} aria-label="${en ? 'Round' : 'ラウンド'}"></label>
    <ul>${lines}</ul>
    <small>${en ? 'Strength is unit cost weighted by remaining HP.' : '戦力は各部隊の価格に残りHPの割合を掛けた合計。'} ${hint}</small>
  </section>`;
}

export function bindChart(root: HTMLElement) {
  const graph = root.querySelector<HTMLElement>('.post-trend');
  if (!graph) return;
  const series = JSON.parse(graph.dataset.series!) as number[][];
  const en = graph.dataset.en === 'true';
  const select = graph.querySelector('select')!;
  const slider = graph.querySelector('input')!;
  const values = Array.from(graph.querySelectorAll('li b'));
  const plot = graph.querySelector<HTMLElement>('.post-plot')!;
  const x = (i: number) => (series.length === 1 ? 100 : (i * 100) / (series.length - 1));
  const read = (sample: number[], i: number) => sample[1 + i * metrics.length + select.selectedIndex]!;
  function cursor() {
    const index = slider.valueAsNumber;
    const current = series[index]!;
    const round = current[0];
    const label = round ? (en ? 'Round ' : '第') + round + (en ? '' : 'R') : en ? 'Start' : '開始時';
    graph!.querySelector('output')!.textContent = label;
    slider.setAttribute('aria-valuetext', label);
    plot.style.setProperty('--cursor', x(index) + '%');
    values.forEach((item, i) => {
      item.textContent = number(read(current, i));
    });
  }
  function draw() {
    const high = Math.max(1, ...series.flatMap((s) => values.map((_, i) => read(s, i))));
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 400 122');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', select.selectedOptions[0]?.textContent ?? '');
    values.forEach((_, i) => {
      const line = document.createElementNS(svgNS, 'polyline');
      const points = series.map((s, j) => `${(x(j) * 4).toFixed(1)},${(119 - (116 * read(s, i)) / high).toFixed(1)}`).join(' ');
      line.setAttribute('points', points);
      line.setAttribute('stroke-dasharray', dashes[i] ?? '');
      svg.append(line);
    });
    const top = document.createElement('span');
    const bottom = document.createElement('span');
    top.textContent = number(high);
    bottom.textContent = '0';
    plot.replaceChildren(top, svg, bottom);
    cursor();
  }
  select.onchange = draw;
  slider.oninput = cursor;
  draw();
}

export function renderPostMatch<A extends string>(stats: PostMatch<A>, name: (army: A) => string, en: boolean): string {
  const armyName = (army: A) => escapeHtml(name(army));
  const names = en ? englishUnitNames : japaneseUnitNames;
  const scoreLabels = en ? ['Kills', 'Losses', 'Loss cost', 'Captures', 'Income'] : ['撃破', '損失', '損失額', '占領', '収入'];
  const kindLabels = en ? ['Type', 'Fielded', 'Kills', 'Losses', 'Takes'] : ['兵種', '投入', '撃破', '損失', '占領'];
  const scores = stats.armies
    .map(
      (a) => `<article><h4>${armyName(a.army)}</h4>
    <dl>${[a.kills, a.losses, a.lossCost, a.captures, a.income].map((v, i) => `<div><dt>${scoreLabels[i]}</dt><dd>${number(v)}</dd></div>`).join('')}</dl>
    ${
      a.byKind.length
        ? `<details><summary>${en ? 'By unit type' : '兵種別の活躍'}</summary><table><thead><tr>${kindLabels.map((s) => `<th scope="col">${s}</th>`).join('')}</tr></thead><tbody>
    ${a.byKind.map((k) => `<tr><th scope="row">${names[k.kind]}</th><td>${k.deployed}</td><td>${k.kills}</td><td>${k.losses}</td><td>${k.captures}</td></tr>`).join('')}</tbody></table></details>`
        : ''
    }</article>`,
    )
    .join('');
  const labels = en ? { battle: 'Battle', turning: 'Turning point', capture: 'Capture' } : { battle: '戦闘', turning: '戦力差の転換点', capture: '占領' };
  const highlights = stats.highlights
    .map((h) => {
      const detail = h.type === 'turning' ? `Δ ${number(h.swing)}G` : h.type === 'battle' ? `${h.damage} HP · ${h.kills} ${en ? 'kills' : '撃破'}` : '';
      const position = h.position ? `data-x="${h.position.x}" data-y="${h.position.y}"` : '';
      return `<button type="button" data-highlight="${h.index}" ${position}><strong>▶ R${h.round} ${labels[h.type]}</strong>
    <span>${armyName(h.army)} ${h.kind ? names[h.kind] : ''}${h.target ? ' → ' + armyName(h.target) : ''} ${detail}</span></button>`;
    })
    .join('');
  const titles = en ? { kills: 'Most kills', captures: 'Most captures', survival: 'Longest service' } : { kills: '最多撃破', captures: '最多占領', survival: '最長生存' };
  const awards = stats.awards
    .map(
      (a) => `<li><strong>${titles[a.type]} · ${a.value}${a.type === 'survival' ? 'R' : ''}</strong> ${armyName(a.army)} ${names[a.kind]} <small>${escapeHtml(a.id)}</small></li>`,
    )
    .join('');
  return `<details class="post-match" data-user-content>
    <summary>${en ? 'Match report · Trends · Highlights · Awards' : '戦績レポート・戦力推移・ハイライト・表彰'}</summary>
    <div class="post-card"><button type="button" class="save-action" aria-expanded="false">${en ? 'Create result card' : '結果の画像カードを作成'}</button><div hidden></div></div>
    <div class="post-score">${scores}</div>
    <small>${en ? 'Loss cost uses full unit prices. Income excludes starting funds.' : '損失額は失った部隊の定価の合計。収入は初期資金を除きます。'}</small>
    ${strengthChart(stats.trend, armyName, en)}
    <section class="post-highlights"><h4>${en ? 'Highlights · Full map' : 'ハイライト再生・全体視点'}</h4>${highlights || (en ? 'No major events.' : '該当する場面はありません。')}</section>
    <section class="post-awards"><h4>${en ? 'Unit awards' : '部隊表彰'}</h4>${awards ? `<ul>${awards}</ul>` : en ? 'No awards.' : '該当部隊はありません。'}</section>
  </details>`;
}

export function bindPostMatch(root: HTMLElement, play: (index: number, end: number, position?: Position) => void) {
  bindChart(root);
  root.querySelectorAll<HTMLButtonElement>('button[data-highlight]').forEach((button) => {
    const { highlight, x, y } = button.dataset;
    const end = Number(highlight);
    button.onclick = () => play(Math.max(0, end - 2), end, x !== undefined && y !== undefined ? { x: Number(x), y: Number(y) } : undefined);
  });
}

export function bindResultCard<A extends string>(root: HTMLElement, stats: PostMatch<A>, context: CardContext<A>) {
  const button = root.querySelector<HTMLButtonElement>('.post-card > button')!;
  const host = root.querySelector<HTMLElement>('.post-card > div')!;
  const t = (ja: string, en: string) => (context.en ? en : ja);
  const open = button.textContent;
  button.onclick = async () => {
    if (!host.hidden) {
      host.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      button.textContent = open;
      return;
    }
    button.disabled = true;
    host.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    try {
      if (!host.querySelector('canvas')) {
        host.textContent = t('作成中…', 'Creating…');
        const { cardData, prepareCard } = await import('./resultCard');
        if (!host.isConnected) return;
        await prepareCard(host, cardData(stats, context));
      }
      button.textContent = t('画像カードを閉じる', 'Close result card');
    } catch {
      host.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      button.textContent = t('作成できませんでした。再試行', 'Could not create image. Retry');
    } finally {
      button.disabled = false;
    }
  };
}
