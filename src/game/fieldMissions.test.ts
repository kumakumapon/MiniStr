import { expect, it } from 'vitest';
import { chooseCpuAction } from '../ai/rules';
import { fieldMissions } from './fieldMissions';
import { createScenarioInitialState, type ScenarioDefinition } from './maps';
import { valueOf } from './operations.fixture';
import { createReplay, parseReplay, serializeReplay } from './replay';
import { applyGameCommand, loadGame, MANUAL_SAVE_KEY, replayCommands, saveGame, type GameCommand, type StorageLike } from './session';
import { movementCost } from './terrain';
import { SEA_AIR_RULE_VERSION, type GameState } from './types';
import { victoryReason } from './victory';

const move = (id: number, x: number, y: number): GameCommand => ({ type: 'move', unitId: 'r' + id, destination: { x, y } });
const attack = (id: number, target: number): GameCommand => ({ type: 'attack', unitId: 'r' + id, targetId: 'b' + target });
const evacuate = (id: number): GameCommand => ({ type: 'evacuate', unitId: 'r' + id });

// Red uses only legal player actions. Blue responds to each position with the normal CPU.
function play(scenario: ScenarioDefinition, orders: GameCommand[][]) {
  const initialState: GameState = { ...createScenarioInitialState(scenario), ruleVersion: SEA_AIR_RULE_VERSION };
  let state = initialState;
  const commands: GameCommand[] = [];
  const act = (command: GameCommand) => {
    state = valueOf(applyGameCommand(state, command));
    commands.push(command);
  };
  while (!state.winner && state.turn < 10 && commands.length < 200) {
    for (const action of orders[state.turn - 1] ?? []) act(action);
    if (!state.winner) act({ type: 'endTurn' });
    while (!state.winner && state.activePlayer === 'blue' && commands.length < 200) act(chooseCpuAction(state, 'normal'));
  }
  return { mapId: scenario.id, difficulty: 'normal' as const, initialState, commands, gameState: state };
}

const [rescue, defense, withdrawal] = fieldMissions();

it('offers the same legal deployments, terrain and goals in both languages', () => {
  const translated = fieldMissions(true);
  expect(translated).toHaveLength(3);
  for (const [i, scenario] of fieldMissions().entries()) {
    const { name, briefing } = translated[i]!;
    expect(name + briefing).not.toMatch(/[ぁ-んァ-ヶ一-龯]/);
    expect(translated[i]).toEqual({ ...scenario, name, briefing });
    for (const unit of scenario.initialUnits) expect(Number.isFinite(movementCost(scenario.board, unit, unit.kind))).toBe(true);
  }
});

it('requires pickup across open sea, resumes in flight and wins only on extraction', () => {
  const map = rescue!;
  expect(map.board.terrain.every((row) => row[4]!.kind === 'sea')).toBe(true);
  const result = play(map, [
    [move(3, 4, 2), attack(3, 1), move(2, 6, 4)],
    [{ type: 'embark', unitId: 'r1', transportId: 'r2' }],
    [move(2, 1, 5), { type: 'disembark', transportId: 'r2', destination: { x: 0, y: 5 } }],
    [evacuate(1)],
  ]);
  expect(result.gameState.winner).toBe('red');
  expect(victoryReason(result.gameState)).toBe('escort');
  const cut = result.commands.findIndex((c) => c.type === 'embark') + 1;
  const cargo = valueOf(replayCommands(result.initialState, result.commands.slice(0, cut)));
  expect(cargo.units.find((u) => u.id === 'r1')?.embarkedIn).toBe('r2');
  expect(applyGameCommand(cargo, evacuate(1)).ok).toBe(false);
  let saved: string | null = null;
  const storage: StorageLike = {
    getItem: () => saved,
    setItem: (_, v) => {
      saved = v;
    },
    removeItem: () => {
      saved = null;
    },
  };
  valueOf(saveGame(storage, MANUAL_SAVE_KEY, { ...result, gameState: cargo, commands: result.commands.slice(0, cut) }));
  const restored = valueOf(loadGame(storage)!);
  expect(valueOf(replayCommands(restored.gameState, result.commands.slice(cut)))).toEqual(result.gameState);
});

it('keeps both approaches covered long enough to survive six full rounds', () => {
  const { gameState } = play(defense!, [[move(1, 3, 2), move(2, 3, 6), move(4, 1, 4)]]);
  expect(gameState).toMatchObject({ winner: 'red', turn: 7 });
  expect(victoryReason(gameState)).toBe('survive');
});

it('breaks out through both exits and preserves the two evacuated units on replay', () => {
  const result = play(withdrawal!, [
    [move(4, 3, 3), attack(4, 1), move(5, 7, 5), attack(5, 2), move(1, 4, 3), move(2, 6, 5)],
    [move(4, 2, 1), attack(4, 3), move(5, 7, 6), move(1, 2, 2), move(2, 8, 6)],
    [move(1, 0, 1), evacuate(1), move(2, 10, 7), evacuate(2)],
  ]);
  expect(result.gameState.winner).toBe('red');
  expect(victoryReason(result.gameState)).toBe('withdraw');
  expect(result.gameState.evacuatedUnits?.map((u) => u.id)).toEqual(['r1', 'r2']);
  const { gameState, ...record } = result;
  const replay = valueOf(createReplay(record));
  expect(valueOf(parseReplay(valueOf(serializeReplay(replay)))).finalState).toEqual(gameState);
});

it.each(fieldMissions())('loses $id if the player never responds', (scenario) => {
  const { gameState } = play(scenario, []);
  expect(gameState.winner).toBe('blue');
  if (scenario.turnLimit !== undefined) expect(gameState.turn).toBe(scenario.turnLimit + 1);
  else expect(victoryReason(gameState)).toBe('captureCapital');
});
