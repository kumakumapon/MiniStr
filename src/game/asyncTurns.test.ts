import { describe, expect, it } from 'vitest';
import {
  ASYNC_KEY,
  ASYNC_KEYS,
  ASYNC_MAX_BYTES,
  advanceAsyncMatch,
  asyncSlotLabel,
  isAsyncKey,
  createAsyncMatch,
  exportTurn,
  parseAsyncMatch,
  phase,
  receiveTurn,
  saveAsyncPlans,
  serializeAsyncMatch,
  type AsyncMatch,
} from './asyncTurns';
import { asyncMaps } from './asyncMap';
import { visibleEnemies } from './fog';
import { createScenarioInitialState, scenarioById } from './maps';
import { valueOf } from './operations.fixture';
import type { ArmyPlanRecord } from './planRecord';
import { replayCommands, type GameCommand } from './session';
import type { PlayerId } from './types';

const id = 'b862427e-92cb-4ee7-891d-2e57bd800c2e';
const start = (side: PlayerId) => valueOf(createAsyncMatch(id, side));
const save = (side: PlayerId, turns: GameCommand[][] = [], draft: GameCommand[] = []) => serializeAsyncMatch({ ...start(side), turns, draft });
const advance = (m: AsyncMatch, ...commands: GameCommand[]) => valueOf(advanceAsyncMatch(m, commands));
const wire = (m: AsyncMatch) => valueOf(exportTurn(m));
const first = {
  format: 'ministr-turn',
  schemaVersion: 1,
  matchId: id,
  mapId: 'skirmish',
  mapRevision: 1,
  ruleVersion: 17,
  sequence: 1,
  sender: 'red',
  turns: [[{ type: 'endTurn' }]],
};
const end = { type: 'endTurn' } as const;
const move = { type: 'move', unitId: 'r1', destination: { x: 0, y: 2 } } as const;
const produce = { type: 'produce', factory: { x: 16, y: 13 }, kind: 'infantry' } as const;
const opening = { ...createScenarioInitialState(scenarioById('skirmish')!), ruleVersion: 17 } as const;

const planFor = (army: PlayerId, unitId: string): ArmyPlanRecord => ({
  army,
  pins: [{ at: { x: 2, y: 1 }, kind: 'attack' }],
  routes: [
    [
      { x: 0, y: 1 },
      { x: 0, y: 2 },
    ],
  ],
  hidden: false,
  names: [[unitId, '先遣隊']],
  destinations: [[unitId, { x: 0, y: 2 }]],
  groups: [{ name: '増援', members: [unitId] }],
});

function expectReplay(m: AsyncMatch) {
  const commands = [...m.turns.flat(), ...m.draft];
  expect(m.state).toEqual(valueOf(replayCommands(opening, commands)));
  expect(valueOf(parseAsyncMatch(serializeAsyncMatch(m)))).toEqual(m);
}

describe('asynchronous map revisions', () => {
  it('keeps the legacy key and derives slot labels without trusting unsupported or oversized input', () => {
    expect(ASYNC_KEYS[0]).toBe(ASYNC_KEY);
    expect(ASYNC_KEYS.every(isAsyncKey)).toBe(true);
    expect(isAsyncKey(ASYNC_KEY + '.4')).toBe(false);
    const raw = save('red');
    expect(asyncSlotLabel(raw)).toMatchObject({ matchId: id, mapId: 'skirmish', side: 'red', turns: 0, draft: 0 });
    for (const bad of [null, '{bad', raw.replace('skirmish', 'training'), raw.replace(id, 'invalid'), raw.padEnd(ASYNC_MAX_BYTES + 1)]) {
      expect(asyncSlotLabel(bad)).toBeUndefined();
    }
  });

  it('restores a draft and exchanges two turns on all eleven fixed battlefields', () => {
    expect(asyncMaps).toHaveLength(12);
    expect(asyncMaps.find((m) => m.id === 'wide-front')?.board.width).toBe(32);
    for (const map of asyncMaps) {
      const red = valueOf(createAsyncMatch(id, 'red', map.id));
      const blue = valueOf(createAsyncMatch(id, 'blue', map.id));
      expect(red.state).toEqual({ ...createScenarioInitialState(scenarioById(map.id)!), ruleVersion: 17 });
      const last = red.state.units.filter((unit) => unit.owner === 'red').at(-1)!;
      const draft = advance(red, { type: 'wait', unitId: last.id });
      expect(valueOf(parseAsyncMatch(serializeAsyncMatch(draft)))).toEqual(draft);
      const passed = advance(draft, end);
      expect(JSON.parse(wire(passed))).toMatchObject({ mapId: map.id, mapRevision: 1 });
      const received = valueOf(receiveTurn(blue, wire(passed)));
      expect(received.state).toEqual(passed.state);
      const reply = advance(received, end);
      expect(valueOf(receiveTurn(passed, wire(reply))).state).toEqual(reply.state);
    }
  });

  it('rejects unsupported maps and transfers with a different map under the same match ID', () => {
    expect(createAsyncMatch(id, 'red', 'training')).toEqual({ ok: false, error: 'version' });
    const canyon = valueOf(createAsyncMatch(id, 'red', 'canyon'));
    expect(receiveTurn(start('blue'), wire(advance(canyon, end)))).toEqual({ ok: false, error: 'wrong-map' });
    expect(receiveTurn(start('blue'), JSON.stringify({ ...first, mapId: 'training' }))).toEqual({ ok: false, error: 'version' });
  });
});

describe('fixed skirmish correspondence turns', () => {
  it('creates independent red and blue seats on the pinned map and accepts a pass', () => {
    const red = start('red'),
      blue = start('blue');
    expect(red.state).toEqual(opening);
    expect(red.state).toMatchObject({ rngSeed: 1, turn: 1, ruleVersion: 17, board: { width: 18, height: 14 }, players: { red: { gold: 11000 }, blue: { gold: 10000 } } });
    expect(red.state).not.toBe(blue.state);
    expect(phase(red)).toBe('play');
    expect(phase(blue)).toBe('wait');
    expect(exportTurn(red).ok).toBe(false);
    expect(exportTurn(blue).ok).toBe(false);
    expect(advanceAsyncMatch(blue, [end])).toEqual({ ok: false, error: 'phase' });
    for (const invalid of ['', id.toUpperCase(), id.replace('4ee7', '1ee7'), id.replace('891d', '791d')]) {
      expect(createAsyncMatch(invalid, 'red')).toEqual({ ok: false, error: 'id' });
    }
    const sealed = advance(red, end);
    const raw = wire(sealed);
    expect(JSON.parse(raw)).toEqual(first);
    expect(wire(valueOf(parseAsyncMatch(serializeAsyncMatch(sealed))))).toBe(raw);
    expect(phase(sealed)).toBe('wait');
    expect(advanceAsyncMatch(sealed, [end]).ok).toBe(false);
    const received = valueOf(receiveTurn(blue, raw));
    expect(received.state.players.blue.gold).toBe(15000);
    expect(phase(received)).toBe('play');
    expect(exportTurn(received).ok).toBe(false);
    expectReplay(received);
  });

  it('restores drafts locally and exchanges three full turns, comparing values independently of key order', () => {
    const selection = { x: 0, y: 2 };
    const draft = advance(start('red'), { ...move, destination: selection });
    selection.x = 5;
    expect(draft.turns).toEqual([]);
    expect(draft.draft).toEqual([move]);
    expect(exportTurn(draft).ok).toBe(false);
    expect(JSON.parse(serializeAsyncMatch(draft))).not.toHaveProperty('state');
    expectReplay(draft);
    const red = advance(valueOf(parseAsyncMatch(serializeAsyncMatch(draft))), end);
    const blue = valueOf(receiveTurn(start('blue'), wire(red)));
    const reply = advance(blue, produce, end);
    const response = JSON.parse(wire(reply));
    response.turns[0][0] = { destination: { y: 2, x: 0 }, unitId: 'r1', type: 'move' };
    const next = valueOf(receiveTurn(red, JSON.stringify(response)));
    expect(next.state).toEqual(reply.state);
    const third = advance(next, { type: 'wait', unitId: 'r1' }, end);
    const received = valueOf(receiveTurn(reply, wire(third)));
    expect(received.turns).toEqual([
      [move, end],
      [produce, end],
      [{ type: 'wait', unitId: 'r1' }, end],
    ]);
    expect(received.state).toEqual(third.state);
    expect(received.state.turn).toBe(2);
    expectReplay(received);
  });

  it('persists private plans locally without altering either player’s exported turn', () => {
    const plan = planFor('red', 'r1');
    const noted = valueOf(saveAsyncPlans(start('red'), [plan]));
    plan.groups[0]!.members.length = 0;
    expect(noted.plans).toEqual([planFor('red', 'r1')]);
    expectReplay(noted);
    expect(valueOf(saveAsyncPlans(noted, []))).toEqual(start('red'));
    const moved = advance(noted, move);
    expect(moved.plans?.[0]?.destinations).toEqual([]);
    expectReplay(moved);
    const passed = advance(moved, end);
    expect(wire(passed)).toBe(wire(advance(start('red'), move, end)));
    expect(saveAsyncPlans(passed, [])).toEqual({ ok: false, error: 'phase' });
    const received = valueOf(receiveTurn(start('blue'), wire(passed)));
    expect(received.plans).toBeUndefined();
    const reply = valueOf(advanceAsyncMatch(received, [end], [planFor('blue', 'b1')]));
    expect(wire(reply)).toBe(wire(advance(received, end)));
    const resumed = valueOf(receiveTurn(passed, wire(reply)));
    expect(resumed.plans).toEqual(moved.plans);
    expectReplay(resumed);
  });

  it('rejects foreign or malformed private records and every attempt to exchange them', () => {
    const plan = planFor('red', 'r1');
    for (const plans of [null, [plan, plan], [planFor('blue', 'b1')], [planFor('red', 'b1')], [{ ...plan, names: [['r1', '']] }]]) {
      expect(parseAsyncMatch(JSON.stringify({ ...JSON.parse(save('red')), plans }))).toEqual({ ok: false, error: 'invalid' });
    }
    for (const plans of [[], [plan]]) {
      expect(receiveTurn(start('blue'), JSON.stringify({ ...first, plans }))).toEqual({ ok: false, error: 'invalid' });
    }
  });

  it('preserves a move order into fog while stopping the scout before an unknown enemy', () => {
    const turns: GameCommand[][] = [];
    for (const [x, y] of [
      [5, 5],
      [12, 5],
      [17, 6],
    ] as const) {
      turns.push([{ type: 'move', unitId: 'r3', destination: { x, y } }, end], [end]);
    }
    const red = valueOf(parseAsyncMatch(save('red', turns)));
    expect(visibleEnemies(red.state, 'red')).toHaveLength(0);
    const contact = { type: 'move', unitId: 'r3', destination: { x: 17, y: 12 } } as const;
    const sealed = advance(valueOf(saveAsyncPlans(red, [planFor('red', 'r3')])), contact, end);
    const received = valueOf(receiveTurn(valueOf(parseAsyncMatch(save('blue', turns))), wire(sealed)));
    expect(received.turns.at(-1)).toEqual([contact, end]);
    expect(received.state.units.find((u) => u.id === 'r3')?.position).toEqual({ x: 17, y: 11 });
    expectReplay(received);
    const reply = advance(
      received,
      { type: 'move', unitId: 'b2', destination: { x: 16, y: 11 } },
      { type: 'attack', unitId: 'b2', targetId: 'r3' },
      { type: 'attack', unitId: 'b1', targetId: 'r3' },
      { type: 'move', unitId: 'b3', destination: { x: 17, y: 10 } },
      { type: 'attack', unitId: 'b3', targetId: 'r3' },
      end,
    );
    const afterLoss = valueOf(receiveTurn(sealed, wire(reply)));
    expect(afterLoss.plans).toEqual([{ ...planFor('red', 'r3'), names: [], groups: [], destinations: [] }]);
    expectReplay(afterLoss);
  });

  it('seals HQ capture immediately, transfers the result and forbids post-game commands', () => {
    const turns: GameCommand[][] = [];
    const capture = { type: 'capture', unitId: 'r1' } as const;
    for (const [x, y] of [
      [0, 4],
      [2, 5],
      [5, 5],
      [8, 5],
      [11, 5],
      [13, 6],
      [13, 9],
      [13, 12],
      [13, 13],
      [16, 13],
      [17, 13],
    ] as const) {
      turns.push([{ type: 'move', unitId: 'r1', destination: { x, y } }, ...(x === 17 ? [capture] : []), end], [end]);
    }
    const red = valueOf(parseAsyncMatch(save('red', turns)));
    const blue = valueOf(parseAsyncMatch(save('blue', turns)));
    const won = advance(red, capture);
    expect(won.draft).toEqual([]);
    expect(won.state.winner).toBe('red');
    expect(phase(won)).toBe('finished');
    const lost = valueOf(receiveTurn(blue, wire(won)));
    expect(phase(lost)).toBe('finished');
    expect(exportTurn(lost).ok).toBe(false);
    expect(advanceAsyncMatch(won, [end]).ok).toBe(false);
    expect(wire(valueOf(parseAsyncMatch(serializeAsyncMatch(won))))).toBe(wire(won));
    expectReplay(lost);
    const post = JSON.parse(wire(won));
    post.turns.at(-1).push(end);
    expect(receiveTurn(blue, JSON.stringify(post))).toEqual({ ok: false, error: 'boundary' });
    expect(parseAsyncMatch(save('red', [...won.turns, [end]])).ok).toBe(false);
    expect(parseAsyncMatch(save('red', turns, [capture])).ok).toBe(false);
  });

  it('checks the round-60 decision exactly once at blue handover and extends a perfect tie', () => {
    const turns = Array.from({ length: 119 }, () => [end]);
    const blue = valueOf(parseAsyncMatch(save('blue', turns)));
    const red = valueOf(parseAsyncMatch(save('red', turns)));
    const extended = valueOf(receiveTurn(red, wire(advance(blue, end))));
    expect(phase(extended)).toBe('play');
    expect(extended.state.turn).toBe(61);
    expectReplay(extended);
    const win = advance(blue, produce, end);
    const loss = valueOf(receiveTurn(red, wire(win)));
    expect(phase(loss)).toBe('finished');
    expect(loss.state.winner).toBe('blue');
    expectReplay(loss);
  });
});

describe('bounded, closed-format correspondence data', () => {
  it('rejects malformed headers and commands without changing the waiting seat', () => {
    const blue = start('blue');
    const before = structuredClone(blue);
    const reject = (patch: object, error: string) => {
      expect(receiveTurn(blue, JSON.stringify({ ...first, ...patch })), JSON.stringify(patch)).toEqual({ ok: false, error });
    };
    for (const key of Object.keys(first)) reject({ [key]: undefined }, 'invalid');
    for (const patch of [{ format: 'ministr-async' }, { turns: null }, { turns: [[]] }, { turns: [end] }, { draft: [] }, { state: {} }, { side: 'red' }, { note: 'private' }])
      reject(patch, 'invalid');
    for (const patch of [{ mapId: 'other' }, { mapRevision: 0 }, { schemaVersion: 2 }, { ruleVersion: 16 }]) reject(patch, 'version');
    reject({ matchId: id.toUpperCase() }, 'id');
    reject({ matchId: id.replace(/^b/, 'd') }, 'wrong-match');
    reject({ sender: 'blue' }, 'sender');
    reject({ sender: 'yellow' }, 'sender');
    reject({ sequence: '1' }, 'sequence');
    reject({ sequence: 0, turns: [] }, 'sequence');
    reject({ sequence: 2 }, 'sequence');
    reject({ sequence: 3, turns: [[end], [end], [end]] }, 'sequence');
    reject({ turns: [[move]] }, 'boundary');
    reject({ turns: [[end, end]] }, 'boundary');
    reject({ turns: [[{ type: 'wait', unitId: 'b1' }, end]] }, 'illegal');
    reject({ turns: [[move, move, end]] }, 'illegal');
    for (const order of [
      null,
      { type: 'unknown' },
      { ...end, note: 'hidden' },
      { ...move, unitId: 'r99' },
      { ...move, unitId: 'r1 ' },
      { ...move, destination: { x: 0, y: 1, n: 1 } },
      { ...move, destination: { x: 18, y: 1 } },
      { ...move, destination: { x: 0, y: -1 } },
      { ...move, destination: { x: 0, y: 1.5 } },
      { ...produce, factory: { x: 1, y: 14 } },
      { type: 'recon', center: { x: -1, y: 1 } },
      { type: 'attack', unitId: 'r1', targetId: 'b1', weaponSlot: 3 },
      { type: 'logistics', unitId: 'r1', order: { resource: 'ammo', priority: false, repair: true, extra: 1 } },
      { type: 'embarkCargo', transportId: 'r2', unitIds: ['r1', 'r1'] },
      { type: 'embarkCargo', transportId: 'r2', unitIds: ['unit'] },
      { type: 'deployCargo', transportId: 'r2', deployments: [{ unitId: 'r1', destination: { x: 18, y: 0 } }] },
      { type: 'deployCargo', transportId: 'r2', deployments: [{ unitId: 'r1', destination: { x: 1, y: 0 }, extra: 1 }] },
    ])
      reject({ turns: [[order, end]] }, 'invalid');
    for (const text of ['{', 'null', '[]', serializeAsyncMatch(blue)]) expect(receiveTurn(blue, text).ok).toBe(false);
    expect(blue).toEqual(before);
  });

  it('rejects self-sent, duplicate, older or forked turns; never replaces a draft', () => {
    const a = advance(start('red'), move, { type: 'wait', unitId: 'r2' }, end);
    const b = valueOf(receiveTurn(start('blue'), wire(a)));
    const reply = advance(b, end);
    const c = advance(valueOf(receiveTurn(a, wire(reply))), end);
    const d = advance(valueOf(receiveTurn(reply, wire(c))), { type: 'wait', unitId: 'b1' });
    const before = structuredClone(d);
    expect(receiveTurn(start('red'), wire(a))).toEqual({ ok: false, error: 'sender' });
    expect(receiveTurn(d, wire(a))).toEqual({ ok: false, error: 'duplicate' });
    expect(receiveTurn(d, wire(c))).toEqual({ ok: false, error: 'duplicate' });
    const branch = JSON.parse(wire(a));
    branch.turns[0] = [branch.turns[0][1], move, end];
    expect(receiveTurn(d, JSON.stringify(branch))).toEqual({ ok: false, error: 'fork' });
    expect(d).toEqual(before);
  });

  it('revalidates all completed turns and rejects imported state, mixed formats or sealed drafts', () => {
    const valid = JSON.parse(save('red'));
    for (const patch of [
      { state: opening },
      { side: 'cpu' },
      { draft: [end] },
      { side: 'blue', draft: [move] },
      { draft: [move, move] },
      { turns: [[move]] },
      { turns: [[end, end]] },
      { turns: [[end], [move, end]] },
    ]) {
      expect(parseAsyncMatch(JSON.stringify({ ...valid, ...patch })).ok).toBe(false);
    }
    expect(parseAsyncMatch(JSON.stringify(first)).ok).toBe(false);
  });

  it('bounds UTF-8 bytes, depth, nodes and locally submitted batches', () => {
    const raw = JSON.stringify(first).padEnd(ASYNC_MAX_BYTES);
    expect(receiveTurn(start('blue'), raw).ok).toBe(true);
    expect(receiveTurn(start('blue'), raw + ' ')).toEqual({ ok: false, error: 'limit' });
    expect(parseAsyncMatch('あ'.repeat(333334))).toEqual({ ok: false, error: 'limit' });
    for (const raw of ['['.repeat(65) + '0' + ']'.repeat(65), '[' + '0,'.repeat(200000) + '0]']) expect(parseAsyncMatch(raw).ok).toBe(false);
    expect(advanceAsyncMatch(start('red'), Array(100001).fill(end))).toEqual({ ok: false, error: 'limit' });
  });

  it('reserves a full handover and export before accepting a draft at the byte limit', () => {
    const reserve = (amount: number) => ({ type: 'repairReserve', amount }) as const;
    // These 40-byte orders leave exactly 37 bytes for the last order in the exchange.
    const orders = Array<GameCommand>(24994).fill(reserve(10000));
    const draft = valueOf(advanceAsyncMatch(start('red'), orders));
    const borderline = advance(draft, reserve(10));
    const sealed = advance(borderline, end);
    expect(wire(sealed)).toHaveLength(ASYNC_MAX_BYTES);
    expect(receiveTurn(start('blue'), wire(sealed)).ok).toBe(true);
    expect(saveAsyncPlans(borderline, [planFor('red', 'r1')])).toEqual({ ok: false, error: 'limit' });
    const waiting = { ...start('blue'), plans: [planFor('blue', 'b1')] };
    const preview = receiveTurn(waiting, wire(sealed));
    expect(preview.droppedPlans).toBe(true);
    expect(valueOf(preview).plans).toBeUndefined();
    expect(waiting.plans).toHaveLength(1);
    expect(advanceAsyncMatch(draft, [reserve(100)])).toEqual({ ok: false, error: 'limit' });
    const tooLargeToSeal = save('red', [], [...orders, reserve(100)]);
    expect(tooLargeToSeal.length).toBeLessThan(ASYNC_MAX_BYTES);
    expect(parseAsyncMatch(tooLargeToSeal)).toEqual({ ok: false, error: 'limit' });
    expect(draft.draft).toHaveLength(orders.length);
  });
});
