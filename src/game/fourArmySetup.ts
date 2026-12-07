import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { NEW_MATCH_UNIT_CEILING, type Position, type UnitKind } from './types';

export interface FourArmyStartZone extends Position {
  width: number;
  height: number;
}
export interface FourArmySetup {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  unitLimitPerArmy: number;
  startZones: Record<FourArmyId, FourArmyStartZone>;
}
export const FOUR_ARMY_SETUP_LIMITS = {
  1: { compact: 8, wide: 16, hegemon: 10, alliance: 6 },
  2: { compact: 12, wide: 24, hegemon: 15, alliance: 9 },
  3: { compact: 12, wide: 24, hegemon: 15, alliance: 9 },
  4: { compact: 12, wide: 28, hegemon: 15, alliance: 9 },
  5: { compact: 16, wide: 28, hegemon: 15, alliance: 9 },
  6: { compact: 16, wide: 32, hegemon: 15, alliance: 9 },
  7: { compact: 16, wide: 28, hegemon: 15, alliance: 9 },
  8: { compact: 12, wide: 24, hegemon: 15, alliance: 9 },
  9: { compact: 12, wide: 16, hegemon: 10, alliance: 6 },
} as const;

export const REINFORCED_SETUP = 7;
export const COASTAL_AIR_SETUP = 8;
export const OUTPOST_DUEL_CAPACITY_SETUP = 9;
export const FOUR_ARMY_UNIT_CEILING = FOUR_ARMY_IDS.length * NEW_MATCH_UNIT_CEILING;

export const supportsBattlefieldReinforcements = (source: string | undefined): boolean =>
  ['outpost', 'canyon', 'marsh', 'river', 'strait', 'wide', 'wide-homelands'].some((candidate) => candidate === source);
export const supportsCoastalAirSetup = (source: string | undefined): boolean => source === 'strait' || source === 'ocean-alliance';

export function openingReinforcements(source: string | undefined): readonly [UnitKind, UnitKind] | undefined {
  if (source === 'skirmish') return ['recon', 'infantry'];
  if (source === 'frontier') return ['apc', 'infantry'];
}

export function validFourArmySetupVersion(version: unknown): version is FourArmySetup['version'] {
  return typeof version === 'number' && Object.hasOwn(FOUR_ARMY_SETUP_LIMITS, version);
}

export function setupSupportsArmyCount(source: string | undefined, armyCount: number, version: FourArmySetup['version']): boolean {
  if (version === 1) return true;
  if (version === 2) return armyCount >= 3;
  if (version === 3) return armyCount >= 3 && !!openingReinforcements(source);
  if (version === 5) return (source === 'skirmish' && armyCount >= 3) || (source === 'frontier' && armyCount === 3);
  if (version === REINFORCED_SETUP) return armyCount >= 3 && supportsBattlefieldReinforcements(source);
  if (version === COASTAL_AIR_SETUP) return armyCount >= 3 && supportsCoastalAirSetup(source);
  if (version === OUTPOST_DUEL_CAPACITY_SETUP) return source === 'outpost' && armyCount === 2;
  return source === 'frontier' && armyCount === 4;
}

export function latestFourArmySetup(source: string, armyCount: number): FourArmySetup['version'] {
  if (armyCount < 3) return 1;
  if (source === 'frontier' && armyCount === 4) return 4;
  return openingReinforcements(source) ? 5 : 2;
}

export function fourArmySetupLimit(version: FourArmySetup['version'], width: number, source?: string): number {
  const limits = FOUR_ARMY_SETUP_LIMITS[version];
  return Math.min(NEW_MATCH_UNIT_CEILING, source === 'encirclement' ? limits.hegemon : width === 32 ? limits.wide : limits.compact);
}

/** Preserve the limits and maps authorized by the recorded setup version. */
export function validExpandedUnitLimit(
  limit: unknown,
  board: { width: number; height: number },
  armyCount: number,
  source?: string,
  version: FourArmySetup['version'] = 2,
): boolean {
  if (version === 1 || !setupSupportsArmyCount(source, armyCount, version)) return false;
  if ((source === undefined || (source === 'frontier' && version >= 4)) && (board.width !== 32 || board.height !== 32)) return false;
  if (source === 'skirmish' && version === 5 && (board.width !== 18 || board.height !== 14)) return false;
  if (version === OUTPOST_DUEL_CAPACITY_SETUP && (board.width !== 18 || board.height !== 14)) return false;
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
      ? !integer(v.unitLimitPerArmy, 4, NEW_MATCH_UNIT_CEILING)
      : !validFourArmySetupVersion(v.version) || !validExpandedUnitLimit(v.unitLimitPerArmy, board, participants.length, source, v.version)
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
