import { getLocale } from './locale';
import { escapeHtml } from './strings';
import type { TerrainKind } from '../game/types';

interface BriefingShell {
  mapName: string;
  variants?: string;
  preview: string;
  overview: string;
  settings?: string;
  actions: string;
  describedBy?: string;
  favorite?: boolean;
}

/** Both match controllers supply trusted sections and keep ownership of their setup state. */
export function renderBriefingShell({ mapName, variants, preview, overview, settings, actions, describedBy, favorite }: BriefingShell): string {
  return `<div class="briefing-overlay" role="dialog" aria-modal="true" aria-labelledby="briefing-title"${describedBy ? ` aria-describedby="${escapeHtml(describedBy)}"` : ''}>
    <section class="briefing-card">
      <div class="briefing-content">
        <h2 id="briefing-title" tabindex="-1" data-user-content>${escapeHtml(mapName)}</h2>
        ${variants ?? ''}
        <div class="briefing-columns">${preview}<div class="briefing-overview">${overview}</div></div>
        ${settings ?? ''}
        ${favorite ? `<div class="match-preset-action"><button type="button" id="save-match-preset" class="save-action"><span aria-hidden="true">☆</span> ${getLocale() === 'en' ? 'Save to favorites' : 'お気に入りに保存'}</button><span role="status"></span></div>` : ''}
      </div>
      <footer class="briefing-actions">${actions}</footer>
    </section></div>`;
}

function zoomLabel(zoomed: boolean): string {
  return getLocale() === 'en' ? (zoomed ? 'Fit map' : 'Enlarge map') : zoomed ? '全体を表示' : '地図を拡大';
}

export function renderBriefingPreview(content: string, zoomed: boolean): string {
  return `<section class="briefing-preview" data-zoomed="${zoomed}">
    <div class="briefing-preview-heading"><h3>${getLocale() === 'en' ? 'Battlefield map' : '戦域図'}</h3>
      <button type="button" class="save-action" data-briefing-zoom aria-pressed="${zoomed}">${zoomLabel(zoomed)}</button></div>
    ${content}</section>`;
}

export function briefingWaterLegend(terrain: readonly (readonly { kind: TerrainKind }[])[], bridges = 0): string {
  const en = getLocale() === 'en';
  const water = terrain.some((row) => row.some((tile) => tile.kind === 'sea'));
  return `${water ? `<span><i class="briefing-water-key" aria-hidden="true"></i>${en ? 'Water' : '水域'}</span>` : ''}${bridges ? `<span>${en ? `Bridges ×${bridges}` : `橋 ×${bridges}`}</span>` : ''}`;
}

export function toggleBriefingPreview(button: HTMLButtonElement): void {
  const preview = button.closest<HTMLElement>('.briefing-preview');
  if (!preview) return;
  const zoomed = preview.dataset.zoomed !== 'true';
  preview.dataset.zoomed = String(zoomed);
  button.setAttribute('aria-pressed', String(zoomed));
  button.textContent = zoomLabel(zoomed);
}
