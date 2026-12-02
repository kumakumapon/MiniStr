import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { FOUR_ARMY_IDS } from '../game/fourArmyFoundation';
import { battlefieldTheme } from './startingSites';
import { createLatestFourArmyMap32 } from '../game/fourArmyMap32';
import type { MultiplayerMap } from './matchVariants';
import { isFixedFourArmySource } from '../game/asymmetricBattlefield';
import { renderMapPreview } from './mapPreview';
import { latestFourArmySetup } from '../game/fourArmySetup';

const multiplayerPreviews = new Map<string, string>();
export function multiplayerPreview(map: MultiplayerMap, count: 2 | 3 | 4): string {
  const key = map + ':' + count;
  const cached = multiplayerPreviews.get(key);
  if (cached !== undefined) return cached;
  const source = map === 'compact' ? 'skirmish' : map;
  const made =
    source === 'wide'
      ? createLatestFourArmyMap32()
      : createExpandedBattleMap({
          sourceMapId: source,
          participants: FOUR_ARMY_IDS.slice(0, count),
          layoutVersion: latestExpandedBattleLayout(source, count),
          setupVersion: latestFourArmySetup(source, count),
        });
  if (!made.ok) return '';
  const { board, units, bridges } = made.value;
  const preview = renderMapPreview(
    board,
    isFixedFourArmySource(map) ? [] : units.flatMap((unit) => (unit.position ? [{ ...unit.position, owner: unit.owner }] : [])),
    battlefieldTheme(map),
    true,
    bridges,
  );
  multiplayerPreviews.set(key, preview);
  return preview;
}
