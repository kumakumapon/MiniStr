import { BOARD_ZOOM_LEVELS, boardZoomPercent, parseBoardZoomIndex } from './boardZoom';
import type { CommandSpeed } from './commandScheduler';
import { renderCpuSpeedControl } from './cpuSpeed';
import { getLocale } from './locale';

export interface MatchPresentation {
  speed: CommandSpeed;
  zoom: 'auto' | number;
}

export function parseMatchZoom(value: string): MatchPresentation['zoom'] | undefined {
  return value === 'auto' ? value : parseBoardZoomIndex(value);
}

export function renderMatchZoomControl(zoom: MatchPresentation['zoom'], id: 'title-board-zoom' | 'briefing-board-zoom' | 'four-setup-board-zoom'): string {
  const en = getLocale() === 'en';
  const label = id === 'title-board-zoom' ? (en ? 'Map display size' : 'マップ表示サイズ') : en ? 'Starting board zoom' : '開始時の盤面倍率';
  const options = BOARD_ZOOM_LEVELS.map((_, index) => `<option value="${boardZoomPercent(index)}" ${zoom === index ? 'selected' : ''}>${boardZoomPercent(index)}%</option>`).join(
    '',
  );
  return `<label class="map-picker board-zoom-control">${label}<select id="${id}" aria-label="${label}"><option value="auto" ${zoom === 'auto' ? 'selected' : ''}>${en ? 'Auto' : '自動'}</option>${options}</select></label>`;
}

export function renderBriefingPresentation(presentation: MatchPresentation, prefix: 'briefing' | 'four-setup'): string {
  const en = getLocale() === 'en';
  return `<fieldset class="briefing-mode briefing-spectator"><legend>${en ? 'Spectator settings' : '観戦設定'}</legend>${renderMatchZoomControl(presentation.zoom, `${prefix}-board-zoom`)}${renderCpuSpeedControl(presentation.speed, `${prefix}-cpu-speed`)}</fieldset>`;
}
