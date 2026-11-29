import { chooseCpuAction } from '../src/ai/rules';
import { applyGameCommand, createScenarioInitialState, isGameOver, victoryReason } from '../src/game';
import { dailyConditions, dailyScenario, DAILY_D2_START } from '../src/game/dailyChallenge';

const [from = DAILY_D2_START, daysText = '44', shardText = '0', shardsText = '1'] = process.argv.slice(2);
const days = Number(daysText),
  shard = Number(shardText),
  shards = Number(shardsText);
const start = Date.parse(from + 'T00:00:00Z');
if (!Number.isFinite(start) || !Number.isInteger(days) || days < 1 || !Number.isInteger(shard) || !Number.isInteger(shards) || shard < 0 || shard >= shards) {
  throw Error('Usage: daily-d2-assessment.ts [YYYY-MM-DD] [days] [shard] [shards]');
}

for (let day = shard; day < days; day += shards) {
  const date = new Date(start + day * 86_400_000).toISOString().slice(0, 10);
  const generated = dailyScenario(date, 'd2');
  const conditions = dailyConditions(date, 'd2');
  if (!generated.ok) throw Error(date + ' ' + generated.error);
  if (!conditions.ok || conditions.value.generation !== 'd2') throw Error(date);
  const { template, role, size } = conditions.value;
  let game = createScenarioInitialState(generated.value);
  let orders = 0;
  while (!isGameOver(game) && game.turn <= 45 && orders < 12_000) {
    const next = applyGameCommand(game, chooseCpuAction(game, 'normal'));
    if (!next.ok) throw Error(date + ' ' + next.error);
    game = next.value;
    orders++;
  }
  console.log(JSON.stringify({ date, template, role, size, winner: game.winner ?? null, reason: victoryReason(game) ?? 'cutoff', round: game.turn, orders }));
}
