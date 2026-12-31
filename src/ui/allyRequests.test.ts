import { expect, it } from 'vitest';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../ai/fourArmyCpuVersion';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { fourArmyControllers } from '../game/fourArmyControl';
import { createFourArmyState, observeFourArmy } from '../game/fourArmyEngine';
import { valueOf } from '../game/operations.fixture';
import { AllyRequests } from './allyRequests';
import { FourArmyCpuSession } from './fourArmyCpuSession';

const state = valueOf(createFourArmyState(valueOf(createExpandedBattleMap({ allianceRules: 1, teams: { army3: 'army1' } }))));
const sender = valueOf(observeFourArmy(state, 'army3'));
const controls = fourArmyControllers(['army3']);
it('isolates allied requests, rejects stale edits and clears eliminated or finished recipients', () => {
  const box = new AllyRequests();
  let active = true;
  const menu = box.planning(sender, controls, () => active)!;
  expect(box.planning(sender, fourArmyControllers(), () => true)).toBeUndefined();
  expect(box.planning(sender, fourArmyControllers(['army3', 'army1']), () => true)).toBeUndefined();
  const draft = menu.edit();
  draft.choose('send');
  draft.target = { x: -1, y: 5 };
  draft.choose('send');
  expect(menu.sent()).toBeUndefined();
  draft.target = { x: 3, y: 4 };
  draft.choose('army2');
  draft.choose('ask-support');
  draft.choose('send');
  expect(box.forCpu('army2')).toEqual([]);
  expect(box.forCpu('army1')).toEqual([{ kind: 'support', from: 'army3', target: draft.target }]);
  expect(draft.render(true, menu.sent())).toContain('Sent · Army 1 Support (4, 5)');
  const edit = menu.edit();
  edit.choose('army1');
  edit.choose('ask-defend');
  edit.choose('send');
  expect(menu.sent()?.kind).toBe('defend');
  active = false;
  draft.choose('withdraw');
  expect(menu.sent()?.kind).toBe('defend');
  active = true;
  edit.choose('withdraw');
  expect(menu.sent()).toBeUndefined();
  draft.choose('send');
  box.advance({ actor: 'army3', type: 'endTurn' }, state);
  expect(menu.sent()).toBeDefined();
  box.forCpu('army1', state);
  box.advance({ actor: 'army1', type: 'endTurn' }, state);
  expect(menu.edit().render(true)).toContain('Objective achieved · Near target 1/1');
  expect(menu.edit().render(true, menu.sent())).toContain('Turn finished');
  expect(menu.sent()).toBeUndefined();
  draft.choose('send');
  box.advance({ actor: 'army2', type: 'endTurn' }, { ...state, alive: ['army2', 'army3', 'army4'] });
  expect(menu.sent()).toBeUndefined();
});
it('passes intent to the allied CPU on the fallback path without adding a planning command', async () => {
  const session = new FourArmyCpuSession(
    state,
    () => {
      throw Error('no worker');
    },
    undefined,
    FOUR_ARMY_LATEST_CPU_VERSION,
    controls,
  );
  const actors: string[] = [];
  session.requests = (actor) => {
    actors.push(actor);
    return [{ from: 'army3', kind: 'attack', target: { x: 3, y: 4 } }];
  };
  session.resume();
  const actual = await session.step();
  expect(actual?.actor).toBe('army1');
  expect(actors).toEqual(['army1']);
  expect(session.commands.at(-1)).toEqual(actual);
  expect(JSON.stringify(session.commands)).not.toContain('requests');
  session.stop();
});
it('shares only the objective coordinates for three recipient turns', () => {
  const box = new AllyRequests();
  const menu = box.planning(sender, controls, () => true)!;
  const draft = menu.edit([{ title: '<private>', at: { x: 3, y: 4 } }]);
  expect(draft.render(true)).not.toContain('<private>');
  draft.choose('share-0');
  draft.choose('repeat');
  draft.choose('send');
  for (let n = 3; n > 0; n--) {
    expect(menu.sent()?.turns).toBe(n);
    expect(box.forCpu('army1', state)).toEqual([{ kind: 'attack', from: 'army3', target: { x: 3, y: 4 } }]);
    box.advance({ actor: 'army1', type: 'endTurn' }, state);
    expect(menu.edit().render(true)).toContain('Objective unconfirmed');
  }
  expect(menu.sent()).toBeUndefined();
});
it('distributes objectives independently and can rally both allies', () => {
  const game = valueOf(createFourArmyState(valueOf(createExpandedBattleMap({ allianceRules: 1, teams: { army3: 'army1', army2: 'army1' } }))));
  const box = new AllyRequests();
  const editor = box.planning(valueOf(observeFourArmy(game, 'army3')), controls, () => true)!.edit();
  editor.choose('army1');
  editor.target = { x: 2, y: 3 };
  editor.choose('send');
  editor.choose('army2');
  editor.target = { x: 4, y: 5 };
  editor.choose('send');
  expect(box.forCpu('army1')[0]?.target).toEqual({ x: 2, y: 3 });
  expect(box.forCpu('army2')[0]?.target).toEqual({ x: 4, y: 5 });
  editor.choose('joint-all');
  editor.choose('withdraw');
  expect(box.forCpu('army1')[0]?.target).toEqual({ x: 4, y: 5 });
  expect(box.forCpu('army2')).toEqual([]);
});
