import { renderArrangementSelect } from './musicControls';
import type { FourArmyMusicSettings, MusicArrangement } from '../game/musicSettings';
import { FOUR_ARMY_IDS, type FourArmyId } from '../game/fourArmyFoundation';
import { FIELD_TRACKS, FIELD_TRACK_LABELS, type FieldTrack, type MusicSettings } from './music';
import { getLocale, translateText } from './locale';
import { escapeHtml } from './strings';

const trackFor = (value: unknown) => FIELD_TRACKS.find((track) => track === value);

export function fourArmyMusicPlayback(settings: FourArmyMusicSettings, actor: FourArmyId | undefined, arrangement: MusicArrangement): MusicSettings {
  const fieldTrack = settings.armyTracks && actor ? settings.tracks[actor] : settings.fieldTrack;
  return { arrangement, muted: settings.muted, volume: settings.volume, fieldTrack, armyTracks: false, blueFieldTrack: fieldTrack };
}

export function editFourArmyMusic(settings: FourArmyMusicSettings, input: HTMLInputElement | HTMLSelectElement): FourArmyMusicSettings | undefined {
  const control = input.dataset.fourMusic;
  if (input instanceof HTMLInputElement) {
    if (control === 'on') return { ...settings, muted: !input.checked };
    if (control === 'by-army') return { ...settings, armyTracks: input.checked };
    if (control === 'volume') {
      const volume = input.valueAsNumber / 100;
      if (Number.isFinite(volume) && volume >= 0 && volume <= 1) return { ...settings, volume };
    }
  }
  const track = trackFor(input.value);
  if (!track) return;
  if (control === 'shared') return { ...settings, fieldTrack: track };
  const army = FOUR_ARMY_IDS.find((id) => control === id);
  if (army) return { ...settings, tracks: { ...settings.tracks, [army]: track } };
}

export function renderFourArmyMusic(settings: FourArmyMusicSettings, open: boolean, prefix = 'four-music', arrangement?: MusicArrangement): string {
  const en = getLocale() === 'en';
  const trackOptions = (track: FieldTrack) =>
    FIELD_TRACKS.map((id) => `<option value="${id}" ${track === id ? 'selected' : ''}>${escapeHtml(translateText(FIELD_TRACK_LABELS[id]))}</option>`).join('');
  return `<details id="${prefix}-settings" class="four-music-settings" ${open ? 'open' : ''}>
    <summary>${en ? 'BGM settings' : 'BGM設定'}</summary>
    <div class="four-music-controls">
      <label><input id="${prefix}-on" type="checkbox" data-four-music="on" ${settings.muted ? '' : 'checked'}> BGM</label>
      <label>${en ? 'BGM volume' : 'BGM音量'} <input id="${prefix}-volume" type="range" min="0" max="100" data-four-music="volume" value="${Math.round(settings.volume * 100)}"></label>
      ${renderArrangementSelect(prefix, arrangement)}
      <label><input id="${prefix}-by-army" type="checkbox" data-four-music="by-army" ${settings.armyTracks ? 'checked' : ''}> ${en ? 'Switch by army turn' : '手番で曲を切り替える'}</label>
      <label>${en ? 'Shared track' : '共通曲'} <select id="${prefix}-shared" data-four-music="shared">${trackOptions(settings.fieldTrack)}</select></label>
      ${FOUR_ARMY_IDS.map((army, i) => `<label>${en ? `Army ${i + 1} track` : `第${i + 1}軍の曲`} <select id="${prefix}-${army}" data-four-music="${army}" data-four-music-army ${settings.armyTracks ? '' : 'disabled'}>${trackOptions(settings.tracks[army])}</select></label>`).join('')}
      <p id="${prefix}-status" role="status"></p>
    </div>
  </details>`;
}
