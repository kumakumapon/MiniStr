import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../ai/fourArmyCpu.fixture';
import { createFourArmyState, replayFourArmyCommands } from '../game/fourArmyEngine';
import { FourArmyCpuSession } from './fourArmyCpuSession';
import { BatchWait, type ReadyUnit } from './batchWait';

it('combines a rectangle in either direction with a unit type and never includes a half-selected area', () => {
  const units: ReadyUnit[] = [
    { id: 'a', label: 'A', kind: 'infantry', position: { x: 0, y: 0 } },
    { id: 'b', label: 'B', kind: 'tank', position: { x: 1, y: 0 } },
    { id: 'c', label: 'C', kind: 'infantry', position: { x: 1, y: 2 } },
  ];
  const batch = new BatchWait(units);
  expect(batch.selected).toEqual(units);
  batch.tap({ x: 1, y: 1 });
  expect(batch.selected).toEqual([]);
  expect(
    batch.render(
      false,
      () => undefined,
      () => {},
    ),
  ).toContain('対角のマス');
  batch.tap({ x: 0, y: 0 });
  expect(batch.selected).toEqual(units.slice(0, 2));
  batch.filter('infantry');
  expect(batch.selected).toEqual([units[0]]);
  expect(
    batch.render(
      true,
      () => '<img>',
      () => {},
    ),
  ).toContain('&lt;img&gt;');
  batch.tap({ x: 1, y: 2 });
  batch.tap({ x: 1, y: 2 });
  expect(batch.selected).toEqual([units[2]]);
  batch.allTiles();
  expect(batch.selected).toEqual([units[0], units[2]]);
  batch.filter('');
  expect(batch.selected).toEqual(units);
});

it('checks all orders before committing, rejects enemy, repeated and spent units, and replays ordinary waits', () => {
  const map = fourCpuMap();
  map.units.push(fourCpuUnit('extra', 'army1', { x: 2, y: 2 }));
  const start = createFourArmyState(map);
  if (!start.ok) throw Error(start.error);
  const session = new FourArmyCpuSession(
    start.value,
    () => {
      throw Error('no CPU');
    },
    undefined,
    undefined,
    'army1',
  );
  for (const ids of [[], ['u1', 'u2'], ['u1', 'u1'], ['extra', '?']]) {
    expect(session.submitWaits('army1', ids)).toBeUndefined();
    expect(session.commandCount).toBe(0);
    expect(session.state).toEqual(start.value);
  }
  expect(session.submitWaits('army2', ['u2'])).toBeUndefined();
  expect(session.submitWaits('army1', ['u1', 'extra'])).toHaveLength(2);
  expect(session.submitWaits('army1', ['u1'])).toBeUndefined();
  expect(session.commands.map((c) => c.type)).toEqual(['wait', 'wait']);
  const states = [...replayFourArmyCommands(start.value, session.commands)];
  expect(states.at(-1)).toEqual(session.state);
  expect(session.state.round).toEqual(start.value.round);
  session.stop();
  expect(session.submitWaits('army1', ['u1'])).toBeUndefined();
});
