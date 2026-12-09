import { inspectAsymmetricMap } from './asymmetricMapInspection';
import { DAILY_D2_TEMPLATES, type DailyD2Options } from './dailyTerrainD2';
import { dailyD5Scenario } from './dailyTerrainD5';
import { loadScenarioDefinitions, scenarioDefinitionToData, type ScenarioDefinition, type VictoryCondition } from './maps';
import { positionKey } from './terrain';
import type { GameResult } from './types';

/** Ridge Pass keeps the d5 ridge and gives each pass a defended foothold. */
export function dailyD6Scenario(options: Omit<DailyD2Options, 'template'>): GameResult<ScenarioDefinition> {
  const baseline = dailyD5Scenario({ ...options, template: 'ridge-pass' });
  if (!baseline.ok) return baseline;
  const scenario = scenarioDefinitionToData(baseline.value);
  const { width, height, cells } = scenario.board;
  const blueCapital = cells.find(([, , kind, owner]) => kind === 'capital' && owner === 'blue')!;
  const [, homeY] = blueCapital;
  const ridge = Math.floor(width / 2);
  const side = blueCapital[0] > ridge ? 1 : -1;
  const x = ridge + 3 * side;
  const goals = [2, height - 3].map((y) => ({ x, y })).sort((left, right) => Math.abs(left.y - homeY) - Math.abs(right.y - homeY));
  const holds: VictoryCondition[] = goals.map((position) => ({ type: 'hold', positions: [position], turns: 3, requireOwnership: true, groundOnly: true }));
  const occupied = new Set(scenario.initialUnits.map(positionKey));
  const guards = new Map(
    (['infantry', 'mech'] as const).map((kind, index) => {
      const goal = goals[index]!;
      return [kind, { x: goal.x + side, y: goal.y }];
    }),
  );
  const initialUnits = scenario.initialUnits.map((unit) => {
    const guard = unit.owner === 'blue' && (unit.kind === 'infantry' || unit.kind === 'mech') ? guards.get(unit.kind) : undefined;
    // Some small maps already place a defender beside the pass.
    return guard && !occupied.has(positionKey(guard)) ? { ...unit, ...guard } : unit;
  });
  const loaded = loadScenarioDefinitions([
    {
      ...scenario,
      id: scenario.id.replace('daily-d5-', 'daily-d6-'),
      briefing: '峠を越えた先の町をどちらか一つ占領し、地上部隊で3手番連続保持せよ。敵司令部の占領や敵軍の全滅でも勝利する。',
      initialUnits,
      board: {
        ...scenario.board,
        cells: [...cells.filter(([tileX, tileY]) => !goals.some(({ x, y }) => tileX === x && tileY === y)), ...goals.map(({ x, y }) => [x, y, 'city'] as const)],
      },
      victoryConditions: [...holds, ...scenario.victoryConditions],
    },
  ]);
  if (!loaded.ok) return loaded;
  const result = loaded.value[0]!;
  const [minimumForceRatio, maximumForceRatio] = DAILY_D2_TEMPLATES['ridge-pass'].force;
  const errors = inspectAsymmetricMap(result, { attacker: 'red', minimumForceRatio, maximumForceRatio, minimumApproaches: 2 });
  return errors.length ? { ok: false, error: errors.join(' ') } : { ok: true, value: result };
}
