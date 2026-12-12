import { loadMusicSettings, saveMusicSettings, type MusicSettings } from '../game/musicSettings';
import type { StorageLike } from '../game/session';

/** Both screens share one arrangement, even if browser storage is blocked.
 * Multiplayer keeps its own track choices and volume in FourArmyPreferences. */
export class MusicPreferences {
  current: MusicSettings;

  constructor(private storage: StorageLike) {
    this.current = loadMusicSettings(storage);
  }

  reload(): void {
    this.current = loadMusicSettings(this.storage);
  }

  update(change: Partial<MusicSettings>): boolean {
    this.current = { ...this.current, ...change };
    return saveMusicSettings(this.storage, this.current);
  }
}
