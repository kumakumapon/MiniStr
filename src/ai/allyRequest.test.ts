import { expect, it } from 'vitest';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { createFourArmyState, observeFourArmy } from '../game/fourArmyEngine';
import { valueOf } from '../game/operations.fixture';
import { allyAssignments, type AllyRequest } from './allyRequest';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';
import { handleFourArmyCpuRequest } from './fourArmyCpuProtocol';
import { FOUR_ARMY_LATEST_CPU_VERSION } from './fourArmyCpuVersion';
import { fourArmyPlanningView } from './fourArmyObservation';

const request: AllyRequest = { from: 'army3', kind: 'attack', target: { x: 3, y: 6 } };
const options = { difficulty: 'normal', policy: 'balanced' } as const;
const cpuVersion = FOUR_ARMY_LATEST_CPU_VERSION;
function setup() {
  const s = valueOf(createFourArmyState(valueOf(createExpandedBattleMap({ allianceRules: 1, teams: { army3: 'army1' } }))));
  for (let y = 4; y <= 8; y++) for (let x = 2; x <= 9; x++) s.board.terrain[y]![x] = { kind: 'plain' };
  s.board.terrain[6]![7] = { kind: 'city' };
  s.units = [
    ...s.units.filter((u) => u.owner !== 'army1'),
    { owner: 'army1', id: 'responder', kind: 'infantry', position: { x: 5, y: 6 }, hp: 100, hasActed: false, hasMoved: false },
  ];
  s.players.army1.gold = 0;
  return valueOf(observeFourArmy(s, 'army1'));
}
it('routes a request through the bounded CPU protocol without changing ordinary play', () => {
  const observation = setup();
  const ticket = { protocol: 1, id: 1, generation: 1, turn: { actor: 'army1', round: observation.round.round, index: observation.round.index }, options, cpuVersion, observation };
  const normal = handleFourArmyCpuRequest(ticket);
  expect(normal).toMatchObject({ kind: 'command', command: { type: 'move', destination: { x: 7, y: 6 } } });
  expect(handleFourArmyCpuRequest({ ...ticket, requests: [request] })).toMatchObject({ kind: 'command', command: { type: 'move', destination: request.target } });
  expect(handleFourArmyCpuRequest(ticket)).toEqual(normal);
  for (const requests of [
    undefined,
    null,
    [],
    [null],
    [request, request],
    [request, request, request],
    ...[
      { from: 'army1' },
      { from: 'army2' },
      { from: 'army5' },
      { kind: 'march' },
      { units: [] },
      { target: null },
      { target: { x: -1, y: 2 } },
      { target: { x: 3, y: 32 } },
      { target: { x: 2, y: 2, enemy: true } },
    ].map((patch) => [{ ...request, ...patch }]),
  ]) {
    expect(handleFourArmyCpuRequest({ ...ticket, requests })).toBeUndefined();
  }
  expect(() => chooseFourArmyCpuCommand(observation, options, cpuVersion, undefined, [])).toThrow(/Invalid ally/);
});
it('keeps a defender in position and prefers adjacent stocked support without diverting cargo or wounded units', () => {
  const o = setup();
  const view = fourArmyPlanningView(o);
  const unit = view.units.find((u) => u.id === 'responder')!;
  const apc = { ...unit, id: 'apc', kind: 'apc' as const, position: { x: 5, y: 7 } };
  const target = unit.position!;
  const tasks = allyAssignments(
    view,
    [unit, apc],
    [
      { ...request, kind: 'defend', target },
      { ...request, kind: 'support', target },
    ],
  );
  expect(tasks.get(unit.id)?.hold).toBeGreaterThan(0);
  expect(tasks.get(unit.id)?.attack({ x: 7, y: 6 })).toBeGreaterThan(0);
  expect(tasks.get(apc.id)?.hold).toBeGreaterThan(0);
  expect(tasks.get(apc.id)?.attack({ x: 7, y: 6 })).toBe(0);
  expect(tasks.get(apc.id)?.move({ x: 9, y: 6 })).toBe(0);
  const support = { ...request, kind: 'support' as const };
  expect(allyAssignments(view, [apc, unit], [support]).has('apc')).toBe(true);
  expect(allyAssignments(view, [{ ...apc, supplyStock: 0 }, unit], [support]).has('apc')).toBe(false);
  expect(allyAssignments(view, [apc, { ...unit, embarkedIn: 'apc', position: undefined }, { ...unit, hp: 12 }], [request]).size).toBe(0);
  expect(
    allyAssignments(view, [unit], [{ ...request, target: { x: 0, y: 0 } }])
      .get(unit.id)
      ?.attack({ x: 0, y: 0 }),
  ).toBe(400);
  view.board.terrain[6]![3] = { kind: 'sea' };
  expect(allyAssignments(view, [unit], [request]).size).toBe(0);
});

it('sends two distinct responders to a joint attack or defense and gives a lone request one responder', () => {
  const o = setup(),
    view = fourArmyPlanningView(o);
  const unit = view.units.find((u) => u.id === 'responder')!;
  const own = [unit, { ...unit, id: 'second', position: { x: 6, y: 6 } }, { ...unit, id: 'third', position: { x: 8, y: 6 } }];
  for (const kind of ['joint', 'cover'] as const) {
    const tasks = allyAssignments(view, own, [{ ...request, kind }]);
    expect([...tasks.keys()]).toEqual(['responder', 'second']);
    expect(tasks.get('second')!.move({ x: 4, y: 6 })).toBeGreaterThan(0);
  }
  expect(allyAssignments(view, own, [request]).size).toBe(1);
});
