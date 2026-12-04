import { COMMAND_SPEEDS, type CommandSpeed } from './commandScheduler';
import { getLocale } from './locale';

/** Title and in-game selectors share one set of CPU pacing options. */
export function renderCpuSpeedControl(speed: CommandSpeed, id: 'cpu-speed' | 'title-cpu-speed' | 'briefing-cpu-speed' | 'four-setup-cpu-speed', disabled = false): string {
  const english = getLocale() === 'en';
  const starting = id === 'briefing-cpu-speed' || id === 'four-setup-cpu-speed';
  const label = starting ? (english ? 'CPU action speed' : 'CPUの行動速度') : english ? 'CPU speed' : 'CPU速度';
  return `<label class="map-picker cpu-speed-control">${label}<select id="${id}" aria-label="${english ? 'CPU action speed' : 'CPUの行動速度を選択'}" ${disabled ? 'disabled' : ''}>${COMMAND_SPEEDS.map((value) => `<option value="${value}" ${value === speed ? 'selected' : ''}>${value}${starting ? '×' : 'x'}</option>`).join('')}</select></label>`;
}
