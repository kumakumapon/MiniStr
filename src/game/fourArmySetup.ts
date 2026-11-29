import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import type { Position } from './types';

export interface FourArmyStartZone extends Position {
  width: number;
  height: number;
}
export interface FourArmySetup {
  version: 1 | 2;
  unitLimitPerArmy: number;
  startZones: Record<FourArmyId, FourArmyStartZone>;
}
export const FOUR_ARMY_SETUP_LIMITS = {
  1: { compact: 8, wide: 16, hegemon: 10, alliance: 6 },
  2: { compact: 12, wide: 24, hegemon: 15, alliance: 9 },
} as const;

export function fourArmySetupLimit(version: FourArmySetup['version'], width: number, source?: string): number {
  const limits = FOUR_ARMY_SETUP_LIMITS[version];
  return source === 'encirclement' ? limits.hegemon : width === 32 ? limits.wide : limits.compact;
}

/** Setup 2 is for three or four armies on expanded battlefields and the original 32×32 map. */
export function validExpandedUnitLimit(limit: unknown, board: { width: number; height: number }, armyCount: number, source?: string): boolean {
  return armyCount >= 3 && (source !== undefined || (board.width === 32 && board.height === 32)) && limit === fourArmySetupLimit(2, board.width, source);
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: Record<string, unknown>, names: readonly string[]) => Object.keys(v).length === names.length && names.every((k) => Object.hasOwn(v, k));
const integer = (v: unknown, min: number, max: number): v is number => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;
export const inFourArmyStartZone = (p: Position, z: FourArmyStartZone): boolean => p.x >= z.x && p.y >= z.y && p.x < z.x + z.width && p.y < z.y + z.height;

/** Immutable starting zones and production limits. The rules count embarked units in every version. */
export function isFourArmySetup(
  v: unknown,
  board: { width: number; height: number },
  capitals: Record<FourArmyId, Position>,
  participants: readonly FourArmyId[] = FOUR_ARMY_IDS,
  source?: string,
): v is FourArmySetup {
  if (!record(v) || !keys(v, ['version', 'unitLimitPerArmy', 'startZones'])) return false;
  if (v.version === 1 ? !integer(v.unitLimitPerArmy, 4, 32) : v.version !== 2 || !validExpandedUnitLimit(v.unitLimitPerArmy, board, participants.length, source)) return false;
  const zones = v.startZones;
  if (!record(zones) || !keys(zones, participants)) return false;
  if (
    !participants.every((a) => {
      const z = zones[a];
      return (
        record(z) &&
        keys(z, ['x', 'y', 'width', 'height']) &&
        integer(z.x, 0, 31) &&
        integer(z.y, 0, 31) &&
        integer(z.width, 1, 32) &&
        integer(z.height, 1, 32) &&
        z.x + z.width <= board.width &&
        z.y + z.height <= board.height &&
        inFourArmyStartZone(capitals[a], z as unknown as FourArmyStartZone)
      );
    })
  )
    return false;
  const rectangles = participants.map((a) => zones[a] as unknown as FourArmyStartZone);
  return rectangles.every((a, i) => rectangles.slice(i + 1).every((b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y));
}
