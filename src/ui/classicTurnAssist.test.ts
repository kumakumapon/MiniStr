import { expect, it } from 'vitest';
import { BattleHistory } from '../game/battleHistory';
import { northCorridorStages } from '../game/campaign';
import { dailyScenario } from '../game/dailyChallenge';
import { availableScenarios, createScenarioInitialState, northCorridorScenarioById, seaAirTrainingScenario, trainingScenario } from '../game/maps';
import { operation, valueOf } from '../game/operations.fixture';
import type { GameCommand } from '../game/session';
import { ClassicTurnAssist } from './classicTurnAssist';

it('reviews the opening of every classic operation, campaign chapter, training and a daily without changing the game', () => {
  const assist = new ClassicTurnAssist();
  const scenarios = [
    ...availableScenarios(),
    ...northCorridorStages.map((s) => northCorridorScenarioById(s.scenarioId)!),
    trainingScenario,
    seaAirTrainingScenario,
    valueOf(dailyScenario('2026-11-08')),
  ];
  for (const scenario of scenarios) {
    const state = createScenarioInitialState(scenario);
    const before = structuredClone(state);
    const history = new BattleHistory(state, [], assist.reports);
    expect(history.recon(0, state.activePlayer).ok).toBe(true);
    expect(assist.reports.get(state.activePlayer, false).partial, scenario.id).toBe(false);
    for (const side of ['red', 'blue'] as const) {
      const own = state.units.find((u) => u.owner === side && u.position);
      const { units, preview } = assist.options(state, side, own?.id, true, [], [], false);
      expect(
        units.every((u) => u.owner === side),
        scenario.id,
      ).toBe(true);
      if (preview) expect(preview.inspect(preview.moves[0]!), scenario.id).toBeDefined();
    }
    expect(state).toEqual(before);
  }
});
it('reconstructs the viewed turn on undo and removes a future sighting from a changed command prefix', () => {
  const initial = createScenarioInitialState(
    operation({
      initialUnits: [
        { kind: 'infantry', owner: 'red', x: 0, y: 1 },
        { kind: 'tank', owner: 'blue', x: 4, y: 1 },
      ],
      victoryConditions: [{ type: 'survive', untilTurn: 1000 }],
      defeatConditions: [{ type: 'survive', untilTurn: 1001 }],
    }),
  );
  const assist = new ClassicTurnAssist();
  const commands: GameCommand[] = [{ type: 'endTurn' }, { type: 'move', unitId: 'b1', destination: { x: 1, y: 1 } }, { type: 'endTurn' }];
  const history = new BattleHistory(initial, commands, assist.reports);
  const review = (index: number) => {
    expect(history.recon(index, 'red').ok).toBe(true);
    return assist.reports.get('red', false);
  };
  const before = review(0);
  expect(review(3).items.some((i) => i.text.includes('戦車'))).toBe(true);
  expect(review(0)).toEqual(before);
  commands.splice(1, 1);
  expect(review(2).items.some((i) => i.text.includes('戦車'))).toBe(false);
  expect(assist.summary(initial, 'red', false)).toContain('生産可能施設');
});
