import type { Position } from '../game/types';
import type { TurnReport } from './turnReport';
import { pointAt, type MapCell, type MapLayer, type MiniBoard, type MiniMapSource } from './miniMap';
import './miniMap.css';

interface MapView {
  source: MiniMapSource;
  report: TurnReport;
  board: HTMLElement;
  viewport: HTMLElement;
  root: HTMLElement;
  en: boolean;
}

const layers: Record<MapLayer, { ja: string; en: string; icon: string; test: (c: MapCell) => boolean }> = {
  capture: { ja: '占領', en: 'Capture', icon: '◆', test: (c) => !!(c.capturing || c.changed) },
  battle: { ja: '戦闘', en: 'Battle', icon: '✕', test: (c) => !!(c.target || c.damage) },
  ready: { ja: '未行動', en: 'Ready', icon: '◎', test: (c) => !!c.ready },
  danger: { ja: '危険域', en: 'Threat', icon: '▧', test: (c) => c.danger },
};
const layerNames = Object.keys(layers) as MapLayer[];

function terrain(c: MapCell) {
  switch (c.ground) {
    case 'sea':
      return '#3c6b89';
    case 'forest':
      return '#345641';
    case 'swamp':
      return '#526c63';
    case 'mountain':
      return '#887f6c';
    case 'road':
    case 'beach':
      return '#ae996b';
    default:
      return '#608056';
  }
}

// Group the background by colour. Even a 32×32 map needs only a few SVG paths.
function artwork(map: MiniBoard) {
  const paint = new Map<string, string>();
  let fog = '',
    danger = '',
    sites = '',
    units = '',
    ready = '',
    battle = '',
    capture = '';
  for (const cell of map.cells) {
    const x = cell.x * 10,
      y = cell.y * 10;
    const tile = `M${x} ${y}h10v10h-10Z`;
    const color = terrain(cell);
    paint.set(color, (paint.get(color) ?? '') + tile);
    if (cell.fog) fog += tile;
    if (cell.danger) danger += tile;
    if (cell.site) sites += `<rect class="mini-${cell.site}${cell.ground === 'capital' ? ' mini-hq' : ''}" x="${x + 1}" y="${y + 1}" width="8" height="8"/>`;
    if (cell.unit) units += `<circle class="mini-${cell.unit}" cx="${x + 5}" cy="${y + 5}" r="3.2"/>`;
    if (cell.ready) ready += `<circle cx="${x + 5}" cy="${y + 5}" r="4.5"/>`;
    if (cell.capturing || cell.changed) capture += `<path d="M${x + 5} ${y}l5 5-5 5-5-5Z"/>`;
    if (cell.target || cell.damage) battle += `<path d="M${x + 1} ${y + 1}l8 8m0-8-8 8"/>`;
  }
  return `${[...paint].map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join('')}
 <path fill="#081515" opacity=".63" d="${fog}"/>
 <path data-mini-group="danger" fill="#ef4954" opacity=".53" d="${danger}"/>
 <g class="mini-sites">${sites}</g><g class="mini-units">${units}</g>
 <g data-mini-group="ready">${ready}</g>
 <g data-mini-group="capture">${capture}</g>
 <g data-mini-group="battle">${battle}</g>
 <rect class="mini-viewport"/><rect class="mini-cursor" width="10" height="10"/>`;
}

function describe(cell: MapCell, en: boolean, off: Set<MapLayer>) {
  const t = (ja: string, english: string) => (en ? english : ja);
  return [
    `(${cell.x + 1}, ${cell.y + 1})`,
    cell.fog && t('未索敵', 'Fog'),
    cell.site &&
      [
        cell.site === 'neutral' ? t('中立', 'Neutral') : cell.site === 'friendly' ? t('味方', 'Friendly') : t('敵', 'Enemy'),
        cell.ground === 'capital' ? t('司令部', 'HQ') : t('施設', 'site'),
      ].join(en ? ' ' : ''),
    cell.unit && (cell.unit === 'self' ? t('自軍', 'Own unit') : cell.unit === 'ally' ? t('同盟軍', 'Ally') : t('敵軍', 'Enemy')),
    !off.has('capture') && cell.capturing && t('占領中', 'Under capture'),
    !off.has('capture') && cell.changed && t('所属変化の報告', 'Reported change of control'),
    !off.has('battle') && cell.target && t('攻撃可能', 'In range'),
    !off.has('battle') && cell.damage && t('被害報告', 'Reported damage or loss'),
    !off.has('ready') && cell.ready && t('未行動', 'Ready'),
    !off.has('danger') && cell.danger && t('視認敵の危険域', 'Visible enemy range'),
  ]
    .filter(Boolean)
    .join(' · ');
}

export class MiniMapView {
  open = false;
  private off = new Set<MapLayer>();
  private view?: MapView;
  private map?: MiniBoard;
  private drawing = '';
  private panel?: HTMLElement;
  private events?: AbortController;
  private cursor?: Position;

  detach() {
    this.events?.abort();
    this.panel = undefined;
  }
  clear() {
    this.detach();
    this.open = false;
    this.off.clear();
    this.map = this.view = this.cursor = undefined;
    this.drawing = '';
  }

  render(v: MapView) {
    this.detach();
    if (!this.open) return '';
    const { en, source, report } = v;
    const t = (ja: string, english: string) => (en ? english : ja);
    if (!this.map || this.view?.source.key !== source.key || this.view.source.viewer !== source.viewer || this.view.report !== report) {
      this.map = source.read(report);
      this.drawing = artwork(this.map);
      this.cursor = undefined;
    }
    // Keep the rendered perspective even if the caller reuses its view or source object.
    this.view = { ...v, source: { ...source } };
    const { width, height, cells } = this.map;
    const controls = layerNames
      .map((name) => {
        const layer = layers[name];
        const n = cells.filter(layer.test).length;
        return `<button type="button" data-mini-layer="${name}" aria-pressed="${!this.off.has(name)}"><b aria-hidden="true">${layer.icon}</b>${en ? layer.en : layer.ja} <span>${n}</span></button>`;
      })
      .join('');
    return `<section class="mini-map" aria-label="${t('ミニマップ', 'Minimap')}">
   <button class="mini-surface" type="button" aria-label="${t('ミニマップで表示位置を移動。矢印キーで地点を選び、Enterで移動', 'Pan map. Select a cell with arrow keys, then press Enter.')}">
     <svg viewBox="0 0 ${width * 10} ${height * 10}" aria-hidden="true">${this.drawing}</svg>
   </button>
   <div class="mini-layers">${controls}</div>
   <output aria-live="polite"></output>
   <details><summary>${t('色・記号の説明', 'Map key')}</summary>
   <small>${t('白枠は表示範囲。暗い所は未索敵。●は部隊、■は施設。水色は自軍、緑は同盟軍、赤は敵、灰色は中立。', 'White frame · viewport. Dim · fog. ● units, ■ sites. Cyan · own, green · ally, red · enemy, grey · neutral.')}</small>
   <small>${t('◆ 占領中・所属変更の報告　✕ 攻撃可能な敵・自軍の被害報告　◎ 自軍の未行動部隊。数は該当マス数です。', '◆ Captures in progress or reported ownership changes. ✕ Attackable enemies or reported damage and losses. ◎ Ready units. Counts show tiles.')}</small>
   <small>${t('危険域は視認中の敵が補給済みとして、移動後も含む全兵種への攻撃範囲。範囲外でも安全とは限りません。', 'Threat shows the estimated reach of visible, fully supplied enemies against any unit, including after moving. Other areas may still be unsafe.')}</small>
   </details>
   </section>`;
  }

  mount(host: HTMLElement) {
    const panel = host.querySelector<HTMLElement>('.mini-map'),
      v = this.view;
    if (!panel || !v || !this.open) return;
    this.panel = panel;
    this.events = new AbortController();
    const { signal } = this.events;
    const surface = panel.querySelector<HTMLButtonElement>('.mini-surface')!;
    panel.addEventListener(
      'click',
      (e) => {
        e.stopPropagation();
        const target = e.target;
        if (!(target instanceof Element)) return;
        const name = target.closest<HTMLElement>('[data-mini-layer]')?.dataset.miniLayer as MapLayer | undefined;
        if (name) {
          if (this.off.has(name)) this.off.delete(name);
          else this.off.add(name);
          this.updateLayers();
        } else if (surface.contains(target)) {
          const rect = surface.querySelector('svg')!.getBoundingClientRect();
          if (e.detail && rect.width && rect.height) this.cursor = pointAt(this.map!, (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
          this.cursor ??= this.center();
          this.highlight();
          this.navigate(this.cursor);
        }
      },
      { signal },
    );
    surface.addEventListener(
      'keydown',
      (e) => {
        if (!e.key.startsWith('Arrow')) return;
        e.stopPropagation();
        e.preventDefault();
        const { width, height } = this.map!;
        const { x, y } = this.cursor ?? this.center();
        this.cursor = {
          x: Math.max(0, Math.min(width - 1, x + Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'))),
          y: Math.max(0, Math.min(height - 1, y + Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp'))),
        };
        this.highlight();
      },
      { signal },
    );
    this.updateLayers();
    v.viewport.addEventListener('scroll', this.frame, { passive: true, signal });
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(this.frame);
      observer.observe(v.board);
      observer.observe(v.viewport);
      signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    }
    this.frame();
  }

  private updateLayers() {
    for (const name of layerNames) {
      const active = !this.off.has(name);
      this.panel!.querySelector(`[data-mini-layer="${name}"]`)!.setAttribute('aria-pressed', String(active));
      this.panel!.querySelector(`[data-mini-group="${name}"]`)!.setAttribute('visibility', active ? 'visible' : 'hidden');
    }
    this.highlight();
  }
  private highlight() {
    const { en } = this.view!,
      p = this.cursor;
    const cursor = this.panel!.querySelector('.mini-cursor')!;
    cursor.setAttribute('visibility', p ? 'visible' : 'hidden');
    if (p) {
      cursor.setAttribute('x', String(p.x * 10));
      cursor.setAttribute('y', String(p.y * 10));
    }
    this.panel!.querySelector('output')!.textContent = p
      ? describe(this.map!.cells[p.y * this.map!.width + p.x]!, en, this.off)
      : en
        ? 'Tap to pan · Arrows + Enter'
        : 'タップで表示位置を移動 · 矢印＋Enter';
  }
  private bounds() {
    const { viewport, board } = this.view!;
    const box = board.getBoundingClientRect(),
      window = viewport.getBoundingClientRect();
    const x = (window.left + viewport.clientLeft - box.left - board.clientLeft) / (board.clientWidth || 1);
    const y = (window.top + viewport.clientTop - box.top - board.clientTop) / (board.clientHeight || 1);
    const width = viewport.clientWidth / (board.clientWidth || 1),
      height = viewport.clientHeight / (board.clientHeight || 1);
    return { x: Math.max(0, x), y: Math.max(0, y), right: Math.min(1, x + width), bottom: Math.min(1, y + height) };
  }
  private center() {
    const { x, y, right, bottom } = this.bounds();
    return pointAt(this.map!, (x + right) / 2, (y + bottom) / 2);
  }
  private frame = () => {
    const frame = this.panel?.querySelector('.mini-viewport');
    if (!frame || !this.map) return;
    const { x, y, right, bottom } = this.bounds();
    const { width, height } = this.map;
    frame.setAttribute('x', String(x * width * 10 + 1));
    frame.setAttribute('y', String(y * height * 10 + 1));
    frame.setAttribute('width', String(Math.max(1, (right - x) * width * 10 - 2)));
    frame.setAttribute('height', String(Math.max(1, (bottom - y) * height * 10 - 2)));
  };
  private navigate(p: Position) {
    const { board, viewport, root } = this.view!;
    const tile = board.querySelector<HTMLElement>(`[data-x="${p.x}"][data-y="${p.y}"]`);
    if (!tile) return;
    const box = tile.getBoundingClientRect(),
      area = viewport.getBoundingClientRect();
    viewport.scrollLeft += box.left + box.width / 2 - area.left - area.width / 2;
    viewport.scrollTop += box.top + box.height / 2 - area.top - area.height / 2;
    const moved = tile.getBoundingClientRect();
    const top = (root.querySelector('.hud-status')?.getBoundingClientRect().bottom ?? 0) + 5;
    const bottom = window.innerHeight - 80;
    if (moved.top < top || moved.bottom > bottom) window.scrollBy({ top: moved.top < top ? moved.top - top : moved.bottom - bottom, behavior: 'instant' });
    this.frame();
  }
}
