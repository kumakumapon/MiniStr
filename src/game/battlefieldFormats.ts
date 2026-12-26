import { authoredArmyCounts, authoredFourSources, isAuthoredFourSource } from './asymmetricFourSites';
import { isAsymmetricSource, isFixedFourArmySource, type AsymmetricSource } from './asymmetricBattlefield';

/** Shared by the match picker, personal records and backup validation. */
export type ArmyCount = 2 | 3 | 4;
export type MultiplayerMap = 'compact' | 'outpost' | 'strait' | 'frontier' | 'wide' | AsymmetricSource;

const independentMaps = ['strait', 'frontier', 'wide', 'crown', 'encirclement'] as const;
export const multiplayerOnlyMaps = [...independentMaps, ...authoredFourSources.filter((source) => source !== 'outpost-assault')] as const;
export const multiplayerMaps = ['compact', 'outpost', 'canyon', 'marsh', 'river', 'tundra', ...independentMaps, ...authoredFourSources] as const;

export function armyCountOptions(map: MultiplayerMap): readonly ArmyCount[] {
  return isAuthoredFourSource(map)
    ? authoredArmyCounts(map)
    : map === 'wide' || isFixedFourArmySource(map)
      ? [4]
      : map === 'tundra'
        ? [3]
        : isAsymmetricSource(map)
          ? [3, 4]
          : [2, 3, 4];
}
