import { getLocale } from './locale';
import type { BattleSceneMode } from '../game/battleSceneSettings';
export { BATTLE_SCENE_SETTINGS_KEY, loadBattleSceneSettings, saveBattleSceneSetting } from '../game/battleSceneSettings';
export function renderBattleSceneSetting(mode: BattleSceneMode, enabled: boolean, surface?: 'title' | 'overlay'): string {
  const id = `battle-scenes-${mode}${surface ? '-' + surface : ''}`;
  const titleLabel =
    getLocale() === 'en' ? `Show ${mode === 'twoArmy' ? 'two-army' : 'multiplayer'} battle scenes` : `${mode === 'twoArmy' ? '2軍' : '複数軍'}のバトルシーンを表示`;
  return `<label class="battle-scene-setting"><input id="${id}" data-battle-scenes="${mode}" type="checkbox" ${enabled ? 'checked' : ''}>${surface === 'title' ? titleLabel : getLocale() === 'en' ? 'Show battle scenes' : 'バトルシーンを表示'}</label>`;
}
