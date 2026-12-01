import { getLocale } from './locale';
import type { ActionSceneMode } from '../game/actionSceneSettings';
export { ACTION_SCENE_SETTINGS_KEY, loadActionSceneSettings, saveActionSceneSetting } from '../game/actionSceneSettings';
export function renderActionSceneSetting(mode: ActionSceneMode, enabled: boolean, surface?: 'title' | 'overlay'): string {
  const id = `action-scenes-${mode}${surface ? '-' + surface : ''}`;
  const titleLabel =
    getLocale() === 'en' ? `Show ${mode === 'twoArmy' ? 'two-army' : 'multiplayer'} capture & supply scenes` : `${mode === 'twoArmy' ? '2軍' : '複数軍'}の占領・補給演出を表示`;
  return `<label class="battle-scene-setting action-scene-setting"><input id="${id}" data-action-scenes="${mode}" type="checkbox" ${enabled ? 'checked' : ''}>${surface === 'title' ? titleLabel : getLocale() === 'en' ? 'Show capture & supply scenes' : '占領・補給演出を表示'}</label>`;
}
