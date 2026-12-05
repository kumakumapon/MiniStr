import { expect, it } from 'vitest';
import { createCampaignProgress, NORTH_CORRIDOR_ID, recordCampaignVictory } from './campaign';
import { createCampaignScenario, isNorthCorridorDeployment } from './campaignOperations';
import { createScenarioInitialState, northCorridorSeaAirScenario, seaAirTrainingScenario } from './maps';
import { valueOf } from './operations.fixture';
import { createReplay, parseReplay, serializeReplay } from './replay';
import { applyGameCommand, loadGame, saveGame, type GameCommand } from './session';
import { SEA_AIR_RULE_VERSION, type GameState } from './types';

const rounds = [{ type: 'endTurn' }, { type: 'endTurn' }] as const;
const storage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
};
const apply = (state: GameState, commands: readonly GameCommand[]) =>
  commands.reduce((current, command) => {
    const next = applyGameCommand(current, command);
    if (!next.ok) throw Error(`Round ${current.turn}, ${JSON.stringify(command)}: ${next.error}`);
    return next.value;
  }, state);

it('lets the sea and air lesson land, launch, capture and replay on the authored board', () => {
  const initial = createScenarioInitialState(seaAirTrainingScenario);
  expect(initial.ruleVersion).toBe(SEA_AIR_RULE_VERSION);
  const commands: GameCommand[] = [
    { type: 'embarkCargo', transportId: 'r2', unitIds: ['r1'] },
    { type: 'embarkCargo', transportId: 'r3', unitIds: ['r4'] },
    ...rounds,
    { type: 'move', unitId: 'r2', destination: { x: 4, y: 4 } },
    { type: 'deployCargo', transportId: 'r2', deployments: [{ unitId: 'r1', destination: { x: 5, y: 4 } }] },
    { type: 'deployCargo', transportId: 'r3', deployments: [{ unitId: 'r4', destination: { x: 4, y: 2 } }] },
    ...rounds,
    { type: 'capture', unitId: 'r1' },
    ...rounds,
    { type: 'capture', unitId: 'r1' },
  ];
  let result = apply(initial, commands);
  for (const pass of rounds)
    if (!result.winner) {
      commands.push(pass);
      result = apply(result, [pass]);
    }
  expect(result.winner).toBe('red');
  expect(result.board.terrain[4]![5]).toMatchObject({ owner: 'red', kind: 'port' });
  expect(result.units.find((unit) => unit.id === 'r4')?.position).toEqual({ x: 4, y: 2 });
  const replay = valueOf(createReplay({ mapId: seaAirTrainingScenario.id, difficulty: 'easy', initialState: initial, commands }));
  expect(valueOf(parseReplay(valueOf(serializeReplay(replay)))).finalState).toEqual(result);
});

it('keeps the convoy objectives and old campaign deployment with a separate sea-and-air opening', () => {
  const start = createCampaignProgress('2026-12-05T12:00:00.000Z', NORTH_CORRIDOR_ID);
  const relay = valueOf(recordCampaignVictory(start, 'north-corridor-relay', 'A'));
  const progress = valueOf(recordCampaignVictory(relay, 'north-corridor-rescue', 'B'));
  const id = northCorridorSeaAirScenario.id;
  const original = valueOf(createCampaignScenario(progress, id));
  const revised = valueOf(createCampaignScenario(progress, id, true));
  expect(revised.victoryConditions).toEqual(original.victoryConditions);
  expect(revised.defeatConditions).toEqual(original.defeatConditions);
  expect(revised.turnLimit).toBe(original.turnLimit);
  expect(isNorthCorridorDeployment(original)).toBe(true);
  expect(isNorthCorridorDeployment(revised)).toBe(true);
  expect(isNorthCorridorDeployment({ ...revised, initialUnits: original.initialUnits })).toBe(false);
  const initial = createScenarioInitialState(revised);
  expect(initial.ruleVersion).toBe(SEA_AIR_RULE_VERSION);
  expect(initial.units.slice(0, 3).map((unit) => [unit.id, unit.kind])).toEqual([
    ['r1', 'landingShip'],
    ['r2', 'landingShip'],
    ['r3', 'landingShip'],
  ]);
  const commands: GameCommand[] = [{ type: 'embarkCargo', transportId: 'r8', unitIds: ['r9'] }, ...rounds];
  const result = apply(initial, commands);
  const store = storage();
  valueOf(saveGame(store, 'convoy', { mapId: revised.id, campaignScenarioId: revised.id, difficulty: 'normal', initialState: initial, gameState: result, commands }));
  expect(valueOf(loadGame(store, ['convoy'])!).gameState).toEqual(result);
});
