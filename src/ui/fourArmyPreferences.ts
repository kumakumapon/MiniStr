import { loadActionSceneSettings, saveActionSceneSetting } from '../game/actionSceneSettings';
import { loadBattleSceneSettings, saveBattleSceneSetting } from '../game/battleSceneSettings';
import { loadFourArmyMusic, saveFourArmyMusic, type FourArmyMusicSettings } from '../game/musicSettings';
import type { StorageLike } from '../game/session';

/** Share pending tab-only edits between the title and the lazy-loaded match screen. */
export class FourArmyPreferences {
  music: FourArmyMusicSettings;
  battleScenes: boolean;
  actionScenes: boolean;
  private persisted = { music: true, battleScenes: true, actionScenes: true };
  constructor(private storage: StorageLike) {
    this.music = loadFourArmyMusic(storage);
    this.battleScenes = loadBattleSceneSettings(storage).multiArmy;
    this.actionScenes = loadActionSceneSettings(storage).multiArmy;
  }
  refresh(restored = false): void {
    if (restored) this.persisted = { music: true, battleScenes: true, actionScenes: true };
    if (this.persisted.music) this.music = loadFourArmyMusic(this.storage);
    if (this.persisted.battleScenes) this.battleScenes = loadBattleSceneSettings(this.storage).multiArmy;
    if (this.persisted.actionScenes) this.actionScenes = loadActionSceneSettings(this.storage).multiArmy;
  }
  setMusic(settings: FourArmyMusicSettings): boolean {
    this.music = settings;
    this.persisted.music = saveFourArmyMusic(this.storage, settings);
    return this.persisted.music;
  }
  setScene(key: 'battleScenes' | 'actionScenes', enabled: boolean): boolean {
    this[key] = enabled;
    const save = key === 'battleScenes' ? saveBattleSceneSetting : saveActionSceneSetting;
    this.persisted[key] = save(this.storage, 'multiArmy', enabled);
    return this.persisted[key];
  }
}
