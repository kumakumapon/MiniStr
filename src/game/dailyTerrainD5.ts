import { inspectAsymmetricMap } from './asymmetricMapInspection';
import { isPropertyTerrainKind } from './facilities';
import { dailyD2Scenario, DAILY_D2_TEMPLATES, type DailyD2Options, type DailyD2Template } from './dailyTerrainD2';
import { loadScenarioDefinitions, scenarioDefinitionToData, type ScenarioDefinition } from './maps';
import { positionKey } from './terrain';
import type { GameResult, Position, TerrainKind } from './types';

export function dailyTerrainTitle(generation: 'd2' | 'd5' | 'd6', template: DailyD2Template): string {
  return generation === 'd5' && template === 'meeting' ? '沿岸遭遇戦' : DAILY_D2_TEMPLATES[template].title[0];
}

const adjacent = ({ x, y }: Position): Position[] => [
  { x: x - 1, y },
  { x: x + 1, y },
  { x, y: y - 1 },
  { x, y: y + 1 },
];

function mainHold(scenario: ScenarioDefinition): Position | undefined {
  return scenario.victoryConditions.find((condition) => condition.type === 'hold')?.positions[0];
}

function shapeRidge(scenario: ScenarioDefinition, terrain: TerrainKind[][], objective: Position | undefined): boolean {
  const { width, height } = scenario.board;
  const units = new Set(scenario.initialUnits.map(positionKey));
  const ridge = objective?.x ?? Math.floor(width / 2);
  const halfWidth = objective && width === 16 ? 2 : 1;
  const west = ridge - halfWidth;
  const east = ridge + halfWidth;
  const passes = new Set([2, height - 3, ...(objective ? [objective.y] : [])]);
  const canPaint = (x: number, y: number) => !isPropertyTerrainKind(terrain[y]![x]!) && !units.has(positionKey({ x, y }));
  for (let y = 0; y < height; y++) {
    if (passes.has(y)) {
      for (let x = west - 2; x <= east + 2; x++) if (!isPropertyTerrainKind(terrain[y]![x]!)) terrain[y]![x] = 'road';
      continue;
    }
    for (let x = west; x <= east; x++) if (canPaint(x, y)) terrain[y]![x] = 'mountain';
    // A fixed formation or facility may intersect the ridge. Keep it accessible
    // by cutting only the shorter spur, taking advantage of adjacent sites.
    const row = terrain[y]!;
    for (let x = west + 1; x < east; x++) {
      if (canPaint(x, y)) continue;
      const left = row.slice(west, x).filter((kind) => kind === 'mountain').length;
      const right = row.slice(x + 1, east + 1).filter((kind) => kind === 'mountain').length;
      for (let spur = left <= right ? west : x + 1; spur < (left <= right ? x : east + 1); spur++) if (row[spur] === 'mountain') row[spur] = 'road';
    }
  }

  const visited = new Set<string>();
  let largest = 0;
  for (let y = 0; y < height; y++) {
    for (let x = west; x <= east; x++) {
      const start = { x, y };
      if (terrain[y]![x] !== 'mountain' || visited.has(positionKey(start))) continue;
      visited.add(positionKey(start));
      const group = [start];
      for (const cell of group) {
        for (const next of adjacent(cell)) {
          if (next.x < west || next.x > east || terrain[next.y]?.[next.x] !== 'mountain' || visited.has(positionKey(next))) continue;
          visited.add(positionKey(next));
          group.push(next);
        }
      }
      largest = Math.max(largest, group.length);
    }
  }
  const crossingRows = terrain.filter((row) => row.slice(west, east + 1).every((kind) => kind !== 'mountain')).length;
  return crossingRows === passes.size && largest >= Math.ceil(width / 2);
}

function shapeCrossroads(terrain: TerrainKind[][], center: Position): boolean {
  for (const endpoint of adjacent(center)) {
    const dx = endpoint.x - center.x;
    const dy = endpoint.y - center.y;
    for (let distance = 1; distance <= 3; distance++) {
      const x = center.x + dx * distance;
      const y = center.y + dy * distance;
      const kind = terrain[y]?.[x];
      if (kind === undefined || isPropertyTerrainKind(kind)) break;
      terrain[y]![x] = 'road';
    }
  }
  return adjacent(center).filter(({ x, y }) => terrain[y]?.[x] === 'road').length >= 3;
}

function terrainBriefing(template: DailyD2Template, briefing: string): string {
  switch (template) {
    case 'ridge-pass':
      return '稜線を越える2本の峠から進軍し、敵の司令部を占領するか、敵軍を全滅させる。';
    case 'high-ground':
      return '稜線の中央道にある高地の町を占領し、2手番続けて地上部隊で保持する。';
    case 'crossroads-hold':
      return briefing.replace('指定の町', '街道が交わる町');
    case 'meeting':
      return '海岸沿いの街道と港を使い、敵の司令部を占領するか、敵軍を全滅させる。';
    default:
      return briefing;
  }
}

/** Derive the new board from the frozen d2 opening so unchanged sites and dates can be compared directly. */
export function dailyD5Scenario(options: DailyD2Options): GameResult<ScenarioDefinition> {
  const compact = options.date.replaceAll('-', '');
  const previous = dailyD2Scenario(options);
  if (!previous.ok) return previous;
  const { template } = options;
  const scenario = {
    ...previous.value,
    id: `daily-d5-${compact}-${template}`,
    name: dailyTerrainTitle('d5', template),
    briefing: terrainBriefing(template, previous.value.briefing),
  };
  if (template !== 'ridge-pass' && template !== 'high-ground' && template !== 'crossroads-hold') return { ok: true, value: scenario };
  const baseline = scenarioDefinitionToData(scenario);
  const terrain = scenario.board.terrain.map((row) => row.map((tile) => tile.kind));
  const objective = mainHold(scenario);
  if ((template === 'ridge-pass' || template === 'high-ground') && !shapeRidge(scenario, terrain, template === 'high-ground' ? objective : undefined))
    return { ok: false, error: '稜線に所定の峠がありません。' };
  if (template === 'crossroads-hold' && (!objective || !shapeCrossroads(terrain, objective))) return { ok: false, error: '目標の町に接続する道路が不足しています。' };
  const cells = terrain.flatMap((row, y) =>
    row.flatMap((kind, x) => {
      const owner = scenario.board.terrain[y]![x]!.owner;
      return kind === 'plain' ? [] : [owner ? ([x, y, kind, owner] as const) : ([x, y, kind] as const)];
    }),
  );
  const loaded = loadScenarioDefinitions([{ ...baseline, board: { ...baseline.board, cells } }]);
  if (!loaded.ok) return loaded;
  const result = loaded.value[0]!;
  const spec = DAILY_D2_TEMPLATES[template];
  const errors = inspectAsymmetricMap(result, {
    attacker: spec.role === 'defend' ? 'blue' : 'red',
    minimumForceRatio: spec.force[0],
    maximumForceRatio: spec.force[1],
    minimumApproaches: 2,
  });
  return errors.length ? { ok: false, error: errors.join(' ') } : { ok: true, value: result };
}
