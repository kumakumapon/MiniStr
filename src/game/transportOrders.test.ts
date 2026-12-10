import { describe, expect, it } from 'vitest';
import { visibleEnemies } from './fog';
import { createScenarioInitialState, seaAirTrainingScenario, trainingScenario } from './maps';
import { applyGameCommand, parseSavedGame, replayCommands, SAVE_SCHEMA_VERSION, type GameCommand } from './session';
import { createBoard, createGameState } from './state';
import { combinedTactics, initialTactics } from './tactics';
import { resolveTransportLoading, transportLoadingCompanions, transportLoadingOrders, transportUnloadingOrders, withLoadingCompanion } from './transportOrders';
import type { GameResult, GameState, Unit } from './types';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

const unit = (kind: Unit['kind'], id: string, x: number, y: number): Unit => ({
  kind,
  id,
  position: { x, y },
  owner: 'red',
  hp: 100,
  hasMoved: false,
  hasActed: false,
});

describe('board transport orders', () => {
  it('offers one adjacent companion for a move and a single two-passenger command', () => {
    const board = createBoard(6, 4);
    board.terrain[1]![4] = { kind: 'sea' };
    const truck = unit('landingShip', 'r1', 4, 1);
    const infantry = unit('infantry', 'r2', 0, 1);
    const adjacent = unit('mech', 'r3', 4, 2);
    const foreign: Unit = { ...unit('infantry', 'b1', 4, 0), owner: 'blue' };
    const state = { ...createGameState(board), ruleVersion: 15 as const, units: [truck, infantry, adjacent, foreign] };
    const order = transportLoadingOrders(state, infantry)[0]!;
    expect(transportLoadingCompanions(state, order).map(({ id }) => id)).toEqual([adjacent.id]);
    const command = withLoadingCompanion(order.command, adjacent.id);
    const result = value(resolveTransportLoading(state, { ...order, command }));
    expect(result.steps.map((step) => step.command.type)).toEqual(['move', 'embarkCargo']);
    expect(
      result.steps
        .at(-1)!
        .after.units.filter((item) => item.embarkedIn === truck.id)
        .map((item) => item.id),
    ).toEqual([infantry.id, adjacent.id]);
    expect(resolveTransportLoading(state, { ...order, command: withLoadingCompanion(order.command, foreign.id) }).ok).toBe(false);
    expect(transportLoadingCompanions({ ...state, units: [truck, infantry, { ...adjacent, hasActed: true }, foreign] }, order)).toEqual([]);
  });
  it.each([
    ['infantry', 'apc', 'embark'],
    ['infantry', 'transportHelicopter', 'embark'],
    ['infantry', 'landingShip', 'embarkCargo'],
    ['fighter', 'carrier', 'embarkCargo'],
  ] as const)('moves %s and loads %s as two valid replay commands', (passengerKind, transportKind, commandType) => {
    const board = createBoard(5, 3);
    if (transportKind === 'landingShip' || transportKind === 'carrier') board.terrain[1]![4] = { kind: 'sea' };
    const passenger = unit(passengerKind, 'r1', 0, 1);
    const transport = unit(transportKind, 'r2', 4, 1);
    const state = { ...createGameState(board), ruleVersion: 15 as const, units: [passenger, transport] };
    const order = transportLoadingOrders(state, passenger)[0]!;
    expect(order.move).toEqual({ type: 'move', unitId: 'r1', destination: { x: 3, y: 1 } });
    expect(order.command.type).toBe(commandType);
    const result = value(resolveTransportLoading(state, order));
    expect(result.loaded).toBe(true);
    const after = result.steps.at(-1)!.after;
    expect(after.units[0]).toMatchObject({ embarkedIn: 'r2', hasMoved: true, hasActed: true });
    expect(
      value(
        replayCommands(
          state,
          result.steps.map(({ command }) => command),
        ),
      ),
    ).toEqual(after);
    expect(state.units[0]).toMatchObject({ position: { x: 0, y: 1 }, hasMoved: false, hasActed: false });

    const moved: GameState = { ...state, units: [passenger, { ...transport, hasMoved: true }] };
    expect(transportLoadingOrders(moved, passenger)).toEqual([]);
    expect(resolveTransportLoading(moved, order)).toMatchObject({ ok: false });
    expect(moved.units[0]).toEqual(passenger);
  });

  it('commits the original movement encounter but omits loading when a hidden enemy blocks the route', () => {
    const board = createBoard(10, 5);
    board.terrain[2]![9] = { kind: 'sea' };
    const fighter = unit('fighter', 'r1', 0, 2);
    const carrier = unit('carrier', 'r2', 9, 2);
    const blocker: Unit = { ...unit('infantry', 'b1', 5, 2), owner: 'blue' };
    const state = { ...createGameState(board), ruleVersion: 15 as const, units: [fighter, carrier, blocker], tactics: { ...initialTactics(combinedTactics, 1), weatherSeed: 0 } };
    expect(visibleEnemies(state, 'red')).toEqual([]);
    const order = transportLoadingOrders(state, fighter)[0]!;
    expect(order.move?.destination).toEqual({ x: 8, y: 2 });
    const result = value(resolveTransportLoading(state, order));
    expect(result.loaded).toBe(false);
    expect(result.steps).toHaveLength(1);
    const after = result.steps[0]!.after;
    expect(after.units[0]).toMatchObject({ position: { x: 4, y: 2 }, hasMoved: true, hasActed: false });
    expect(after.units[1]).toEqual(carrier);
    expect(visibleEnemies(after, 'red')).toContain(blocker);
    expect(value(replayCommands(state, [order.move!]))).toEqual(after);
  });

  it('offers legal board unloading after the transport moved only when the recorded rules allow it', () => {
    const initial = createScenarioInitialState(trainingScenario);
    expect(initial.ruleVersion).toBe(13);
    const passenger = initial.units[0]!;
    const order = transportLoadingOrders(initial, passenger)[0]!;
    expect(order.move).toBeUndefined();
    const first: GameCommand[] = [order.command, { type: 'endTurn' }, { type: 'endTurn' }, { type: 'move', unitId: 'r2', destination: { x: 1, y: 2 } }];
    for (const ruleVersion of [12, 13] as const) {
      const opening = { ...initial, ruleVersion };
      const state = value(replayCommands(opening, first));
      const saved = value(
        parseSavedGame(
          JSON.stringify({
            schemaVersion: SAVE_SCHEMA_VERSION,
            mapId: trainingScenario.id,
            difficulty: 'easy',
            initialState: opening,
            commands: first,
            gameState: state,
            savedAt: '2026-12-09T00:00:00.000Z',
          }),
        ),
      );
      expect(saved.gameState.ruleVersion).toBe(ruleVersion);
      const unload = transportUnloadingOrders(state, state.units[1]!, state.units[0]!);
      expect(unload.some(({ position }) => position.x === 0 && position.y === 2)).toBe(ruleVersion === 13);
      const disembark: GameCommand = { type: 'disembark', transportId: 'r2', destination: { x: 0, y: 2 } };
      expect(applyGameCommand(state, disembark).ok).toBe(ruleVersion === 13);
      if (ruleVersion === 13) expect(value(replayCommands(opening, [...first, disembark])).units[0]).toMatchObject({ position: { x: 0, y: 2 }, hasActed: true });
    }
  });

  it('can win the sea and air practice by landing, capturing, then holding the island port', () => {
    const initial = createScenarioInitialState(seaAirTrainingScenario);
    const port = { x: 5, y: 4 };
    const turn: GameCommand[] = [{ type: 'endTurn' }, { type: 'endTurn' }];
    const first: GameCommand[] = [{ type: 'embarkCargo', transportId: 'r2', unitIds: ['r1'] }, ...turn, { type: 'move', unitId: 'r2', destination: { x: 4, y: 4 } }];
    const moved = value(replayCommands(initial, first));
    const landing = transportUnloadingOrders(moved, moved.units[1]!, moved.units[0]!).find(({ position }) => position.x === port.x && position.y === port.y)!;
    const landed = value(replayCommands(initial, [...first, landing.command, ...turn]));
    expect(landed.units[0]?.position).toEqual(port);
    expect(landed.winner).toBeUndefined();
    const occupied = value(replayCommands(landed, [{ type: 'capture', unitId: 'r1' }, ...turn, { type: 'capture', unitId: 'r1' }]));
    expect(occupied.board.terrain[4]?.[5]?.owner).toBe('red');
    expect(occupied.winner).toBeUndefined();
    expect(value(applyGameCommand(occupied, { type: 'endTurn' })).winner).toBe('red');
  });
});
