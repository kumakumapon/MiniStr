import { expect, it } from 'vitest';
import { inspectAsymmetricMap } from './asymmetricMapInspection';
import { dailyScenario } from './dailyChallenge';
import { valueOf } from './operations.fixture';

const limits = { attacker: 'red', minimumForceRatio: 0.5, maximumForceRatio: 2, minimumApproaches: 2 } as const;

it('distinguishes accessible objectives from a route with a single blocking tile', () => {
  const scenario = valueOf(dailyScenario('2026-12-03'));
  expect(inspectAsymmetricMap(scenario, limits)).toEqual([]);
  const x = Math.floor(scenario.board.width / 2);
  const y = Math.floor(scenario.board.height / 2);
  for (const [rowIndex, row] of scenario.board.terrain.entries()) if (rowIndex !== y) row[x] = { kind: 'sea' };
  expect(inspectAsymmetricMap(scenario, limits)).toContain('守備地点への進路が不足しています。');
  expect(inspectAsymmetricMap(scenario, { ...limits, minimumApproaches: 1 })).not.toContain('守備地点への進路が不足しています。');
  scenario.turnLimit = 1;
  expect(inspectAsymmetricMap(scenario, limits)).toContain('作戦目標までの移動時間が期限の6割を超えています。');
});

it('detects a separated harbour, an isolated deployment, and mismatched budgets', () => {
  const scenario = valueOf(dailyScenario('2026-12-11'));
  const board = scenario.board;
  const x = Math.floor(board.width / 2),
    y = Math.floor(board.height / 2);
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const)
    board.terrain[y + dy]![x + dx] = { kind: 'plain' };
  board.terrain[y]![x] = { kind: 'port' };
  scenario.initialUnits = scenario.initialUnits.filter((unit) => unit.owner === 'red');
  scenario.initialUnits[0]!.x = 0;
  scenario.initialUnits[0]!.y = 0;
  for (const row of board.terrain) for (const tile of row) if (tile.owner === 'blue' && tile.kind !== 'capital') delete tile.owner;
  expect(inspectAsymmetricMap(scenario, limits)).toEqual(
    expect.arrayContaining(['港または艦船を結ぶ航路がありません。', '初期部隊が孤立しています。', '初期兵力の価値比が範囲外です。', '初期収入比が範囲外です。']),
  );
  for (const row of board.terrain) for (const tile of row) if (tile.kind === 'capital') tile.kind = 'plain';
  expect(inspectAsymmetricMap(scenario, limits)).toEqual(['両軍の司令部が必要です。']);
});
