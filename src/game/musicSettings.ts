import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import type { StorageLike } from './session';
import { parseBoundedJson } from './jsonBoundary';

export const FIELD_TRACKS = ['march', 'dawn', 'drive', 'wasteland', 'mist', 'rock-red', 'rock-blue', 'night-patrol', 'wave-signal'] as const;
export type FieldTrack = (typeof FIELD_TRACKS)[number];

export const MUSIC_ARRANGEMENTS = ['original', 'arrange1', 'rock', 'marching'] as const;
export type MusicArrangement = (typeof MUSIC_ARRANGEMENTS)[number];
export const isMusicArrangement = (value: unknown): value is MusicArrangement => MUSIC_ARRANGEMENTS.some((id) => id === value);

export interface MusicSettings {
  /** Shared by all armies, including multiplayer and the battle cue. */
  arrangement: MusicArrangement;
  muted: boolean;
  volume: number;
  fieldTrack: FieldTrack;
  armyTracks: boolean;
  blueFieldTrack: FieldTrack;
}

export const MUSIC_SETTINGS_KEY = 'ministr.music.settings';
export const defaultMusicSettings: MusicSettings = { arrangement: 'original', muted: false, volume: 0.28, fieldTrack: 'march', armyTracks: true, blueFieldTrack: 'rock-blue' };

const isFieldTrack = (value: unknown): value is FieldTrack => FIELD_TRACKS.some((track) => track === value);

function isMusicSettings(value: unknown): value is MusicSettings {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<MusicSettings>;
  return (
    typeof candidate.muted === 'boolean' &&
    typeof candidate.volume === 'number' &&
    Number.isFinite(candidate.volume) &&
    candidate.volume >= 0 &&
    candidate.volume <= 1 &&
    isMusicArrangement(candidate.arrangement) &&
    isFieldTrack(candidate.fieldTrack) &&
    typeof candidate.armyTracks === 'boolean' &&
    isFieldTrack(candidate.blueFieldTrack)
  );
}

export function loadMusicSettings(storage: StorageLike): MusicSettings {
  try {
    const raw = storage.getItem(MUSIC_SETTINGS_KEY);
    return raw === null ? { ...defaultMusicSettings } : (parseMusicSettings(raw) ?? { ...defaultMusicSettings });
  } catch {
    return { ...defaultMusicSettings };
  }
}

export function parseMusicSettings(raw: string): MusicSettings | undefined {
  try {
    const bounded = parseBoundedJson(raw, 1000);
    if (!bounded.ok) return undefined;
    const parsed: unknown = bounded.value;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
    // Legacy settings always contained volume and mute. Only newer fields
    // can be absent. Explicit invalid values still fail backup validation.
    const { arrangement, fieldTrack, armyTracks, blueFieldTrack } = defaultMusicSettings;
    const candidate: Record<string, unknown> = { arrangement, fieldTrack, armyTracks, blueFieldTrack, ...parsed };
    // Preserve the fourth selection in earlier preferences and restored backups.
    if (candidate.arrangement === 'orchestra') candidate.arrangement = 'marching';
    return isMusicSettings(candidate)
      ? {
          arrangement: candidate.arrangement,
          muted: candidate.muted,
          volume: candidate.volume,
          fieldTrack: candidate.fieldTrack,
          armyTracks: candidate.armyTracks,
          blueFieldTrack: candidate.blueFieldTrack,
        }
      : undefined;
  } catch {
    return undefined;
  }
}

export function saveMusicSettings(storage: StorageLike, settings: MusicSettings): boolean {
  if (!isMusicSettings(settings)) return false;
  try {
    storage.setItem(MUSIC_SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export const FOUR_ARMY_MUSIC_KEY = 'ministr.fourArmy.music';

export interface FourArmyMusicSettings {
  muted: boolean;
  volume: number;
  fieldTrack: FieldTrack;
  armyTracks: boolean;
  tracks: Record<FourArmyId, FieldTrack>;
}

function isFourArmyMusicSettings(value: unknown): value is FourArmyMusicSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 5) return false;
  const settings = value as Partial<FourArmyMusicSettings>;
  return (
    typeof settings.muted === 'boolean' &&
    typeof settings.volume === 'number' &&
    Number.isFinite(settings.volume) &&
    settings.volume >= 0 &&
    settings.volume <= 1 &&
    isFieldTrack(settings.fieldTrack) &&
    typeof settings.armyTracks === 'boolean' &&
    !!settings.tracks &&
    typeof settings.tracks === 'object' &&
    Object.keys(settings.tracks).length === FOUR_ARMY_IDS.length &&
    FOUR_ARMY_IDS.every((army) => isFieldTrack(settings.tracks![army]))
  );
}

export function parseFourArmyMusic(raw: string): FourArmyMusicSettings | undefined {
  const parsed = parseBoundedJson(raw, 1000);
  return parsed.ok && isFourArmyMusicSettings(parsed.value) ? parsed.value : undefined;
}

export function loadFourArmyMusic(storage: StorageLike): FourArmyMusicSettings {
  try {
    const raw = storage.getItem(FOUR_ARMY_MUSIC_KEY);
    const result = raw ? parseFourArmyMusic(raw) : undefined;
    if (result) return result;
  } catch {
    // A blocked browser store still permits per-tab playback.
  }
  const original = loadMusicSettings(storage);
  return {
    muted: original.muted,
    volume: original.volume,
    fieldTrack: original.fieldTrack,
    armyTracks: false,
    tracks: { army1: 'rock-red', army2: 'rock-blue', army3: 'drive', army4: 'dawn' },
  };
}

export function saveFourArmyMusic(storage: StorageLike, settings: FourArmyMusicSettings): boolean {
  if (!isFourArmyMusicSettings(settings)) return false;
  try {
    storage.setItem(FOUR_ARMY_MUSIC_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
