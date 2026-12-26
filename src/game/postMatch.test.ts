import { describe, expect, it } from 'vitest';
import { BattleHistory } from './battleHistory';
import { createScenarioInitialState, maps, operationScenarios } from './maps';
import { force, operation, valueOf } from './operations.fixture';
import { classicPostMatch } from './postMatchClassic';
import { applyGameCommand, type GameCommand } from './session';
import { createBoard, createGameState } from './state';
import { combinedTactics, initialTactics } from './tactics';
import type { GameState, Unit } from './types';
import { unitCost } from './units';
import { decisionStanding } from './victory';

function battle(units: Unit[]): GameState {
  return { ...createGameState(createBoard(9, 6, { kind: 'road' }), 9), units, ruleVersion: 13, tactics: initialTactics({ ...combinedTactics }, 1) };
}

function review(initial: GameState, commands: GameCommand[]) {
  let state = initial;
  const stats = classicPostMatch(initial);
  for (const command of commands) {
    const after = valueOf(applyGameCommand(state, command));
    stats.advance(state, after, command);
    state = after;
  }
  return stats.snapshot();
}

describe('post-match command statistics', () => {
  it('matches HP-adjusted strength and properties on each classic and operation map', () => {
    for (const scenario of [...maps, ...operationScenarios]) {
      const initial = createScenarioInitialState(scenario);
      const before = structuredClone(initial);
      const report = review(initial, [{ type: 'endTurn' }]);
      for (const row of report.trend[0]!.armies) {
        const standing = decisionStanding(initial, row.army);
        expect(row).toMatchObject({ value: standing.unitValue / 100, sites: standing.properties });
      }
      expect(initial).toEqual(before);
    }
  });

  it('counts real opening and subsequent income independently of grants and spending, and only completed captures', () => {
    const initial = createScenarioInitialState(
      operation({
        startingGold: 8000,
        firstPlayerBonus: 3000,
        secondPlayerBonus: 5000,
        board: {
          width: 8,
          height: 4,
          cells: [
            [0, 0, 'factory', 'red'],
            [0, 1, 'city'],
            [7, 0, 'city', 'blue'],
          ],
        },
        victoryConditions: [{ type: 'survive', untilTurn: 50 }],
      }),
    );
    const commands: GameCommand[] = [
      { type: 'capture', unitId: 'r1' },
      { type: 'produce', factory: { x: 0, y: 0 }, kind: 'infantry' },
      { type: 'endTurn' },
      { type: 'endTurn' },
      { type: 'capture', unitId: 'r1' },
      { type: 'endTurn' },
      { type: 'endTurn' },
    ];
    const stats = classicPostMatch(initial);
    const history = new BattleHistory(initial, commands, stats);
    expect(valueOf(history.analysis(commands.length, 'red'))).toBeUndefined();
    expect(stats.snapshot().highlights).toEqual([]);
    valueOf(history.analysis(commands.length, 'all'));
    const report = stats.snapshot();
    expect(report.armies).toMatchObject([
      { army: 'red', income: 4000, captures: 1 },
      { army: 'blue', income: 2000, captures: 0 },
    ]);
    expect(report.armies[0]!.byKind).toContainEqual({ kind: 'infantry', deployed: 2, kills: 0, losses: 0, captures: 1 });
    expect(report.highlights.filter((event) => event.type === 'capture')).toMatchObject([{ index: 5, round: 2, army: 'red', position: { x: 0, y: 1 } }]);
    expect(report.highlights.find((event) => event.type === 'turning')).toEqual({
      type: 'turning',
      index: 2,
      round: 1,
      army: 'red',
      kind: 'infantry',
      position: { x: 0, y: 0 },
      damage: 0,
      kills: 0,
      swing: unitCost('infantry'),
    });
    expect(report.awards).toContainEqual({ type: 'captures', army: 'red', id: 'r1', kind: 'infantry', value: 1 });
    expect(report.awards.find((award) => award.type === 'survival')?.value).toBe(3);
    expect(report.trend.at(-1)?.armies[0]).toMatchObject({ gold: 14000, units: 4, sites: 2, income: 2000 });
    valueOf(history.analysis(2, 'all'));
    expect(stats.snapshot().armies[0]).toMatchObject({ captures: 0, income: 1000 });
    expect(stats.snapshot().awards.find((award) => award.type === 'captures')).toBeUndefined();
    valueOf(history.analysis(commands.length, 'all'));
    expect(stats.snapshot()).toEqual(report);
  });

  it('credits the transport kill once but charges replacement costs for its cargo as well', () => {
    const initial = battle([
      force('r1', 'tank', 1, 1),
      force('b1', 'apc', 2, 1, { owner: 'blue', hp: 1 }),
      { ...force('cargo', 'infantry', 2, 1, { owner: 'blue' }), position: undefined, embarkedIn: 'b1' },
    ]);
    const report = review(initial, [{ type: 'attack', unitId: 'r1', targetId: 'b1' }]);
    expect(report.armies).toMatchObject([
      { kills: 1, losses: 0, byKind: [{ kind: 'tank', kills: 1 }] },
      { kills: 0, losses: 2, lossCost: unitCost('apc') + unitCost('infantry'), byKind: [{ losses: 1 }, { losses: 1 }] },
    ]);
    expect(report.highlights).toMatchObject([
      { type: 'battle', index: 1, kills: 1, damage: 1, army: 'red', target: 'blue' },
      { type: 'turning', index: 1, swing: unitCost('apc') / 100 + unitCost('infantry') },
    ]);
    expect(report.awards).toContainEqual({ type: 'kills', army: 'red', kind: 'tank', id: 'r1', value: 1 });
  });

  it('credits both simultaneous casualties and uses the actual ambusher, not the moving unit', () => {
    const draw = battle([force('r1', 'infantry', 1, 2, { hp: 1 }), force('b1', 'infantry', 2, 2, { owner: 'blue', hp: 1 })]);
    const report = review(draw, [{ type: 'attack', unitId: 'r1', targetId: 'b1' }]);
    expect(report.armies.map((a) => [a.kills, a.losses])).toEqual([
      [1, 1],
      [1, 1],
    ]);
    expect(report.highlights).toMatchObject([{ type: 'battle', index: 1, kills: 2, damage: 2, swing: 0 }]);

    const ambush = battle([force('r1', 'tank', 0, 2, { hp: 1 }), force('b1', 'infantry', 5, 2, { owner: 'blue' })]);
    ambush.activePlayer = 'blue';
    const surprise = review(ambush, [{ type: 'ambush', unitId: 'b1' }, { type: 'endTurn' }, { type: 'move', unitId: 'r1', destination: { x: 5, y: 2 } }]);
    expect(surprise.armies).toMatchObject([
      { army: 'red', losses: 1, kills: 0 },
      { army: 'blue', kills: 1 },
    ]);
    expect(surprise.highlights[0]).toMatchObject({ index: 3, army: 'blue', target: 'red', position: { x: 4, y: 2 }, type: 'battle' });
  });

  it('excludes merging and evacuation, and assigns no kill for fuel exhaustion', () => {
    const merge = battle([force('x', 'infantry', 0, 0), force('y', 'infantry', 0, 1), force('z', 'infantry', 6, 1, { owner: 'blue' })]);
    const merged = review(merge, [{ type: 'merge', unitId: 'x', targetId: 'y' }]);
    expect(merged.armies[0]).toMatchObject({ losses: 0, lossCost: 0 });
    expect(merged.highlights).toEqual([]);
    const evacuation = createScenarioInitialState(operation());
    evacuation.units[0]!.position = { x: 3, y: 1 };
    expect(review(evacuation, [{ type: 'evacuate', unitId: 'r1' }]).armies[0]).toMatchObject({ losses: 0, lossCost: 0 });
    const exhausted = battle([force('r1', 'infantry', 0, 2), force('b1', 'fighter', 6, 1, { owner: 'blue', fuel: 1 })]);
    exhausted.turn = 2;
    const crash = review(exhausted, [{ type: 'endTurn' }]);
    expect(crash.armies).toMatchObject([{ kills: 0 }, { losses: 1, lossCost: unitCost('fighter') }]);
    expect(crash.awards.some((award) => award.type === 'kills')).toBe(false);
  });

  it('retains the opening, intermediate rounds and last frame of a long replay within a fixed sample budget', () => {
    const initial = createScenarioInitialState(
      operation({
        victoryConditions: [{ type: 'survive', untilTurn: 1000 }],
        defeatConditions: [{ type: 'survive', untilTurn: 1001 }],
      }),
    );
    const report = review(
      initial,
      Array.from({ length: 1300 }, () => ({ type: 'endTurn' })),
    );
    expect(report.trend.length).toBeLessThanOrEqual(256);
    expect(report.trend[0]).toMatchObject({ index: 0, round: 1 });
    expect(report.trend.at(-1)).toMatchObject({ index: 1300, round: 651 });
    expect(report.trend.some((point) => point.round > 300 && point.round < 350)).toBe(true);
  });
});
