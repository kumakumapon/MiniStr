import { expect, it } from 'vitest';
import { createScenarioInitialState, scenarioById, scenarioForState, scenarioHistory } from './maps';
import { operationRevision } from './operationRecords';
import { valueOf } from './operations.fixture';
import { createReplay, parseReplay } from './replay';
import { applyGameCommand, parseSavedGame, replayCommands, SAVE_SCHEMA_VERSION, type GameCommand } from './session';
import { tacticalScenario } from './tacticalMaps';

it('keeps both supply depots on opposite sides of a mountain wall with a two-lane pass', () => {
  const scenario = tacticalScenario(scenarioById('supply-ridge')!);
  const { terrain } = scenario.board;
  for (let y = 0; y < terrain.length; y++) {
    const kind = y === 6 || y === 7 ? 'road' : 'mountain';
    expect(terrain[y]!.slice(8, 10).map((tile) => tile.kind)).toEqual([kind, kind]);
  }
  expect(terrain[5]![7]).toMatchObject({ kind: 'supplyDepot', owner: 'red' });
  expect(terrain[8]![10]).toMatchObject({ kind: 'supplyDepot', owner: 'blue' });
});

it('places encircling units on three sides of Red and covers both eastern passes', () => {
  const scenario = tacticalScenario(scenarioById('encirclement-breakout')!);
  const red = scenario.initialUnits.filter(({ owner }) => owner === 'red');
  const blue = scenario.initialUnits.filter(({ owner }) => owner === 'blue');
  expect(blue.some(({ x, y }) => x < 8 && y < Math.min(...red.map((unit) => unit.y)))).toBe(true);
  expect(blue.some(({ x, y }) => x < 8 && y > Math.max(...red.map((unit) => unit.y)))).toBe(true);
  for (const [x, y] of [
    [10, 3],
    [9, 8],
  ] as const) {
    expect(scenario.board.terrain[y]![8]!.kind).toBe('road');
    expect(blue).toContainEqual({ kind: 'tank', owner: 'blue', x, y });
  }
});

it('scores in neutral ports connected directly to opposite shores', () => {
  const scenario = tacticalScenario(scenarioById('control-coast')!);
  const { terrain } = scenario.board;
  expect(scenario.victoryConditions).toEqual([
    {
      type: 'control',
      positions: [
        { x: 6, y: 2 },
        { x: 9, y: 9 },
      ],
      target: 12,
    },
  ]);
  expect(scenario.defeatConditions).toEqual(scenario.victoryConditions);
  expect(terrain[2]![6]!.kind).toBe('port');
  expect(terrain[2]![6]!.owner).toBeUndefined();
  expect(terrain[1]![6]!.kind).toBe('sea');
  expect(terrain[9]![9]!.kind).toBe('port');
  expect(terrain[9]![9]!.owner).toBeUndefined();
  expect(terrain[10]![9]!.kind).toBe('sea');
  expect(scenario.initialUnits.filter(({ kind }) => kind === 'battleship').map(({ owner }) => owner)).toEqual(['red', 'blue']);
});

it.each(['supply-ridge', 'encirclement-breakout', 'control-coast'])('restores %s from the original save and replay and uses it for a rematch', (mapId) => {
  const legacy = scenarioHistory(mapId)[0]!;
  const latest = scenarioById(mapId)!;
  expect(operationRevision(latest)).not.toBe(operationRevision(legacy));
  const initialState = createScenarioInitialState(legacy);
  const commands: GameCommand[] =
    mapId === 'control-coast'
      ? [
          { type: 'move', unitId: 'r1', destination: { x: 6, y: 5 } },
          { type: 'capture', unitId: 'r1' },
          { type: 'endTurn' },
          { type: 'endTurn' },
          { type: 'capture', unitId: 'r1' },
        ]
      : [{ type: 'endTurn' }, { type: 'endTurn' }];
  let gameState = valueOf(replayCommands(initialState, commands));
  const withoutSnapshot = (state: typeof initialState) => ({ ...state, scenarioSnapshot: undefined });
  const save = { schemaVersion: SAVE_SCHEMA_VERSION, mapId, difficulty: 'normal', savedAt: '2026-12-08T00:00:00.000Z', commands, initialState, gameState };
  const saved = valueOf(parseSavedGame(JSON.stringify({ ...save, initialState: withoutSnapshot(initialState), gameState: withoutSnapshot(gameState) })));
  expect(saved.initialState).toEqual(initialState);
  expect(saved.gameState).toEqual(gameState);
  expect(createScenarioInitialState(scenarioForState(saved.initialState)!)).toEqual(initialState);
  while (!gameState.winner && !gameState.draw && gameState.turn <= 60) {
    const command = { type: 'endTurn' } as const;
    commands.push(command);
    gameState = valueOf(applyGameCommand(gameState, command));
  }
  const replay = valueOf(createReplay({ mapId, difficulty: 'normal', initialState, commands }));
  expect(valueOf(parseReplay(JSON.stringify({ ...replay, initialState: withoutSnapshot(initialState), finalState: withoutSnapshot(replay.finalState) })))).toEqual(replay);
});
