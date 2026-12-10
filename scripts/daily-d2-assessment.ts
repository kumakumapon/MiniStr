import { chooseCpuAction } from '../src/ai/rules';
import { applyGameCommand, createScenarioInitialState, isGameOver, victoryReason } from '../src/game';
import { dailyConditions, dailyScenario, DAILY_D2_START, isDailyDate } from '../src/game/dailyChallenge';
import { dailyD2Templates } from '../src/game/dailyTerrainD2';
import { tacticalScenario } from '../src/game/classic';
import { positionKey, samePosition } from '../src/game/terrain';
import { isDeployedUnit, type GameState, type PlayerId, type Position, type TerrainKind } from '../src/game/types';
import { unitCategory } from '../src/game/units';
import { getConditionProgress } from '../src/game/victory';

const [from = DAILY_D2_START, daysText = '44', shardText = '0', shardsText = '1', generation = 'd2', templates = '', tacticsMode = 'off', ridgeGoal = 'both'] =
  process.argv.slice(2);
const days = Number(daysText),
  shard = Number(shardText),
  shards = Number(shardsText);
const start = Date.parse(from + 'T00:00:00Z');
const selectedTemplates = templates === '' ? new Set<string>(dailyD2Templates) : new Set(templates.split(','));
if (
  !isDailyDate(from) ||
  !Number.isSafeInteger(days) ||
  days < 1 ||
  !Number.isInteger(shard) ||
  !Number.isInteger(shards) ||
  shard < 0 ||
  shard >= shards ||
  (generation !== 'd2' && generation !== 'd5' && generation !== 'd6') ||
  (tacticsMode !== 'on' && tacticsMode !== 'off') ||
  (ridgeGoal !== 'both' && (ridgeGoal !== 'near' || generation !== 'd6')) ||
  [...selectedTemplates].some((template) => !dailyD2Templates.some((name) => name === template))
) {
  throw Error('Usage: daily-d2-assessment.ts [YYYY-MM-DD] [days] [shard] [shards] [d2|d5|d6] [template,...] [on|off] [both|near]');
}

interface GoalTile {
  position: Position;
  kind: TerrainKind;
  initialOwner?: PlayerId;
  unitIds?: readonly string[];
  firstArrival: Partial<Record<PlayerId, number>>;
  firstCapture: Partial<Record<PlayerId, number>>;
}

function recordGoalTiles(game: GameState, goals: Iterable<GoalTile>, before = game) {
  for (const { position, unitIds, firstArrival, firstCapture } of goals) {
    const tile = game.board.terrain[position.y]![position.x]!;
    if (tile.owner && tile.owner !== before.board.terrain[position.y]![position.x]!.owner) firstCapture[tile.owner] ??= before.turn;
    for (const unit of game.units) {
      if (firstArrival[unit.owner] !== undefined || !isDeployedUnit(unit) || !samePosition(unit.position, position)) continue;
      const reachesGoal = unitIds ? unitIds.includes(unit.id) : unitCategory[unit.kind] === 'soft' || unitCategory[unit.kind] === 'armor';
      if (reachesGoal) firstArrival[unit.owner] = before.turn;
    }
  }
}

for (let day = shard; day < days; day += shards) {
  const date = new Date(start + day * 86_400_000).toISOString().slice(0, 10);
  const conditions = dailyConditions(date, generation === 'd6' ? 'd5' : generation);
  if (!conditions.ok || conditions.value.generation === 'd1') throw Error(date);
  const { template, role, size } = conditions.value;
  if (!selectedTemplates.has(template) || (generation === 'd6' && template !== 'ridge-pass')) continue;
  const generated = dailyScenario(date, generation);
  if (!generated.ok) throw Error(date + ' ' + generated.error);
  const base = tacticsMode === 'on' ? tacticalScenario(generated.value, false) : generated.value;
  // d6 orders its ground-hold objectives nearest to farthest from the blue HQ.
  const scenario = ridgeGoal === 'near' ? { ...base, victoryConditions: base.victoryConditions.filter((goal, index) => goal.type !== 'hold' || index === 0) } : base;
  const objectives = { red: scenario.victoryConditions, blue: scenario.defeatConditions };
  let game = createScenarioInitialState(scenario);
  const goalTiles = new Map<string, GoalTile>();
  const firstAttack: Partial<Record<PlayerId, number>> = {};
  const firstDisembark: Partial<Record<PlayerId, number>> = {};
  const ridge = Math.floor(scenario.board.width / 2);
  const redCapitalX = template === 'ridge-pass' ? scenario.board.terrain.flat().findIndex((tile) => tile.kind === 'capital' && tile.owner === 'red') % scenario.board.width : -1;
  let firstRedRidgeCrossing: number | undefined;
  for (const player of ['red', 'blue'] as const) {
    for (const goal of objectives[player]) {
      const tiles =
        'positions' in goal
          ? goal.positions
          : goal.type === 'captureCapital'
            ? scenario.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === 'capital' && tile.owner && tile.owner !== player ? [{ x, y }] : [])))
            : [];
      for (const position of tiles) {
        if (!goalTiles.has(positionKey(position))) {
          const tile = game.board.terrain[position.y]![position.x]!;
          goalTiles.set(positionKey(position), {
            position,
            kind: tile.kind,
            initialOwner: tile.owner,
            ...('unitIds' in goal ? { unitIds: goal.unitIds } : {}),
            firstArrival: {},
            firstCapture: {},
          });
        }
      }
    }
  }
  recordGoalTiles(game, goalTiles.values());
  let orders = 0;
  while (!isGameOver(game) && game.turn <= 45 && orders < 12_000) {
    const command = chooseCpuAction(game, 'normal');
    const next = applyGameCommand(game, command);
    if (!next.ok) throw Error(date + ' ' + next.error);
    if (command.type === 'attack') firstAttack[game.activePlayer] ??= game.turn;
    if (command.type === 'disembark') firstDisembark[game.activePlayer] ??= game.turn;
    if (redCapitalX >= 0 && firstRedRidgeCrossing === undefined && game.activePlayer === 'red' && command.type === 'move') {
      const unit = next.value.units.find(({ id }) => id === command.unitId);
      if (unit && isDeployedUnit(unit) && (unitCategory[unit.kind] === 'soft' || unitCategory[unit.kind] === 'armor')) {
        const reachedFarSide = redCapitalX < ridge ? unit.position.x >= ridge + 2 : unit.position.x <= ridge - 2;
        if (reachedFarSide) firstRedRidgeCrossing = game.turn;
      }
    }
    recordGoalTiles(next.value, goalTiles.values(), game);
    game = next.value;
    orders++;
  }
  console.log(
    JSON.stringify({
      date,
      generation,
      tacticsMode,
      ridgeGoal,
      template,
      role,
      size,
      ruleVersion: game.ruleVersion,
      winner: game.winner ?? null,
      reason: victoryReason(game, scenario) ?? (game.draw ? 'draw' : 'cutoff'),
      round: game.turn,
      orders,
      turnLimit: scenario.turnLimit,
      decisionRound: scenario.decisionRound,
      firstAttack,
      firstDisembark,
      firstRedRidgeCrossing,
      goalTiles: [...goalTiles.values()],
      redObjective: objectives.red.map((goal) => ({ type: goal.type, ...getConditionProgress(game, goal, 'red') })),
    }),
  );
}
