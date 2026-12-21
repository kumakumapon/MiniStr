import { it, expect } from 'vitest';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { createFourArmyState } from '../src/game/fourArmyEngine';
import { labelSites, rotateOrder } from './cpu-seats';
import { threeArmyControl, threeControls } from './cpu-field-controls';

it('keeps physical order independent from army labels', () => {
  const sites = labelSites(['a', 'b', 'c'], '312');
  expect(rotateOrder(sites, true, 1)).toEqual(['a', 'c', 'b']);
  for (const bad of ['112', '124', '13', '1x3']) expect(() => labelSites(sites, bad)).toThrow();
});
it.each(threeControls)('applies %s only to a copy of the three-army layout', (mode) => {
  const participants = ['army1', 'army2', 'army3'] as const;
  const result = createExpandedBattleMap({
    participants: [...participants],
    order: [...participants],
    siteArmies: [...participants],
    sourceMapId: 'marsh',
    seed: 932417,
    layoutVersion: 22,
    setupVersion: 2,
    ending: 'standard',
    rules: { version: 2, tactics: true },
  });
  if (!result.ok) throw Error(result.error);
  const map = result.value,
    before = structuredClone(map);
  const changed = threeArmyControl(map, mode);
  expect(map).toEqual(before);
  expect(createFourArmyState(changed).ok).toBe(true);
  expect(changed.players).toEqual(before.players);
  if (mode === 'mirror') expect(threeArmyControl(changed, mode)).toEqual(before);
  if (mode === 'formation') expect(changed.units.filter((u, i) => u.position?.x !== map.units[i]?.position?.x || u.position?.y !== map.units[i]?.position?.y)).toHaveLength(2);
  if (mode === 'south') {
    const { x, y } = map.capitals.army3;
    expect(changed.board.terrain[y + 1]![x]).toEqual(map.board.terrain[y - 1]![x]);
  }
});
