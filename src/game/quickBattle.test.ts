import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../ai/rules';
import { createScenarioInitialState, scenarioById, scenarioForState } from './maps';
import { valueOf } from './operations.fixture';
import { quickBattle } from './quickBattle';
import { createReplay, parseReplay, serializeReplay } from './replay';
import { applyGameCommand, parseSavedGame, replayCommands, saveGame, type GameCommand } from './session';
import { SEA_AIR_RULE_VERSION, type GameState } from './types';
import { victoryReason } from './victory';

const map = quickBattle();
const initial: GameState = { ...createScenarioInitialState(map), ruleVersion: SEA_AIR_RULE_VERSION };
const move: GameCommand = { type: 'move', unitId: 'r1', destination: { x: 4, y: 3 } };
const capture: GameCommand = { type: 'capture', unitId: 'r1' };
const end: GameCommand = { type: 'endTurn' };

describe('Hill Rush', () => {
  it('keeps the same four-unit match and no production in both languages, outside the normal catalog', () => {
    const { name, briefing, ...scenario } = quickBattle(true);
    expect(name).toBe('Hill Rush');
    expect(briefing).toContain('round 8');
    expect({ ...scenario, name: map.name, briefing: map.briefing }).toEqual(map);
    expect(scenarioById(map.id)).toBeUndefined();
    for (const owner of ['red', 'blue']) expect(initial.units.filter((u) => u.owner === owner)).toHaveLength(4);
    expect(initial.board.terrain.flat().some((t) => ['factory', 'port', 'airport'].includes(t.kind))).toBe(false);
  });

  it('checks ownership and uninterrupted occupation at the end of each friendly turn', () => {
    const rush = [move, capture, end, end, capture, end, end, end, end];
    const second = valueOf(replayCommands(initial, rush));
    expect(second.winner).toBeUndefined();
    const won = valueOf(applyGameCommand(second, end));
    expect(won.winner).toBe('red');
    expect(victoryReason(won)).toBe('hold');
    const vacated = valueOf(replayCommands(second, [{ type: 'move', unitId: 'r1', destination: { x: 3, y: 3 } }, end, end, move, end]));
    expect(vacated.winner).toBeUndefined();
  });

  it('gives both armies eight full turns and awards Blue the deadline', () => {
    const last = valueOf(replayCommands(initial, Array<GameCommand>(15).fill(end)));
    expect(last).toMatchObject({ activePlayer: 'blue', turn: 8 });
    expect(last.winner).toBeUndefined();
    const lost = valueOf(applyGameCommand(last, end));
    expect(lost.winner).toBe('blue');
    expect(victoryReason(lost)).toBe('survive');
  });

  it('allows a red breakthrough against the normal CPU, including a mid-match save and the complete replay', () => {
    const commands: GameCommand[] = [move, capture];
    let state = valueOf(replayCommands(initial, commands));
    let resumed = false;
    while (!state.winner && !state.draw && commands.length < 160) {
      const order = chooseCpuAction(state, 'normal');
      state = valueOf(applyGameCommand(state, order));
      commands.push(order);
      if (state.turn === 3 && !resumed) {
        let raw = '';
        const storage = {
          getItem: () => raw,
          setItem: (_key: string, text: string) => {
            raw = text;
          },
          removeItem: () => {},
        };
        valueOf(saveGame(storage, 'test', { mapId: map.id, difficulty: 'normal', initialState: initial, commands, gameState: state }));
        const saved = valueOf(parseSavedGame(raw));
        expect(saved.gameState).toEqual(state);
        expect(scenarioForState(saved.gameState)).toEqual(map);
        state = saved.gameState;
        resumed = true;
      }
    }
    expect(resumed).toBe(true);
    expect(state.winner).toBe('red');
    expect(state.turn).toBeLessThanOrEqual(8);
    const replay = valueOf(createReplay({ mapId: map.id, difficulty: 'normal', initialState: initial, commands }));
    expect(valueOf(parseReplay(valueOf(serializeReplay(replay)))).finalState).toEqual(state);
  });
});
