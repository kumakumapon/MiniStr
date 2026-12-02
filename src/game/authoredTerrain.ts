import type { InitialUnit, ScenarioData } from './maps';
import type { PlayerId, TerrainKind, UnitKind } from './types';

type Cell = ScenarioData['board']['cells'][number];
type UnitSite = readonly [UnitKind, number, number];

/** Build fixed terrain from patches and connected lines, then place facilities over it. */
export function authoredTerrain(width: number, height: number, fill: TerrainKind = 'plain') {
  const cells = new Map<string, Cell>();
  const put = ([x, y, kind, owner]: Cell) => {
    cells.set(`${x},${y}`, owner === undefined ? [x, y, kind] : [x, y, kind, owner]);
  };
  return {
    area(kind: TerrainKind, left: number, top: number, right: number, bottom: number) {
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) put([x, y, kind]);
    },
    cells(entries: readonly Cell[]) {
      entries.forEach(put);
    },
    board(): ScenarioData['board'] {
      return { width, height, fill, cells: [...cells.values()] };
    },
  };
}

export function stationedUnits(owner: PlayerId, entries: readonly UnitSite[]): InitialUnit[] {
  return entries.map(([kind, x, y]) => ({ kind, owner, x, y }));
}
