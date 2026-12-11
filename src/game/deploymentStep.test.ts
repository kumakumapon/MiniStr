import { describe, expect, it } from 'vitest';
import { chooseFourArmyCpuCommand } from '../ai/fourArmyCpu';
import { chooseCpuAction } from '../ai/rules';
import { dailyScenario } from './dailyChallenge';
import { reachablePositions } from './commands';
import { createExpandedBattleMap, latestExpandedBattleLayout } from './expandedBattleMap';
import { parseFourArmyArchive, serializeFourArmyArchive } from './fourArmyArchive';
import { applyFourArmyCommand, createFourArmyState, isFourArmyState, observeFourArmy, type FourArmyCommand } from './fourArmyEngine';
import { createScenarioInitialState, scenarioById } from './maps';
import { applyGameCommand, isGameState, matchesScenarioInitialState, parseSavedGame, saveGame } from './session';
import { createBoard, createGameState } from './state';
import { DEPLOYMENT_TRIAL_RULE_VERSION, FREE_PLAY_DEPLOYMENT_TRIAL_RULE_VERSION, SEA_AIR_RULE_VERSION, type GameResult, type Unit } from './types';
import { withTransportTrial } from './transportTrial';

const unwrap = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const unit = (kind: Unit['kind'], id: string, position?: Unit['position']): Unit => ({
  kind,
  id,
  owner: 'red',
  ...(position ? { position } : {}),
  hp: 100,
  hasMoved: false,
  hasActed: false,
});

describe('optional adjacent deployment step', () => {
  it('lets the classic CPU choose a useful step with the recorded trial rule', () => {
    const board = createBoard(8, 6);
    board.terrain[2]![3] = { kind: 'factory', capturePoints: 20 };
    const infantry = { ...unit('infantry', 'r1', { x: 2, y: 2 }), hasMoved: true, hasActed: true, deploymentStep: true };
    const blue = { ...unit('tank', 'b1', { x: 7, y: 5 }), owner: 'blue' as const };
    const state = { ...createGameState(board), units: [infantry, blue], ruleVersion: FREE_PLAY_DEPLOYMENT_TRIAL_RULE_VERSION };
    const move = chooseCpuAction(state, 'normal');
    expect(move).toEqual({ type: 'move', unitId: infantry.id, destination: { x: 3, y: 2 } });
    expect(unwrap(applyGameCommand(state, move)).units[0]?.deploymentStep).toBe(false);
  });
  it.each(['apc', 'transportHelicopter', 'landingShip'] as const)('uses one normal ground movement after deployment by %s', (kind) => {
    const board = createBoard(9, 5);
    if (kind === 'landingShip') board.terrain[2]![5] = { kind: 'sea' };
    board.terrain[2]![3] = { kind: 'city', capturePoints: 20 };
    const transport = unit(kind, 'r1', { x: 5, y: 2 });
    const infantry = { ...unit('infantry', 'r2'), embarkedIn: transport.id, fuel: 3 };
    const blue = { ...unit('infantry', 'b1', { x: 3, y: 3 }), owner: 'blue' as const };
    const trial = { ...createGameState(board), units: [transport, infantry, blue], ruleVersion: DEPLOYMENT_TRIAL_RULE_VERSION };
    const destination = { x: 4, y: 2 };
    const step = { type: 'move', unitId: infantry.id, destination: { x: 3, y: 2 } } as const;
    const deploy =
      kind === 'landingShip'
        ? { type: 'deployCargo' as const, transportId: transport.id, deployments: [{ unitId: infantry.id, destination }] }
        : { type: 'disembark' as const, transportId: transport.id, destination };
    const landed = unwrap(applyGameCommand(trial, deploy));
    expect(isGameState(landed)).toBe(true);
    expect(landed.units[1]).toMatchObject({ hasMoved: true, hasActed: true, deploymentStep: true, position: destination });
    expect(reachablePositions(landed, infantry.id)).not.toContainEqual({ x: 2, y: 2 });
    expect(applyGameCommand(landed, { ...step, destination: { x: 2, y: 2 } }).ok).toBe(false);
    expect(applyGameCommand(landed, { ...step, destination }).ok).toBe(false);
    expect(applyGameCommand(landed, { type: 'logistics', unitId: infantry.id, order: { priority: true, resource: 'fuel', repair: true } }).ok).toBe(false);
    const moved = unwrap(applyGameCommand(landed, step));
    expect(moved.units[1]).toMatchObject({ fuel: 2, hasActed: true, deploymentStep: false, position: step.destination });
    expect(applyGameCommand(moved, { type: 'capture', unitId: infantry.id }).ok).toBe(false);
    expect(applyGameCommand(moved, { type: 'attack', unitId: infantry.id, targetId: blue.id }).ok).toBe(false);
    expect(applyGameCommand(moved, { ...step, destination }).ok).toBe(false);
    expect(unwrap(applyGameCommand(moved, { type: 'endTurn' })).units[1]?.deploymentStep).toBeUndefined();
    const legacy = unwrap(applyGameCommand({ ...trial, ruleVersion: SEA_AIR_RULE_VERSION }, deploy));
    expect(applyGameCommand(legacy, step).ok).toBe(false);
    expect(isGameState({ ...landed, ruleVersion: SEA_AIR_RULE_VERSION })).toBe(false);
  });

  it('does not give a launched aircraft a second movement', () => {
    const board = createBoard(8, 5);
    board.terrain[2]![5] = { kind: 'sea' };
    const carrier = unit('carrier', 'r1', { x: 5, y: 2 });
    const fighter = { ...unit('fighter', 'r2'), embarkedIn: carrier.id };
    const state = { ...createGameState(board), units: [carrier, fighter], ruleVersion: DEPLOYMENT_TRIAL_RULE_VERSION };
    const next = unwrap(applyGameCommand(state, { type: 'deployCargo', transportId: carrier.id, deployments: [{ unitId: fighter.id, destination: { x: 4, y: 2 } }] }));
    expect(next.units[1]?.deploymentStep).toBeUndefined();
    expect(applyGameCommand(next, { type: 'move', unitId: fighter.id, destination: { x: 3, y: 2 } }).ok).toBe(false);
  });

  it('replays the available and spent step from a multiplayer record and hides it from opponents', () => {
    const map = unwrap(
      createExpandedBattleMap({
        sourceMapId: 'strait',
        participants: ['army1', 'army2'],
        layoutVersion: latestExpandedBattleLayout('strait', 2),
        rules: { version: 2, tactics: true, deploymentMove: 1, transportTrial: 'coastal-beaches-v1' },
      }),
    );
    const start = unwrap(createFourArmyState(map));
    expect(map.board.terrain.flat().some((tile) => tile.kind === 'beach')).toBe(false);
    expect(start.board.terrain.flat().some((tile) => tile.kind === 'beach')).toBe(true);
    const ship = start.units.find((candidate) => candidate.owner === 'army1' && candidate.kind === 'landingShip')!;
    const cargo = start.units.find((candidate) => candidate.embarkedIn === ship.id)!;
    const land: FourArmyCommand = { actor: 'army1', type: 'deployCargo', transportId: ship.id, deployments: [{ unitId: cargo.id, destination: { x: 4, y: 6 } }] };
    const landed = unwrap(applyFourArmyCommand(start, land));
    const resumed = unwrap(parseFourArmyArchive(unwrap(serializeFourArmyArchive(map, [land], landed)))).payload.state;
    expect(resumed.units.find((candidate) => candidate.id === cargo.id)?.deploymentStep).toBe(true);
    expect(unwrap(observeFourArmy(resumed, 'army2')).units.every((candidate) => candidate.deploymentStep === undefined)).toBe(true);

    const move: FourArmyCommand = { actor: 'army1', type: 'move', unitId: cargo.id, destination: { x: 4, y: 5 } };
    const moved = unwrap(applyFourArmyCommand(resumed, move));
    expect(isFourArmyState(moved)).toBe(true);
    expect(unwrap(parseFourArmyArchive(unwrap(serializeFourArmyArchive(map, [land, move], moved)))).payload.state).toEqual(moved);
    expect(moved.units.find((candidate) => candidate.id === cargo.id)?.deploymentStep).toBe(false);
    const onTurn = unwrap(
      observeFourArmy(
        {
          ...landed,
          units: landed.units.map((candidate) => (candidate.owner === 'army1' ? { ...candidate, hasActed: true, hasMoved: true } : candidate)),
          players: { ...landed.players, army1: { ...landed.players.army1, gold: 0 } },
        },
        'army1',
      ),
    );
    const choice = chooseFourArmyCpuCommand(onTurn, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v18');
    expect(choice).toMatchObject({ type: 'move', unitId: cargo.id });
  });

  it('reconstructs a classic trial from a saved map while leaving old and daily records intact', () => {
    const scenario = scenarioById('skirmish')!;
    const initial = { ...createScenarioInitialState(scenario), ruleVersion: FREE_PLAY_DEPLOYMENT_TRIAL_RULE_VERSION };
    const trial = withTransportTrial(initial, 'coastal-beaches-v1');
    const storage = new Map<string, string>();
    const store = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    };
    for (const opening of [initial, trial]) {
      const commands = [{ type: 'endTurn' }] as const;
      const gameState = unwrap(applyGameCommand(opening, commands[0]));
      unwrap(saveGame(store, 'record', { mapId: scenario.id, difficulty: 'normal', initialState: opening, gameState, commands: [...commands] }));
      expect(unwrap(parseSavedGame(storage.get('record')!)).gameState).toEqual(gameState);
    }
    const daily = unwrap(dailyScenario('2025-11-07', 'd1'));
    const dailyOpening = createScenarioInitialState(daily);
    expect(matchesScenarioInitialState(dailyOpening, daily)).toBe(true);
    expect(matchesScenarioInitialState(withTransportTrial({ ...dailyOpening, ruleVersion: SEA_AIR_RULE_VERSION }, 'coastal-beaches-v1'), daily)).toBe(false);
  });
});
