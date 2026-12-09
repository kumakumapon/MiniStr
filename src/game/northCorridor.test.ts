import { expect, test } from 'vitest';
import {
  CAMPAIGN_STORAGE_KEY,
  NORTH_CORRIDOR_ID,
  NORTH_CORRIDOR_PROGRESS_KEY,
  campaignStages,
  createCampaignProgress,
  loadCampaignProgress,
  northCorridorStages,
  parseCampaignProgress,
  recordCampaignVictory,
  recordNorthCorridorResult,
  saveCampaignProgress,
} from './campaign';
import { createCampaignScenario, isNorthCorridorDeployment } from './campaignOperations';
import {
  availableScenarios,
  createScenarioInitialState,
  legacyCampaignBase,
  northCorridorScenarioById,
  saveCustomScenario,
  scenarioById,
  scenarioDefinitionToData,
  scenarioHistory,
} from './maps';
import { valueOf } from './operations.fixture';
import { applyGameCommand, parseSavedGame, saveGame, type GameCommand } from './session';
import { movementCost } from './terrain';
import { playCampaignStage } from '../../scripts/campaignHarness';

const start = () => createCampaignProgress(undefined, NORTH_CORRIDOR_ID);
const relay = 'north-corridor-relay';
const rescue = 'north-corridor-rescue';
const attempt = '36900000-0000-4000-8000-000000000001';

test('opens six dedicated chapters in order and round-trips legacy and new progress independently', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value), removeItem: (key: string) => data.delete(key) };
  const legacy = valueOf(recordCampaignVictory(createCampaignProgress(), 'skirmish', 'A'));
  valueOf(saveCampaignProgress(storage, legacy));
  const progress = valueOf(loadCampaignProgress(storage, NORTH_CORRIDOR_ID));
  expect(progress.unlockedScenarioIds).toEqual([relay]);
  expect(createCampaignScenario(progress, rescue).ok).toBe(false);
  const result = playCampaignStage(progress, northCorridorStages[0]!, 'normal');
  const cleared = valueOf(recordNorthCorridorResult(progress, result.finalState, 'A', attempt));
  expect(cleared.unlockedScenarioIds).toEqual([relay, rescue]);
  valueOf(saveCampaignProgress(storage, cleared));
  expect(valueOf(loadCampaignProgress(storage, NORTH_CORRIDOR_ID))).toEqual(cleared);
  expect(data.get(CAMPAIGN_STORAGE_KEY)).toBe(JSON.stringify(legacy));
  expect(parseCampaignProgress(data.get(NORTH_CORRIDOR_PROGRESS_KEY)!).ok).toBe(false);
  expect(parseCampaignProgress(JSON.stringify(legacy), NORTH_CORRIDOR_ID).ok).toBe(false);
  const staleResult = { ...result.finalState, units: [] };
  expect(valueOf(recordNorthCorridorResult(cleared, staleResult, 'S', attempt))).toBe(cleared);
  expect(createCampaignScenario(cleared, rescue).ok).toBe(true);
});

test('accepts only canonical campaign deployments and keeps dedicated IDs out of the normal catalog', () => {
  const chapter = valueOf(createCampaignScenario(start(), relay));
  expect(isNorthCorridorDeployment(chapter)).toBe(true);
  expect(isNorthCorridorDeployment({ ...chapter, victoryConditions: [{ type: 'eliminate' }] })).toBe(false);
  expect(isNorthCorridorDeployment({ ...chapter, firstPlayerBonus: 2000 })).toBe(false);
  const prepared = valueOf(recordCampaignVictory(start(), relay, 'A'));
  prepared.veteransByScenario = { [relay]: [{ kind: 'recon', callsign: 'ROCK', experience: 3 }] };
  const reinforced = valueOf(createCampaignScenario(prepared, rescue));
  expect(reinforced.firstPlayerBonus).toBe(1500);
  expect(reinforced.initialUnits[0]).toMatchObject({ kind: 'recon', callsign: 'ROCK', experience: 3 });
  expect(isNorthCorridorDeployment(reinforced)).toBe(true);
  expect(isNorthCorridorDeployment({ ...reinforced, initialUnits: reinforced.initialUnits.slice(1) })).toBe(false);
  expect(availableScenarios().some((map) => northCorridorStages.some((stage) => stage.scenarioId === map.id))).toBe(false);
  expect(saveCustomScenario({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, scenarioDefinitionToData(chapter)).ok).toBe(false);
});

test.each([...campaignStages.map((stage) => [stage.scenarioId, false] as const), ...northCorridorStages.map((stage) => [stage.scenarioId, true] as const)])(
  '%s has non-symmetric terrain and all starting units can occupy their squares',
  (id, exclusive) => {
    const { board, initialUnits } = (exclusive ? northCorridorScenarioById(id) : scenarioById(id))!;
    for (const unit of initialUnits) expect(Number.isFinite(movementCost(board, unit, unit.kind)), unit.kind).toBe(true);
    for (const [flipX, flipY] of [
      [true, false],
      [false, true],
      [true, true],
    ]) {
      expect(board.terrain.some((row, y) => row.some((tile, x) => tile.kind !== board.terrain[flipY ? board.height - 1 - y : y]![flipX ? board.width - 1 - x : x]!.kind))).toBe(
        true,
      );
    }
    const previous = legacyCampaignBase(id);
    if (previous) {
      const current = scenarioById(id)!;
      expect([board.width, board.height]).toEqual([previous.board.width, previous.board.height]);
      const frozenObjectives = id === 'industrial' ? scenarioHistory(id).at(-1)! : current;
      expect(frozenObjectives.victoryConditions).toEqual(previous.victoryConditions);
      expect(frozenObjectives.defeatConditions).toEqual(previous.defeatConditions);
      expect(frozenObjectives.turnLimit).toEqual(previous.turnLimit);
      expect(availableScenarios().filter((map) => map.id === id)).toEqual([current]);
    }
  },
);

test.each(campaignStages.map((stage) => stage.scenarioId))('restores the pre-revision expanded battle %s from its initial state', (id) => {
  const before = createScenarioInitialState(legacyCampaignBase(id)!);
  const commands: GameCommand[] = [{ type: 'endTurn' }];
  const after = valueOf(applyGameCommand(before, commands[0]!));
  const saved = valueOf(
    saveGame({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, '', {
      mapId: id,
      difficulty: 'normal',
      commands,
      initialState: before,
      gameState: after,
    }),
  );
  const withoutSnapshot = { ...saved, initialState: { ...before, scenarioSnapshot: undefined }, gameState: { ...after, scenarioSnapshot: undefined } };
  expect(valueOf(parseSavedGame(JSON.stringify(withoutSnapshot))).gameState).toEqual(after);
});

test('records chapter identity and attempt identity only for a matching save', () => {
  const initialState = createScenarioInitialState(valueOf(createCampaignScenario(start(), relay)));
  const saved = valueOf(
    saveGame({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, '', {
      mapId: relay,
      campaignScenarioId: relay,
      campaignAttemptId: attempt,
      initialState,
      gameState: initialState,
      difficulty: 'normal',
      commands: [],
    }),
  );
  expect(valueOf(parseSavedGame(JSON.stringify(saved))).campaignAttemptId).toBe(attempt);
  expect(parseSavedGame(JSON.stringify({ ...saved, campaignScenarioId: undefined })).ok).toBe(false);
  expect(parseSavedGame(JSON.stringify({ ...saved, campaignAttemptId: 'invalid' })).ok).toBe(false);
});

test('lands a convoy escort, captures a neutral port, and refuels a transport at that port', () => {
  const port = { x: 9, y: 4 };
  const rounds = [{ type: 'endTurn' }, { type: 'endTurn' }] as const;
  const commands: GameCommand[] = [
    { type: 'move', unitId: 'r3', destination: { x: 5, y: 5 } },
    { type: 'embark', unitId: 'r7', transportId: 'r1' },
    ...rounds,
    { type: 'move', unitId: 'r1', destination: { x: 7, y: 6 } },
    ...rounds,
    { type: 'move', unitId: 'r1', destination: { x: 9, y: 3 } },
    ...rounds,
    { type: 'disembark', transportId: 'r1', destination: port },
    ...rounds,
    { type: 'capture', unitId: 'r7' },
    ...rounds,
    { type: 'capture', unitId: 'r7' },
    ...rounds,
    { type: 'move', unitId: 'r7', destination: { x: 9, y: 5 } },
    { type: 'move', unitId: 'r1', destination: port },
  ];
  const initial = createScenarioInitialState(northCorridorScenarioById('north-corridor-convoy')!);
  const controlled = commands.reduce((state, command) => {
    const result = applyGameCommand(state, command);
    if (!result.ok) throw Error(`Round ${state.turn}, ${JSON.stringify(command)}: ${result.error}`);
    return result.value;
  }, initial);
  const refuelled = rounds.reduce((state, command) => valueOf(applyGameCommand(state, command)), controlled);
  expect(controlled.board.terrain[port.y]![port.x]!.owner).toBe('red');
  expect(refuelled.units.find((unit) => unit.id === 'r1')!.fuel).toBeGreaterThan(controlled.units.find((unit) => unit.id === 'r1')!.fuel!);
});

test.each([
  { id: 'islands', port: { x: 9, y: 4 }, embark: { x: 4, y: 6 }, offshore: { x: 8, y: 4 }, inland: { x: 10, y: 4 } },
  { id: 'landing', port: { x: 8, y: 3 }, embark: { x: 5, y: 3 }, offshore: { x: 7, y: 3 }, inland: { x: 9, y: 3 } },
])('$id permits an infantry landing, port capture, advance inland, and naval resupply', ({ id, port, embark, offshore, inland }) => {
  const initial = createScenarioInitialState(scenarioById(id)!);
  const rounds = [{ type: 'endTurn' }, { type: 'endTurn' }] as const;
  const advance: GameCommand[] = [
    { type: 'move', unitId: 'r1', destination: embark },
    { type: 'embark', unitId: 'r1', transportId: 'r3' },
    ...rounds,
    { type: 'move', unitId: 'r3', destination: offshore },
    ...rounds,
    { type: 'disembark', transportId: 'r3', destination: port },
    ...rounds,
    { type: 'capture', unitId: 'r1' },
    ...rounds,
    { type: 'capture', unitId: 'r1' },
    ...rounds,
    { type: 'move', unitId: 'r1', destination: inland },
    { type: 'move', unitId: 'r3', destination: port },
  ];
  const landed = advance.reduce((state, command) => valueOf(applyGameCommand(state, command)), initial);
  expect(landed.board.terrain[port.y]![port.x]!.owner).toBe('red');
  expect(landed.units.find((unit) => unit.id === 'r1')?.position).toEqual(inland);
  const docked = rounds.reduce((state, command) => valueOf(applyGameCommand(state, command)), landed);
  expect(docked.units.find((unit) => unit.id === 'r3')!.fuel).toBeGreaterThan(landed.units.find((unit) => unit.id === 'r3')!.fuel!);
});
