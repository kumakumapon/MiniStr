import { isPropertyTerrainKind } from './facilities';
import type { ScenarioDefinition } from './maps';
import { movementCost } from './terrain';
import type { PlayerId, Position, UnitKind } from './types';
import { unitDefinitions, unitStats } from './units';

export interface AsymmetricMapLimits {
  attacker: PlayerId;
  minimumForceRatio: number;
  maximumForceRatio: number;
  minimumApproaches: 1 | 2;
}

/** Weighted land or sea routes on a public board, without occupancy. */
function distances(board: ScenarioDefinition['board'], from: Position, kind: UnitKind): number[] {
  const { width, height } = board,
    index = ({ x, y }: Position) => y * width + x;
  const reached = Array<number>(width * height).fill(Infinity),
    queue = [from];
  reached[index(from)] = 0;
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    for (const q of neighbours(p)) {
      const at = index(q);
      if (q.x < 0 || q.x >= width || q.y < 0 || q.y >= height) continue;
      const cost = reached[index(p)]! + movementCost(board, q, kind);
      if (cost >= reached[at]!) continue;
      reached[at] = cost;
      queue.push(q);
    }
  }
  return reached;
}

function neighbours({ x, y }: Position): Position[] {
  return [
    { x: x - 1, y },
    { x: x + 1, y },
    { x, y: y - 1 },
    { x, y: y + 1 },
  ];
}

/** A tile shared by every route would let one unit block the whole approach. */
function hasIndependentApproaches(board: ScenarioDefinition['board'], from: Position, target: Position): boolean {
  const index = ({ x, y }: Position) => y * board.width + x;
  const origin = index(from);
  const targetIndex = index(target);
  const visited = Array<number>(board.width * board.height).fill(0);
  const earliest = visited.slice();
  let time = 0;
  let bottleneck = false;
  const visit = (p: Position, parent: number): boolean => {
    const at = index(p);
    earliest[at] = visited[at] = ++time;
    let containsTarget = at === targetIndex;
    for (const next of neighbours(p)) {
      const child = index(next);
      if (child === parent || !Number.isFinite(movementCost(board, next, 'infantry'))) continue;
      if (!visited[child]) {
        if (visit(next, at)) {
          containsTarget = true;
          if (at !== origin && earliest[child]! >= visited[at]!) bottleneck = true;
        }
        earliest[at] = Math.min(earliest[at]!, earliest[child]!);
      } else earliest[at] = Math.min(earliest[at]!, visited[child]!);
    }
    return containsTarget;
  };
  return visit(from, -1) && !bottleneck;
}

/** Structural guarantees for asymmetry. Battle outcomes are assessed separately. */
export function inspectAsymmetricMap(scenario: ScenarioDefinition, limits: AsymmetricMapLimits): string[] {
  const { board, initialUnits } = scenario;
  const index = ({ x, y }: Position) => y * board.width + x;
  const properties = board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (isPropertyTerrainKind(tile.kind) ? [{ ...tile, x, y }] : [])));
  const red = properties.find((tile) => tile.kind === 'capital' && tile.owner === 'red');
  const blue = properties.find((tile) => tile.kind === 'capital' && tile.owner === 'blue');
  if (!red || !blue) return ['両軍の司令部が必要です。'];
  const errors: string[] = [];
  const attacker = limits.attacker === 'red' ? red : blue,
    defender = limits.attacker === 'red' ? blue : red;
  const land = distances(board, attacker, 'infantry');
  const ports = properties.filter((tile) => tile.kind === 'port');
  const naval = initialUnits.filter((unit) => unitDefinitions[unit.kind].movementProfile === 'sea');
  const sea = ports[0] ?? naval[0];
  const water = sea ? distances(board, sea, 'destroyer') : [];
  const reachable = (p: Position, route: readonly number[]) => Number.isFinite(route[index(p)]);
  if (properties.some((p) => !reachable(p, land))) errors.push('施設へ通じる陸路がありません。');
  if ([...ports, ...naval].some((p) => !reachable(p, water))) errors.push('港または艦船を結ぶ航路がありません。');
  if (initialUnits.some((u) => !Number.isFinite(movementCost(board, u, u.kind)) || (unitDefinitions[u.kind].movementProfile !== 'sea' && !reachable(u, land))))
    errors.push('初期部隊が孤立しています。');
  const deadline = scenario.turnLimit ?? scenario.decisionRound;
  const goals = limits.attacker === 'red' ? scenario.victoryConditions : scenario.defeatConditions;
  const landGoals = goals.flatMap((goal) => ('positions' in goal && goal.type !== 'escort' ? goal.positions : []));
  if (!landGoals.length || goals.some((goal) => goal.type === 'captureCapital')) landGoals.push(defender);
  const landingRoutes = naval.filter((unit) => unit.owner === limits.attacker && unit.kind === 'landingShip').map((ship) => distances(board, ship, 'landingShip'));
  const objectiveTurns = (goal: Position) => {
    const at = index(goal);
    const onFoot = land[at]! / unitStats.infantry.movement;
    return board.terrain[goal.y]![goal.x]!.kind === 'port' ? Math.min(onFoot, ...landingRoutes.map((route) => route[at]! / unitStats.landingShip.movement)) : onFoot;
  };
  if (deadline && landGoals.some((goal) => objectiveTurns(goal) > Math.floor(deadline * 0.6))) errors.push('作戦目標までの移動時間が期限の6割を超えています。');
  if (!reachable(defender, land) || (limits.minimumApproaches === 2 && !hasIndependentApproaches(board, attacker, defender))) errors.push('守備地点への進路が不足しています。');
  const value = (owner: PlayerId) => initialUnits.filter((u) => u.owner === owner).reduce((sum, u) => sum + unitStats[u.kind].cost, 0);
  const ratio = value('red') / value('blue');
  if (!(ratio >= limits.minimumForceRatio && ratio <= limits.maximumForceRatio)) errors.push('初期兵力の価値比が範囲外です。');
  const income = (owner: PlayerId) => properties.filter((p) => p.owner === owner && p.kind !== 'supplyDepot').length;
  const incomeRatio = income('red') / income('blue');
  if (!(incomeRatio >= 0.6 && incomeRatio <= 1.67)) errors.push('初期収入比が範囲外です。');
  for (const condition of scenario.victoryConditions) {
    if (condition.type === 'escort' || condition.type === 'withdraw') {
      const routes = condition.type === 'escort' ? water : land;
      if (condition.positions.some((p) => !reachable(p, routes))) errors.push('護衛または撤退の目的地へ到達できません。');
    } else if ('positions' in condition && condition.positions.some((p) => !reachable(p, land))) errors.push('作戦目標へ到達できません。');
  }
  return errors;
}
