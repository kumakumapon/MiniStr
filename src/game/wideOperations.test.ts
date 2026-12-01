import { expect, it } from 'vitest';
import { inspectAsymmetricMap } from './asymmetricMapInspection';
import { createScenarioInitialState, operationScenarios, scenarioDefinitionToData, loadScenarioDefinitions, scenarioHistory } from './maps';
import { inspectGeneratedMap } from './mapGenerator';
import { valueOf } from './operations.fixture';
import { createReplay, parseReplay } from './replay';
import { applyGameCommand, parseSavedGame, replayCommands, SAVE_SCHEMA_VERSION } from './session';
import { ReplayTimeline } from './replayTimeline';
import { tacticalScenario } from './tacticalMaps';
import type { GameCommand } from './session';

it('provides an asymmetric 32×32 operation with independent approaches and the existing objectives', () => {
  const map = operationScenarios.find((map) => map.id === 'wide-front')!;
  const history = scenarioHistory(map.id);
  const old = history[0]!;
  expect(history[1]!.board.terrain[14]![12]!.kind).toBe('plain');
  expect(map.board.terrain[14]![12]!.kind).toBe('forest');
  expect(map.board).toMatchObject({ width: 32, height: 32 });
  expect(inspectGeneratedMap(old)).toEqual([]);
  expect(inspectAsymmetricMap(map, { attacker: 'red', minimumForceRatio: 1, maximumForceRatio: 1, minimumApproaches: 2 })).toEqual([]);
  expect(map.board.terrain[9]![3]!.kind).toBe('mountain');
  expect(map.board.terrain[22]![28]!.kind).toBe('plain');
  expect(tacticalScenario(map).board).toEqual(map.board);
  expect(map.initialUnits).toEqual(old.initialUnits);
  expect(map.victoryConditions).toEqual(old.victoryConditions);
  expect(map.defeatConditions).toEqual(old.defeatConditions);
  expect(valueOf(loadScenarioDefinitions([scenarioDefinitionToData(map)]))[0]).toEqual(map);
  expect(map.decisionRound).toBe(90);
  expect(map.victoryConditions).toContainEqual({
    type: 'control',
    positions: [
      { x: 14, y: 15 },
      { x: 17, y: 16 },
    ],
    target: 20,
  });
});

it.each([0, 1])('restores Wide Front revision %i from a save or replay without a snapshot', (revision) => {
  const mapId = 'wide-front';
  const archived = scenarioHistory(mapId)[revision]!;
  const initialState = createScenarioInitialState(archived);
  const commands: GameCommand[] = [{ type: 'endTurn' }, { type: 'endTurn' }];
  const archivedStart = { ...initialState, scenarioSnapshot: undefined };
  const state = valueOf(replayCommands(initialState, commands));
  const archivedEnd = { ...state, scenarioSnapshot: undefined };
  const saved = valueOf(
    parseSavedGame(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        mapId,
        difficulty: 'normal',
        commands,
        savedAt: '2026-11-30T00:00:00.000Z',
        initialState: archivedStart,
        gameState: archivedEnd,
      }),
    ),
  );
  expect(saved.initialState).toEqual(initialState);
  expect(saved.gameState).toEqual(state);
  const toVictory: GameCommand[] = [
    { type: 'move', unitId: 'r2', destination: { x: 14, y: 12 } },
    ...commands,
    { type: 'move', unitId: 'r2', destination: { x: 14, y: 15 } },
    { type: 'capture', unitId: 'r2' },
    ...commands,
    { type: 'capture', unitId: 'r2' },
  ];
  let finalState = valueOf(replayCommands(initialState, toVictory));
  while (!finalState.winner && finalState.turn <= 25) {
    toVictory.push({ type: 'endTurn' });
    finalState = valueOf(applyGameCommand(finalState, { type: 'endTurn' }));
  }
  const replay = valueOf(createReplay({ mapId, difficulty: 'normal', initialState, commands: toVictory }));
  expect(valueOf(parseReplay(JSON.stringify({ ...replay, initialState: archivedStart, finalState: { ...replay.finalState, scenarioSnapshot: undefined } })))).toEqual(replay);
  expect(operationScenarios.filter((map) => map.id === mapId)).toHaveLength(1);
  expect(operationScenarios.find((map) => map.id === mapId)!.board).not.toEqual(archived.board);
});

it('bounds wide replay checkpoints and preserves seeks after eviction and caller mutation', () => {
  const original = operationScenarios.find((map) => map.id === 'wide-front')!;
  const map = { ...original, id: 'wide-long-test', turnLimit: 1000, victoryConditions: [{ type: 'eliminate' as const }], defeatConditions: [{ type: 'eliminate' as const }] };
  const initialState = createScenarioInitialState(map);
  const commands: GameCommand[] = Array.from({ length: 2000 }, () => ({ type: 'endTurn' }));
  const file = valueOf(createReplay({ mapId: map.id, difficulty: 'normal', initialState, commands }));
  const timeline = new ReplayTimeline(file);
  for (const index of [1200, 100, 1350, 300, 0, 1399]) {
    const actual = valueOf(timeline.seek(index));
    expect(actual).toEqual(valueOf(replayCommands(initialState, commands.slice(0, index))));
    actual.players.red.gold = -1;
    expect(valueOf(timeline.seek(index)).players.red.gold).toBeGreaterThanOrEqual(0);
    expect(timeline['checkpoints'].size).toBeLessThanOrEqual(8);
  }
});
