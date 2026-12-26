import { expect, it, vi } from 'vitest';
import { fourArmyHumanFinishedFixture } from '../game/fourArmyHuman.fixture';
import { createSmallBattleMap } from '../game/smallBattleMap';
import { fourArmyPostMatch } from './fourArmyPostMatch';

it('rebuilds the entire finished history and does not award combat kills for elimination through HQ loss', async () => {
  const { map, commands } = fourArmyHumanFinishedFixture('army4', true).archive.payload;
  const original = structuredClone({ map, commands });
  const review = await fourArmyPostMatch(map, commands, new AbortController().signal, vi.fn());
  expect(review?.armies.find((a) => a.army === 'army4')).toMatchObject({ captures: 3, kills: 0 });
  const captures = review?.highlights.filter((h) => h.type === 'capture') ?? [];
  expect(captures).toHaveLength(3);
  for (const capture of captures) {
    expect(commands[capture.index - 1]).toMatchObject({ type: 'capture', actor: 'army4' });
    expect(capture.position).toEqual(map.capitals[capture.target!]);
  }
  expect(review?.awards).toContainEqual(expect.objectContaining({ type: 'captures', army: 'army4', id: 'u25', value: 3 }));
  expect({ map, commands }).toEqual(original);
  expect(await fourArmyPostMatch(map, commands.slice(0, -1), new AbortController().signal, vi.fn())).toBeUndefined();
}, 15000);

it('uses the last paid round for a three-army deadline and refuses invalid or cancelled histories', async () => {
  const made = createSmallBattleMap(3, 1521, undefined, 'short', { version: 1, tactics: true });
  if (!made.ok) throw Error(made.error);
  const map = made.value;
  const commands = Array.from({ length: 60 }, (_, i) => ({ type: 'endTurn' as const, actor: map.order[i % 3]! }));
  const controller = new AbortController();
  const review = await fourArmyPostMatch(map, commands, controller.signal, vi.fn());
  expect(review?.trend.at(-1)).toMatchObject({ round: 20, index: 60 });
  expect(review?.armies.map((a) => a.income)).toEqual([60000, 60000, 60000]);
  expect(await fourArmyPostMatch(map, [commands[1]!], controller.signal, vi.fn())).toBeUndefined();
  const clock = vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(100);
  try {
    expect(await fourArmyPostMatch(map, commands, controller.signal, () => controller.abort())).toBeUndefined();
    expect(controller.signal.aborted).toBe(true);
    expect(await fourArmyPostMatch(map, commands, controller.signal, vi.fn())).toBeUndefined();
  } finally {
    clock.mockRestore();
  }
});
