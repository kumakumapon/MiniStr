import { fourArmyControllers, fourArmyHumanArmies, type FourArmyControllers } from './fourArmyControl';
import { waitingFourArmyReservations } from './fourArmyMobilization';
import { parseBoundedJson } from './jsonBoundary';
import type { FourArmySpectatorSave } from './fourArmySpectatorSave';

export const FOUR_ARMY_SAVE_KEYS = ['ministr.fourArmy.save.1', 'ministr.fourArmy.save.2'] as const;
export const FOUR_ARMY_AUTO_SAVE_KEY = 'ministr.fourArmy.autosave';
export const FOUR_RESEARCH_KEY = 'ministr.fourArmy.research';
export const FOUR_RESEARCH_FORMAT = 'ministr-four-army-research';
export const FOUR_ARMY_FILE_BYTES = 8_000_000;
export const isFourArmySaveKey = (key: string): boolean => key === FOUR_ARMY_AUTO_SAVE_KEY || FOUR_ARMY_SAVE_KEYS.some((k) => k === key);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A label is not proof that a slot can be resumed. Corrupt originals stay untouched. */
export function fourArmySlotName(text: string | null): string | undefined {
  if (text === null) return;
  const v = parseBoundedJson(text, FOUR_ARMY_FILE_BYTES, 1_000_000);
  return v.ok &&
    record(v.value) &&
    (v.value.format === 'ministr-four-army-spectator' || v.value.format === 'ministr-four-army-match' || v.value.format === 'ministr-four-army-configurable') &&
    typeof v.value.name === 'string' &&
    v.value.name.length <= 40
    ? v.value.name
    : undefined;
}

/** Old records keep their original controller allocation; new files must carry all four. */
export function savedFourArmyControllers(save: FourArmySpectatorSave): FourArmyControllers {
  return save.format === 'ministr-four-army-configurable'
    ? structuredClone(save.controllers)
    : fourArmyControllers(save.format === 'ministr-four-army-match' ? [save.humanArmy] : []);
}
export function canReplayFourArmySave(saved: FourArmySpectatorSave): boolean {
  const { state } = saved.archive.payload;
  if (state.outcome.type !== 'ongoing') return true;
  if (
    saved.format === 'ministr-four-army-configurable' &&
    (saved.schemaVersion === 6 || saved.schemaVersion === 7 || saved.schemaVersion === 8) &&
    saved.controlHistory.events.length > 0
  )
    return false;
  const humans = fourArmyHumanArmies(savedFourArmyControllers(saved));
  if (humans.length <= 1) return true;
  const waiting = waitingFourArmyReservations(state);
  return !humans.some((army) => state.alive.includes(army) || waiting.includes(army));
}
