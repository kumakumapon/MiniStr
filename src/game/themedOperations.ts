import { authoredTerrain, stationedUnits } from './authoredTerrain';
import type { ScenarioData } from './maps';
import { standaloneOperationData } from './standaloneOperations';
import { controlOperationData } from './controlOperations';
import { frontlineOperationData } from './frontlineOperations';

const supply = frontlineOperationData.find(({ id }) => id === 'supply-ridge')!;
const breakout = standaloneOperationData.find(({ id }) => id === 'encirclement-breakout')!;
const coast = controlOperationData.find(({ id }) => id === 'control-coast')!;

/** The original operation definitions remain available to saves without a scenario snapshot. */
export const legacyThemedOperationData: readonly ScenarioData[] = [supply, breakout, coast];

function supplyPass(): ScenarioData {
  const { width, height, cells } = supply.board;
  const terrain = authoredTerrain(width, height);
  terrain.cells(cells);
  terrain.area('mountain', 8, 0, 9, 5);
  terrain.area('mountain', 8, 8, 9, 13);
  return {
    ...supply,
    briefing: '中央の山壁を抜ける二車線の峠が両軍の補給所を結ぶ。' + supply.briefing,
    board: terrain.board(),
  };
}

function surroundedExit(): ScenarioData {
  return {
    ...breakout,
    briefing:
      '青軍は北と南から赤軍を囲み、東の二つの山間路を戦車で守る。指定部隊 r1・r2・r3 のうち2部隊を東側の脱出地点 (15, 5)・(15, 8) から撤退させよ。前衛で通路を開き、補給しながら脱出する。移動後も未行動なら「撤退」を実行できる。生還可能な対象が2部隊未満になると敗北。',
    initialUnits: [
      ...breakout.initialUnits.filter(({ owner }) => owner === 'red'),
      ...stationedUnits('blue', [
        ['tank', 10, 3],
        ['tank', 9, 8],
        ['infantry', 6, 1],
        ['artillery', 4, 11],
      ]),
    ],
  };
}

function coastalPorts(): ScenarioData {
  const { width, height, cells } = coast.board;
  const terrain = authoredTerrain(width, height);
  terrain.cells(cells.filter(([x, y]) => (x !== 6 || y !== 5) && (x !== 9 || y !== 6)));
  terrain.area('road', 6, 3, 6, 5);
  terrain.area('road', 9, 6, 9, 8);
  terrain.cells([
    [6, 2, 'port'],
    [9, 9, 'port'],
  ]);
  const control = {
    type: 'control' as const,
    positions: [
      { x: 6, y: 2 },
      { x: 9, y: 9 },
    ],
    target: 12,
  };
  // Place the lead infantry within move range of their shore's port in the opening round.
  const landForces = coast.initialUnits.map((unit) => {
    if (unit.kind !== 'infantry') return unit;
    if (unit.owner === 'red' && unit.x === 4 && unit.y === 4) return { ...unit, x: 5 };
    if (unit.owner === 'blue' && unit.x === 11 && unit.y === 7) return { ...unit, y: 8 };
    return unit;
  });
  return {
    ...coast,
    firstPlayerBonus: 1000,
    briefing:
      '北岸と南岸の中立港 (7, 3)・(10, 10) を争う。両軍の手番終了後、所有する目標港ごとに1点を獲得する。常駐部隊は不要。12点に到達すると勝利し、同時到達は高得点側が勝利、同点は継続する。拠点の所有と得点は両軍に公開。歩兵を街道から両岸へ進め、港の補給と艦砲で占領を支援せよ。',
    board: terrain.board(),
    initialUnits: [...landForces, ...stationedUnits('red', [['battleship', 5, 1]]), ...stationedUnits('blue', [['battleship', 10, 10]])],
    victoryConditions: [control],
    defeatConditions: [control],
  };
}

const themedOperations = new Map([supplyPass(), surroundedExit(), coastalPorts()].map((scenario) => [scenario.id, scenario]));

export function reviseThemedOperations(scenarios: readonly ScenarioData[]): ScenarioData[] {
  return scenarios.map((scenario) => themedOperations.get(scenario.id) ?? scenario);
}

export function isThemedOperation(id: string, briefing: string): boolean {
  return themedOperations.get(id)?.briefing === briefing;
}
