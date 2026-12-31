import { describe, expect, it } from 'vitest';
import { parseSavedGame, SAVE_SCHEMA_VERSION } from './session';
import { createScenarioInitialState, maps } from './classic';
import { prunePlans, validPlans, type ArmyPlanRecord } from './planRecord';

const state = createScenarioInitialState(maps[0]!);
const red = state.units.filter((u) => u.owner === 'red');
const a = red[0]!.id,
  b = red[1]!.id,
  other = state.units.find((u) => u.owner === 'blue')!.id;
const at = { x: 3, y: 3 };
const plan: ArmyPlanRecord = {
  army: 'red',
  pins: [{ kind: 'defend', at }],
  routes: [[at, { x: 3, y: 4 }]],
  hidden: true,
  names: [[a, 'Scout']],
  groups: [{ name: 'HQ', members: [a, b] }],
  destinations: [[a, at]],
};
function parse(plans: unknown, mode = 'cpu') {
  return parseSavedGame(
    JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION,
      mapId: state.scenarioId,
      difficulty: 'normal',
      initialState: state,
      gameState: state,
      commands: [],
      savedAt: new Date().toISOString(),
      plans,
      mode,
    }),
  );
}

describe('army annotations in saves', () => {
  it('restores private annotations only for playable sides and accepts legacy saves', () => {
    expect(parse(undefined).ok).toBe(true);
    expect(parse([plan])).toMatchObject({ ok: true, value: { plans: [plan] } });
    const blue = { ...plan, army: 'blue', names: [], groups: [], destinations: [] };
    expect(parse([blue]).ok).toBe(false);
    expect(parse([plan, blue], 'hotseat').ok).toBe(true);
    expect(parse([plan, plan], 'hotseat').ok).toBe(false);
    expect(parse([{ ...plan, names: [[other, 'x']] }]).ok).toBe(false);
  });
  it('validates goals, queue and favorite ownership', () => {
    const goals = [{ title: 'Hill', done: true, at }],
      queue = [{ kind: 'infantry', factory: at, due: 2 }];
    expect(parse([{ ...plan, goals, queue, favorites: [a] }]).ok).toBe(true);
    for (const bad of [{ favorites: [other] }, { queue: [...queue, ...queue] }, { goals: [{ title: '', done: true }] }, { queue: [{ ...queue[0], kind: 'bad' }] }])
      expect(parse([{ ...plan, ...bad }]).ok).toBe(false);
  });
  it('rejects malformed geometry, enemy IDs, duplicate names and unrecognized fields', () => {
    const invalid = [
      { unknown: [] },
      { pins: [{ kind: 'base', at }] },
      { hidden: 1 },
      { routes: [[]] },
      { routes: [[{ x: state.board.width, y: 0 }]] },
      { pins: [{ at: { ...at, x: 0.5 }, kind: 'attack' }] },
      {
        names: [
          [a, 'A'],
          [b, 'a'],
        ],
      },
      { names: [[a, '\n']] },
      { groups: [{ name: 'red', members: [a, a] }] },
      { groups: [{ name: 'red', members: [other] }] },
      { groups: [{ name: 'b'.repeat(25), members: [a] }] },
      {
        destinations: [
          [a, at],
          [a, at],
        ],
      },
      { destinations: [[other, at]] },
      { destinations: [[a, { x: 0, y: -1 }]] },
      { names: {} },
      { names: [{}] },
    ];
    for (const v of invalid) expect(validPlans([{ ...plan, ...v }], state, ['red']), JSON.stringify(v)).toBe(false);
    expect(validPlans(null, state, ['red'])).toBe(false);
  });
  it('prunes lost units, empty groups and reached destinations without touching the original', () => {
    const lost = { ...state, units: state.units.filter((u) => u.id !== a) };
    expect(prunePlans([plan], lost)).toEqual([{ ...plan, names: [], groups: [{ name: 'HQ', members: [b] }], destinations: [] }]);
    const arrived = { ...state, units: [{ id: a, owner: 'red', position: at }] };
    expect(prunePlans([{ ...plan, pins: [], routes: [], names: [], groups: [{ name: 'HQ', members: [b] }] }], arrived)).toEqual([]);
    expect(plan.groups[0]!.members).toEqual([a, b]);
  });
});
it('restores distinct commander missions only for recorded targets and groups', () => {
  const mission = { path: JSON.stringify([at]), group: 'HQ', mission: 'guard' };
  expect(parse([{ ...plan, missions: [mission, { ...mission, mission: 'march' }] }]).ok).toBe(true);
  for (const missions of [[mission, mission], [{ ...mission, group: 'gone' }], [{ ...mission, path: '[]' }]]) expect(parse([{ ...plan, missions }]).ok).toBe(false);
});
