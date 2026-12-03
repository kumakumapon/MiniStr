import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import type { Position, UnitKind } from './types';

export interface FourArmyStartZone extends Position {
  width: number;
  height: number;
}
export interface FourArmySetup {
  version: 1 | 2 | 3 | 4;
  unitLimitPerArmy: number;
  startZones: Record<FourArmyId, FourArmyStartZone>;
}
export const FOUR_ARMY_SETUP_LIMITS = {
  1: { compact: 8, wide: 16, hegemon: 10, alliance: 6 },
  2: { compact: 12, wide: 24, hegemon: 15, alliance: 9 },
  3: { compact: 12, wide: 24, hegemon: 15, alliance: 9 },
  4: { compact: 12, wide: 28, hegemon: 15, alliance: 9 },
} as const;

export function openingReinforcements(source: string | undefined): readonly [UnitKind, UnitKind] | undefined {
  if (source === 'skirmish') return ['recon', 'infantry'];
  if (source === 'frontier') return ['apc', 'infantry'];
}

export function latestFourArmySetup(source: string, armyCount: number): FourArmySetup['version'] {
  if (armyCount < 3) return 1;
  if (source === 'frontier' && armyCount === 4) return 4;
  return openingReinforcements(source) ? 3 : 2;
}

export function fourArmySetupLimit(version: FourArmySetup['version'], width: number, source?: string): number {
  const limits = FOUR_ARMY_SETUP_LIMITS[version];
  return source === 'encirclement' ? limits.hegemon : width === 32 ? limits.wide : limits.compact;
}

/** Setup 3 adds opening units. Setup 4 retains that opening and raises the four-player frontier limit. */
export function validExpandedUnitLimit(
  limit: unknown,
  board: { width: number; height: number },
  armyCount: number,
  source?: string,
  version: Exclude<FourArmySetup['version'], 1> = 2,
): boolean {
  if (version === 4) return source === 'frontier' && armyCount === 4 && board.width === 32 && board.height === 32 && limit === FOUR_ARMY_SETUP_LIMITS[4].wide;
  if (armyCount < 3 || (version === 3 ? !openingReinforcements(source) : source === undefined && (board.width !== 32 || board.height !== 32))) return false;
  return limit === fourArmySetupLimit(version, board.width, source);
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
  if (
    v.version === 1
      ? !integer(v.unitLimitPerArmy, 4, 32)
      : (v.version !== 2 && v.version !== 3 && v.version !== 4) || !validExpandedUnitLimit(v.unitLimitPerArmy, board, participants.length, source, v.version)
  )
    return false;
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
