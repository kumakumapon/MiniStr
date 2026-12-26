import { describe, expect, it, vi } from 'vitest';
import * as rules from '../ai/rules';
import * as fourArmy from '../ai/fourArmyCpu';
import { fourCpuMap, fourCpuUnit } from '../ai/fourArmyCpu.fixture';
import { fourArmyDecisionTrace } from '../ai/cpuDecisionTrace';
import { handleFourArmyCpuRequest, type FourArmyCpuRequest } from '../ai/fourArmyCpuProtocol';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../ai/fourArmyCpuVersion';
import { applyFourArmyCommand, createFourArmyState, type FourArmyCommand } from '../game/fourArmyEngine';
import { createLatestFourArmyMap32 } from '../game/fourArmyMap32';
import { force, valueOf } from '../game/operations.fixture';
import { createBoard, createGameState } from '../game/state';
import { CpuPlanner, type CpuPlan } from './cpuPlanner';
import { runCpuPlan } from './cpuFallback';
import { decisionText, readCpuDecision, type CpuDecision } from './cpuDecision';
import { FourArmyCpuSession } from './fourArmyCpuSession';

function worker() {
  const stub = { terminate: vi.fn(), postMessage: vi.fn(), onmessage: null as Worker['onmessage'], onerror: null as Worker['onerror'] };
  const instance = stub as unknown as Worker;
  return {
    create: () => instance,
    request: () => stub.postMessage.mock.calls.at(-1)![0],
    respond: (data: unknown) => stub.onmessage!.call(instance, { data: structuredClone(data) } as MessageEvent),
  };
}
function unavailable(): Worker {
  throw Error('Worker unavailable');
}
function request(): CpuPlan {
  const state = createGameState(createBoard(10, 6));
  state.ruleVersion = 12;
  state.units = [force('r1', 'infantry', 1, 1), force('b1', 'infantry', 8, 4, { owner: 'blue' })];
  state.board.terrain[1]![1] = { kind: 'city', capturePoints: 20 };
  return { state, difficulty: 'hard', side: 'red', policy: 'defensive' };
}

describe('opt-in CPU decision explanations', () => {
  it('uses the actual classic rule exactly once and keeps ordinary worker replies and match history free of traces', async () => {
    const input = request();
    const original = structuredClone(input);
    const plain = runCpuPlan(input);
    expect(plain).toEqual({ type: 'capture', unitId: 'r1' });
    const choose = vi.spyOn(rules, 'chooseCpuAction');
    try {
      const w = worker();
      const planner = new CpuPlanner(w.create);
      const explained = vi.fn();
      const result = planner.plan(input, explained);
      expect(w.request()).toEqual({ ...input, explain: true });
      w.respond(runCpuPlan(w.request()));
      expect(await result).toEqual(plain);
      expect(choose).toHaveBeenCalledTimes(1);
      const decision: CpuDecision = explained.mock.calls[0]![0];
      expect(decision).toMatchObject({ action: 'capture', kind: 'infantry', rule: 'capture' });
      expect(decisionText(decision, false)).toContain('拠点');
      expect(decisionText(decision, true)).toContain('Infantry · Capture');
      const fallback = new CpuPlanner(unavailable);
      expect(await fallback.plan(input, explained)).toEqual(plain);
      expect(explained.mock.calls[1]![0]).toEqual(decision);
      expect(choose).toHaveBeenCalledTimes(2);
      const cancelled = fallback.plan(input, explained);
      fallback.cancel();
      expect(await cancelled).toBeUndefined();
      expect(explained).toHaveBeenCalledTimes(2);
      expect(input).toEqual(original);
    } finally {
      choose.mockRestore();
    }
  });

  it('uses command-specific rules for attacks, movement, production and turn end in both orientations', () => {
    for (const side of ['red', 'blue'] as const)
      for (const action of ['attack', 'move', 'produce', 'endTurn']) {
        const input = request();
        input.state.board = createBoard(10, 6);
        input.side = input.state.activePlayer = side;
        const [x, y] = side === 'red' ? ([1, 1] as const) : ([8, 4] as const);
        const enemy = side === 'red' ? 'blue' : 'red';
        const unit = force('private-id', 'tank', x, y, { owner: side, hasActed: action === 'produce' || action === 'endTurn' });
        input.state.units = [unit, force('foe', 'infantry', action === 'attack' ? x + 1 : 9 - x, action === 'attack' ? y : 5 - y, { owner: enemy, hp: 10 })];
        input.state.board.terrain[5 - y]![9 - x] = { kind: 'capital', owner: enemy };
        if (action === 'produce') {
          input.state.players[side].gold = 20000;
          input.state.board.terrain[0]![0] = { kind: 'factory', owner: side };
        }
        const plain = runCpuPlan(input);
        const result = runCpuPlan({ ...input, explain: true });
        if (!('trace' in result)) throw Error('Missing classic trace');
        expect(result.command).toEqual(plain);
        const decision = readCpuDecision(result.trace, result.command, input.state.units)!;
        expect(decision.action).toBe(action);
        expect(decisionText(decision, true)).not.toMatch(/private-id|undefined/);
      }
  });

  it('drops malformed or unrelated diagnostics while retaining the validated command', async () => {
    const w = worker(),
      planner = new CpuPlanner(w.create),
      callback = vi.fn();
    const command = { type: 'capture', unitId: 'r1' };
    const selected = JSON.stringify(command);
    for (const trace of [undefined, { selected, rule: 'attack' }, { selected, rule: '<img>' }, { selected, rule: 'constructor' }, { selected: 'another order', rule: 'capture' }]) {
      const result = planner.plan(request(), callback);
      w.respond({ command, trace });
      expect(await result).toEqual(command);
    }
    expect(callback).not.toHaveBeenCalled();
  });

  it('matches the accepted candidate by identity, discards mismatched factors and rejects nonfinite totals', () => {
    const { trace, selected } = fourArmyDecisionTrace();
    const move: FourArmyCommand = { actor: 'army1', type: 'move', unitId: 'u1', destination: { x: 2, y: 1 } };
    const rejected = { ...move };
    trace.checkpoint('distance', 500);
    trace.candidate(rejected, 500);
    trace.checkpoint('distance', 70);
    trace.checkpoint('property', 310);
    trace.candidate(move, 310);
    trace.ranked([
      { command: rejected, score: 500 },
      { command: move, score: 310 },
    ]);
    const winner = selected(move)!;
    expect(selected({ ...move })).toBeUndefined();
    const decision = readCpuDecision(winner, move, [])!;
    expect(decision).toMatchObject({
      action: 'move',
      score: 310,
      factors: [
        ['property', 240],
        ['distance', 70],
      ],
    });
    expect(decisionText(decision, false)).toContain('占領機会 +240');
    expect(decisionText(decision, true)).toContain('Goal distance +70');
    expect(readCpuDecision(winner, { ...move, destination: { x: 3, y: 1 } }, [])).toBeUndefined();
    for (const patch of [{ score: Infinity }, { factors: [['damage', 310]] }, { factors: [['distance', NaN]] }, { factors: [['<script>', 1]] }])
      expect(readCpuDecision({ ...winner, ...patch }, move, [])).toBeUndefined();
  });

  it('delivers the scored wide-map command once with no changes to orders, state or RNG', async () => {
    const initial = valueOf(createFourArmyState(valueOf(createLatestFourArmyMap32())));
    const session = new FourArmyCpuSession(initial, unavailable, undefined, FOUR_ARMY_LATEST_CPU_VERSION);
    session.explain = true;
    const committed = vi.fn();
    session.onCommit = committed;
    session.resume();
    const choose = vi.spyOn(fourArmy, 'chooseFourArmyCpuCommand');
    try {
      const command = await session.step();
      expect(choose).toHaveBeenCalledTimes(1);
      expect(committed).toHaveBeenCalledOnce();
      const decision: CpuDecision = committed.mock.calls[0]![4];
      expect(decision).toMatchObject({ action: command!.type, score: expect.any(Number) });
      expect(decisionText(decision, true)).toContain('Score');
      expect(session.commands).toEqual([command]);
      expect(session.state).toEqual(valueOf(applyFourArmyCommand(initial, command)));
    } finally {
      choose.mockRestore();
      session.stop();
    }
  }, 15000);

  it('keeps explanations off in human matches and suppresses pending hints after disabling or pausing', async () => {
    const initial = valueOf(createFourArmyState(fourCpuMap()));
    for (const mode of ['human', 'off', 'disabled', 'paused', 'explain']) {
      const w = worker();
      const session = new FourArmyCpuSession(initial, w.create, undefined, undefined, mode === 'human' ? 'army2' : undefined);
      const commit = vi.fn();
      session.onCommit = commit;
      session.explain = mode !== 'off';
      session.resume();
      const step = session.step();
      const sent: FourArmyCpuRequest = w.request();
      const response = handleFourArmyCpuRequest(sent);
      if (mode === 'human' || mode === 'off') {
        expect(sent).not.toHaveProperty('explain');
        expect(response).not.toHaveProperty('trace');
      }
      if (mode === 'paused') session.pause();
      else {
        if (mode === 'disabled') session.explain = false;
        w.respond(response);
      }
      const command = await step;
      if (mode === 'paused') expect(commit).not.toHaveBeenCalled();
      else if (mode === 'explain') expect(commit.mock.calls[0]![4]).toMatchObject({ action: command!.type });
      else expect(commit.mock.calls[0]![4]).toBeUndefined();
      session.stop();
    }
  });

  it('does not attribute a rejected production choice to the fallback command', async () => {
    const map = fourCpuMap();
    map.board.terrain[0]![4] = { kind: 'factory', owner: 'army1' };
    map.players.army1.gold = 50000;
    map.units[1] = fourCpuUnit('u2', 'army2', { x: 4, y: 0 });
    const state = valueOf(createFourArmyState(map));
    state.units[0]!.hasActed = true;
    const w = worker();
    const session = new FourArmyCpuSession(state, w.create, undefined, 'four-army-cpu-v27');
    const commit = vi.fn();
    session.onCommit = commit;
    session.explain = true;
    session.resume();
    const step = session.step();
    const response = handleFourArmyCpuRequest(w.request());
    expect(response).toMatchObject({ kind: 'command', command: { type: 'produce' }, trace: { score: expect.any(Number) } });
    w.respond(response);
    expect(await step).toEqual({ actor: 'army1', type: 'endTurn' });
    expect(commit.mock.calls[0]![4]).toBeUndefined();
    session.stop();
  });
});
