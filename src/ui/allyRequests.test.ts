import { packFourArmyCommands } from '../game/fourArmyCommandLog';
import { fourArmySpectatorFixture } from '../game/fourArmySpectator.fixture';
import { fourArmyArchiveRuleset } from '../game/fourArmyArchive';
import { fourArmyExperienceManifest, initialFourArmyExperience } from '../game/fourArmyExperience';
import { parseFourArmySpectatorSave } from '../game/fourArmySpectatorSave';
import { validJointRecords } from '../game/jointRecord';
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
  expect(box.forCpu('army2', state)).toEqual([]);
  expect(box.forCpu('army1', state)).toEqual([{ kind: 'support', from: 'army3', target: draft.target }]);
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
  expect(box.forCpu('army1', game)[0]?.target).toEqual({ x: 2, y: 3 });
  expect(box.forCpu('army2', game)[0]?.target).toEqual({ x: 4, y: 5 });
  editor.choose('joint-all');
  editor.choose('withdraw');
  expect(box.forCpu('army1', game)[0]?.target).toEqual({ x: 4, y: 5 });
  expect(box.forCpu('army2', game)).toEqual([]);
});

it('holds both allied requests for the selected round, counts actual recipient turns, and logs the pre-boundary round', () => {
  const game = valueOf(createFourArmyState(valueOf(createExpandedBattleMap({ allianceRules: 1, teams: { army3: 'army1', army2: 'army1' } }))));
  const at = (round: number) => ({ ...game, round: { ...game.round, round } });
  const box = new AllyRequests();
  const menu = box.planning(valueOf(observeFourArmy(game, 'army3')), controls, () => true)!;
  const draft = menu.edit();
  draft.choose('ask-joint');
  draft.target = { x: 2, y: 3 };
  draft.choose('start-2');
  draft.choose('duration-2');
  draft.choose('joint-all');
  expect(menu.sent()).toMatchObject({ start: 3, deadline: 4, turns: 2 });
  for (const army of ['army1', 'army2'] as const) {
    expect(box.forCpu(army, at(2))).toEqual([]);
    box.advance({ actor: army, type: 'endTurn' }, at(3), 2);
  }
  expect(menu.sent()?.turns).toBe(2);
  expect(menu.edit().render(true)).not.toContain('Operation history');
  for (const round of [3, 4]) {
    for (const army of ['army1', 'army2'] as const) {
      expect(box.forCpu(army, at(round))).toEqual([{ from: 'army3', kind: 'joint', target: draft.target }]);
      box.advance({ actor: army, type: 'endTurn' }, at(army === 'army2' ? round + 1 : round), round);
    }
  }
  expect(menu.sent()).toBeUndefined();
  expect(box.forCpu('army1', at(5))).toEqual([]);
  const log = menu.edit().render(true);
  expect(log.match(/<li>R[34] · Army [12]/g)).toHaveLength(4);
  expect(log).toContain('<li>R4 · Army 2 Joint attack (3, 4)');
  const other = box.planning(valueOf(observeFourArmy(game, 'army2')), fourArmyControllers(['army2', 'army3']), () => true)!;
  expect(other.edit().render(true)).not.toContain('Operation history');
});

it('prevents an out-of-time start, clips the deadline, and waits until the next round for an ally who already played', () => {
  const box = new AllyRequests();
  const limit = sender.match!.roundLimit!;
  expect(limit).toBeGreaterThan(2);
  const round = { ...sender.round, round: limit - 1, index: 2, order: ['army1', 'army2', 'army3', 'army4'] as typeof sender.round.order };
  const menu = box.planning({ ...sender, round }, controls, () => true)!;
  const draft = menu.edit();
  draft.target = { x: 3, y: 4 };
  draft.choose('start-2');
  draft.choose('send');
  expect(menu.sent()).toBeUndefined();
  expect(draft.render(true)).toContain('Past the match limit.');
  draft.choose('start-0');
  draft.choose('duration-5');
  draft.choose('send');
  expect(menu.sent()).toMatchObject({ start: limit, deadline: limit, turns: 1 });
  expect(box.forCpu('army1', { ...state, round })).toEqual([]);
  draft.choose('withdraw');
  expect(box.forCpu('army1', { ...state, round: { ...round, round: limit } })).toEqual([]);
});

it('retains the last twelve objective reports after sending later requests', () => {
  const box = new AllyRequests();
  for (let i = 1; i <= 13; i++) {
    const round = { ...state.round, round: i };
    const menu = box.planning({ ...sender, round }, controls, () => true)!;
    const draft = menu.edit();
    draft.target = { x: 3, y: 4 };
    draft.choose('ask-support');
    draft.choose('send');
    box.forCpu('army1', { ...state, round });
    box.advance({ actor: 'army1', type: 'endTurn' }, { ...state, round });
    if (i === 13) {
      const log = menu.edit().render(true);
      expect(log.match(/<li>R/g)).toHaveLength(12);
      expect(log).not.toContain('<li>R1 ·');
      expect(log).toContain('<li>R13 · Army 1 Support (4, 5) · Achieved 1/1');
    }
  }
});

it('restores pending allied orders and bounded history without sharing mutable assignments', () => {
  const box = new AllyRequests();
  const editor = box.planning(sender, controls, () => true)!.edit();
  editor.target = { x: 3, y: 4 };
  editor.choose('repeat');
  editor.choose('send');
  box.forCpu('army1', state);
  box.advance({ actor: 'army1', type: 'endTurn' }, state);
  const rows = box.save(controls);
  expect(validJointRecords(rows, state, controls)).toBe(true);
  expect(validJointRecords(rows, state, fourArmyControllers())).toBe(false);
  expect(validJointRecords([...rows, ...rows], state, controls)).toBe(false);
  const copy = new AllyRequests();
  copy.restore(rows);
  expect(copy.save(controls)).toEqual(rows);
  expect(rows[0]!.history).toHaveLength(1);
  const task = rows[0]!.pending[0]!;
  expect(task.turns).toBe(2);
  for (const bad of [{ target: { x: -1, y: 0 } }, { turns: 8 }, { deadline: 99 }, { to: 'army2' }, { kind: 'unknown' }])
    expect(validJointRecords([{ ...rows[0], pending: [{ ...task, ...bad }] }], state, controls)).toBe(false);
  task.target.x = 0;
  expect(copy.forCpu('army1', state)[0]?.target.x).toBe(3);
});

it('checks joint requests on full save import and still loads records without them', () => {
  const map = valueOf(createExpandedBattleMap({ allianceRules: 1, teams: { army3: 'army1' } }));
  const box = new AllyRequests();
  const editor = box.planning(sender, controls, () => true)!.edit();
  editor.target = { x: 3, y: 4 };
  editor.choose('send');
  const base = fourArmySpectatorFixture();
  const save = {
    ...base,
    format: 'ministr-four-army-configurable',
    schemaVersion: state.engineVersion + 1,
    cpuVersion: FOUR_ARMY_LATEST_CPU_VERSION,
    view: 'army3',
    controllers: controls,
    controlHistory: { initial: controls, events: [] },
    experience: fourArmyExperienceManifest(initialFourArmyExperience(state, 0)),
    archive: {
      ...base.archive,
      schemaVersion: state.engineVersion,
      ruleset: fourArmyArchiveRuleset(state.engineVersion),
      payload: { state, map, commands: packFourArmyCommands([]) },
    },
  };
  expect(valueOf(parseFourArmySpectatorSave(JSON.stringify(save))).joint).toBeUndefined();
  const joint = box.save(controls);
  expect(valueOf(parseFourArmySpectatorSave(JSON.stringify({ ...save, joint }))).joint).toEqual(joint);
  joint[0]!.pending[0]!.target.y = 100;
  expect(parseFourArmySpectatorSave(JSON.stringify({ ...save, joint })).ok).toBe(false);
});

it('splits distinct goals and synchronizes replacement orders on the following round', () => {
  const game = valueOf(createFourArmyState(valueOf(createExpandedBattleMap({ allianceRules: 1, teams: { army3: 'army1', army2: 'army1' } }))));
  const box = new AllyRequests();
  const menu = box.planning(valueOf(observeFourArmy(game, 'army3')), controls, () => true)!;
  const a = { x: 2, y: 3 },
    b = { x: 4, y: 5 };
  const editor = menu.edit([
    { at: a, title: 'A' },
    { at: a, title: 'A2' },
    { at: b, title: 'B' },
  ]);
  editor.choose('duration-2');
  editor.choose('split-goals');
  const next = { ...game, round: { ...game.round, round: 2 } };
  const targets = () => [box.forCpu('army1', next)[0]?.target, box.forCpu('army2', next)[0]?.target];
  expect(targets()).toEqual(expect.arrayContaining([a, b]));
  editor.target = a;
  editor.choose('sync-all');
  expect(targets()).toEqual([a, a]);
});

it('validates and resumes a second objective only after the first succeeds', () => {
  const box = new AllyRequests();
  const first = { x: 3, y: 4 },
    second = { x: 6, y: 4 };
  const menu = box.planning(sender, controls, () => true)!;
  const editor = menu.edit([
    { at: first, title: 'A' },
    { at: second, title: 'B' },
  ]);
  editor.choose('ask-support');
  editor.choose('sequence');
  expect(menu.sent()).toBeUndefined();
  editor.choose('duration-2');
  editor.choose('sequence');
  const saved = box.save(controls);
  expect(validJointRecords(saved, state, controls)).toBe(true);
  const copy = new AllyRequests();
  copy.restore(saved);
  saved[0]!.pending[0]!.next = first;
  expect(validJointRecords(saved, state, controls)).toBe(false);
  expect(copy.forCpu('army1', state)[0]?.target).toEqual(first);
  copy.advance({ actor: 'army1', type: 'endTurn' }, state);
  expect(copy.forCpu('army1', state)).toEqual([]);
  const next = { ...state, round: { ...state.round, round: 2 } };
  expect(validJointRecords(copy.save(controls), next, controls)).toBe(true);
  expect(copy.forCpu('army1', next)[0]?.target).toEqual(second);
});
