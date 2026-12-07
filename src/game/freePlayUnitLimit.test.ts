import { expect, it } from 'vitest';
import { chooseCpuAction } from '../ai/rules';
import { unitLimit, validFreePlayUnitCounts } from './facilities';
import { freePlayCapacityData } from './freePlayUnitLimit.fixture';
import { GENERATED_SIZES, generateSymmetricMap } from './mapGenerator';
import { createScenarioInitialState, loadScenarioDefinitions, maps } from './maps';
import { valueOf } from './operations.fixture';
import { createReplay, parseReplay, serializeReplay } from './replay';
import { applyGameCommand, isGameState, parseSavedGame, replayCommands, saveGame, type GameCommand } from './session';
import { createBoard } from './state';
import { FREE_PLAY_RULE_VERSION, FREE_PLAY_UNLIMITED_RULE_VERSION, SEA_AIR_RULE_VERSION, usesFiniteSupplyRules } from './types';

const scenario = valueOf(loadScenarioDefinitions([{ ...freePlayCapacityData, victoryConditions: [{ type: 'survive', untilTurn: 2 }] }]))[0]!;
const embark: GameCommand = { type: 'embark', transportId: 'r2', unitId: 'r1' };
const first: GameCommand = { type: 'produce', kind: 'infantry', factory: { x: 1, y: 0 } };
const second: GameCommand = { ...first, factory: { x: 2, y: 0 } };
const finish: GameCommand[] = [{ type: 'endTurn' }, { type: 'endTurn' }];

it('keeps the board-area limit below 32 and admits the shipped and generated openings', () => {
  expect(unitLimit(createBoard(6, 5), FREE_PLAY_RULE_VERSION)).toBe(10);
  expect(unitLimit(createBoard(12, 10), FREE_PLAY_RULE_VERSION)).toBe(30);
  expect(unitLimit(createBoard(14, 10), FREE_PLAY_RULE_VERSION)).toBe(32);
  expect(unitLimit(createBoard(32, 32), SEA_AIR_RULE_VERSION)).toBe(64);
  for (const size of GENERATED_SIZES) {
    const map = valueOf(generateSymmetricMap({ size, sea: 'none', seed: '40001' }));
    expect(unitLimit(map.board, FREE_PLAY_RULE_VERSION)).toBe(32);
    expect(validFreePlayUnitCounts(map.board, map.initialUnits, FREE_PLAY_RULE_VERSION)).toBe(true);
  }
  for (const map of maps) expect(validFreePlayUnitCounts(map.board, map.initialUnits, FREE_PLAY_RULE_VERSION), map.id).toBe(true);
});

it.each([FREE_PLAY_RULE_VERSION, FREE_PLAY_UNLIMITED_RULE_VERSION])('counts embarked troops and rejects a 33rd unit in rules %i without spending funds', (ruleVersion) => {
  const initial = { ...createScenarioInitialState(scenario), ruleVersion };
  const embarked = valueOf(applyGameCommand(initial, embark));
  expect(embarked.units.find((unit) => unit.id === 'r1')?.embarkedIn).toBe('r2');
  const full = valueOf(applyGameCommand(embarked, first));
  expect(full.units.filter((unit) => unit.owner === 'red')).toHaveLength(32);
  const before = structuredClone(full);
  expect(applyGameCommand(full, second)).toEqual({ ok: false, error: 'Unit limit reached' });
  expect(full).toEqual(before);
  for (const difficulty of ['normal', 'hard'] as const) expect(chooseCpuAction(full, difficulty).type).not.toBe('produce');
  expect(isGameState(full)).toBe(true);
  expect(usesFiniteSupplyRules(full)).toBe(ruleVersion === FREE_PLAY_RULE_VERSION);
  const record = valueOf(createReplay({ mapId: scenario.id, initialState: initial, difficulty: 'normal', commands: [embark, first, ...finish] }));
  expect(valueOf(parseReplay(valueOf(serializeReplay(record)))).finalState).toEqual(valueOf(replayCommands(full, finish)));
});

it('replays and resumes a legacy match with a legal 33rd unit and rejects the same roster tagged as new', () => {
  const initialState = { ...createScenarioInitialState(scenario), ruleVersion: SEA_AIR_RULE_VERSION };
  const commands = [embark, first, second];
  const gameState = valueOf(replayCommands(initialState, commands));
  expect(gameState.units.filter((unit) => unit.owner === 'red')).toHaveLength(33);
  expect(isGameState({ ...gameState, ruleVersion: FREE_PLAY_RULE_VERSION })).toBe(false);
  const saved = valueOf(
    saveGame({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, 'test', { mapId: scenario.id, initialState, commands, gameState, difficulty: 'normal' }),
  );
  expect(valueOf(parseSavedGame(JSON.stringify(saved))).gameState).toEqual(gameState);
  const replay = valueOf(createReplay({ mapId: scenario.id, initialState, difficulty: 'normal', commands: [...commands, ...finish] }));
  expect(valueOf(parseReplay(valueOf(serializeReplay(replay)))).finalState).toEqual(valueOf(replayCommands(gameState, finish)));
});
