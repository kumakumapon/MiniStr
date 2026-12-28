import { expect, it } from 'vitest';
import { MatchPlans } from './matchPlans';
import { PlanEditor } from './fieldPlanView';
import { ArmyOrganizer } from './armyOrganizerView';
import { ArmyNotes } from './armyOrganizer';
import type { ArmyPlanRecord } from '../game/planRecord';

it('round-trips separate armies, detaches mutable notes and never copies annotations to a rematch', () => {
  const board = { board: { width: 6, height: 6 }, units: [{ id: 'u', owner: 'west' }] };
  const west: ArmyPlanRecord = {
    army: 'west',
    pins: [],
    routes: [],
    names: [['u', 'Escort']],
    favorites: ['u'],
    queue: [{ factory: { x: 1, y: 1 }, kind: 'infantry', due: 2 }],
    goals: [
      { title: 'Bridge', done: true },
      { title: 'Hill', done: false, at: { x: 0, y: 1 } },
    ],
    hidden: false,
    groups: [{ name: 'Guard', members: ['u'] }],
    destinations: [['u', { x: 3, y: 0 }]],
  };
  const east: ArmyPlanRecord = { army: 'east', pins: [{ kind: 'attack', at: { x: 0, y: 0 } }], routes: [[{ x: 1, y: 0 }]], names: [], hidden: true, groups: [], destinations: [] };
  const editor = new PlanEditor();
  const organizer = new ArmyOrganizer();
  const store = new MatchPlans(editor, organizer);
  const match = {};
  store.restore(match);
  expect(store.save(match, board)).toEqual([]);
  store.restore(match, [west, east]);
  const restored = store.save(match, board);
  expect(restored).toEqual([west, east]);
  organizer.matches.get(match)!.get('west')!.groups.list[0]!.members.length = 0;
  editor.matches.get(match)!.get('east')!.ink.pins.length = 0;
  expect(restored).toEqual([west, east]);
  expect(store.save(match, board)[0]?.groups).toEqual([]);
  expect(store.save({}, board)).toEqual([]);
  const notes = new ArmyNotes();
  notes.names.set('u', 'Scout');
  const another = {};
  organizer.matches.set(another, new Map([['west', notes]]));
  expect(store.save(another, board)).toMatchObject([{ names: [['u', 'Scout']], hidden: false, pins: [] }]);
});
