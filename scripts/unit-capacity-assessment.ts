import { chooseFourArmyCpuCommand, fourArmyProductionTarget } from '../src/ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../src/ai/fourArmyCpuVersion';
import { chooseCpuAction, cpuDifficultyConfig, difficultyForceLimit, type CpuDifficulty } from '../src/ai/rules';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { idleProductionFacilities, productionKindsForRule, unitLimit } from '../src/game/facilities';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { fourArmyRuleVersion } from '../src/game/fourArmyRules';
import { generateSymmetricMap } from '../src/game/mapGenerator';
import { createScenarioInitialState, scenarioById, type ScenarioDefinition } from '../src/game/maps';
import { applyGameCommand } from '../src/game/session';
import { battleWinners, fourArmyUnitLimit, supportsStandardEnding } from '../src/game/smallBattle';
import { FREE_PLAY_RULE_VERSION, SEA_AIR_RULE_VERSION, isGameOver, type GameResult, type GameState, type UnitKind } from '../src/game/types';
import { unitCost } from '../src/game/units';
import { victoryReason } from '../src/game/victory';

const unwrap = <T>(result: GameResult<T>) => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const difficulties = ['normal', 'hard'] as const;
const counters = () => ({ turns: 0, atCap: 0, capBlocked: 0, fundsBlocked: 0, facilitiesBlocked: 0, noMoves: 0, produced: 0, peakArmy: 0, peakTotal: 0 });
function recordTurn(totals: ReturnType<typeof counters>, count: number, limit: number, facilities: number, prices: number[], gold: number, moves: number) {
  totals.turns++;
  if (!moves) totals.noMoves++;
  if (count >= limit) totals.atCap++;
  if (facilities && !prices.length) totals.facilitiesBlocked++;
  if (prices.length && prices.every((price) => price > gold)) totals.fundsBlocked++;
  if (count >= limit && prices.some((price) => price <= gold)) totals.capBlocked++;
}
const p95 = (turns: number[]) => Math.round((turns.sort((a, b) => a - b)[Math.ceil(turns.length * 0.95) - 1] ?? 0) * 10) / 10;

function classic(scenario: ScenarioDefinition, seed: number, difficulty: CpuDifficulty, ruleVersion: typeof SEA_AIR_RULE_VERSION | typeof FREE_PLAY_RULE_VERSION) {
  let state: GameState = { ...createScenarioInitialState(scenario), ruleVersion, rngSeed: seed };
  const limit = unitLimit(state.board, ruleVersion);
  const cpuGoal = difficultyForceLimit(state.board, cpuDifficultyConfig[difficulty]);
  const totals = counters(),
    times: number[] = [];
  const started = performance.now();
  let turnStarted = started,
    moves = 0,
    commands = 0;
  while (!isGameOver(state) && state.turn <= 60) {
    const actor = state.activePlayer;
    const command = chooseCpuAction(state, difficulty);
    if (command.type === 'move') moves++;
    if (command.type === 'produce') totals.produced++;
    if (command.type === 'endTurn') {
      const idle = idleProductionFacilities(state, actor, scenario.productionRules);
      const table = productionKindsForRule(scenario.productionRules, ruleVersion);
      const owned = state.board.terrain.flat().filter((tile) => tile.owner === actor && table[tile.kind]?.some((kind) => kind !== 'submarine')).length;
      recordTurn(
        totals,
        state.units.filter((unit) => unit.owner === actor).length,
        limit,
        owned,
        idle.flatMap(({ kinds }) => kinds.map((kind) => unitCost(kind, ruleVersion))),
        state.players[actor].gold,
        moves,
      );
      times.push(performance.now() - turnStarted);
      turnStarted = performance.now();
      moves = 0;
    }
    state = unwrap(applyGameCommand(state, command));
    totals.peakArmy = Math.max(totals.peakArmy, state.units.filter((unit) => unit.owner === actor).length);
    totals.peakTotal = Math.max(totals.peakTotal, state.units.length);
    if (++commands > 20_000) throw Error('Command ceiling');
  }
  const reason = state.draw ? 'draw' : (victoryReason(state, scenario) ?? 'horizon');
  return {
    mode: 'classic',
    source: scenario.id,
    difficulty,
    seed,
    ruleVersion,
    limit,
    cpuGoal,
    round: state.turn,
    winner: state.winner,
    reason,
    ...totals,
    commands,
    turnMsP95: p95(times),
    elapsedMs: Math.round(performance.now() - started),
  };
}

const multiMaps = [
  ['outpost', 2, [8, 12]],
  ['outpost', 3, [12, 16]],
  ['outpost', 4, [12, 16]],
  ['strait', 3, [12, 16]],
  ['strait', 4, [12, 16]],
  ['frontier', 4, [24, 28, 32]],
] as const;
function multi([source, count]: (typeof multiMaps)[number], seed: number, difficulty: CpuDifficulty, limit: number) {
  const participants = FOUR_ARMY_IDS.slice(0, count);
  const first = seed % count;
  const map = unwrap(
    createExpandedBattleMap({
      sourceMapId: source,
      participants,
      order: [...participants.slice(first), ...participants.slice(0, first)],
      layoutVersion: latestExpandedBattleLayout(source, count),
      seed,
      rules: { version: 2, tactics: true },
      ending: supportsStandardEnding(source, count) ? 'standard' : 'short',
    }),
  );
  // Use the v1 setup contract for the benchmark, with identical forces and a
  // different cap. Starting-force presets also change the initial deployment.
  let state = unwrap(createFourArmyState({ ...map, setup: { ...map.setup!, unitLimitPerArmy: limit } }));
  const ruleVersion = fourArmyRuleVersion(map.rules);
  const table = productionKindsForRule('facility-v2', ruleVersion);
  const totals = counters(),
    times: number[] = [];
  const started = performance.now();
  let turnStarted = started,
    moves = 0,
    commands = 0,
    hiddenBlockers = 0;
  while (state.outcome.type === 'ongoing' && state.round.round <= 32) {
    const actor = state.round.order[state.round.index]!;
    const options = { difficulty, policy: 'balanced' };
    const observation = unwrap(observeFourArmy(state, actor));
    let command = chooseFourArmyCpuCommand(observation, options, FOUR_ARMY_LATEST_CPU_VERSION)!;
    let next = applyFourArmyCommand(state, command);
    if (!next.ok && command.type === 'produce' && next.error === 'Production facility is occupied') {
      hiddenBlockers++;
      command = { actor, type: 'endTurn' };
      next = applyFourArmyCommand(state, command);
    }
    if (command.type === 'move') moves++;
    if (command.type === 'produce') totals.produced++;
    const armySize = state.units.filter((unit) => unit.owner === actor).length;
    if (command.type === 'endTurn') {
      const prices: number[] = [];
      let owned = 0;
      for (let y = 0; y < state.board.height; y++)
        for (let x = 0; x < state.board.width; x++) {
          const tile = state.board.terrain[y]![x]!;
          const available: readonly UnitKind[] = tile.owner === actor ? (table[tile.kind] ?? []) : [];
          if (!available.length) continue;
          owned++;
          if (!state.units.some((unit) => unit.position?.x === x && unit.position.y === y)) prices.push(...available.map((kind) => unitCost(kind, ruleVersion)));
        }
      recordTurn(totals, armySize, fourArmyUnitLimit(state.match, limit, actor, state.setup!.version), owned, prices, state.players[actor].gold, moves);
      times.push(performance.now() - turnStarted);
      turnStarted = performance.now();
      moves = 0;
    }
    state = unwrap(next);
    totals.peakArmy = Math.max(totals.peakArmy, armySize + Number(command.type === 'produce'));
    totals.peakTotal = Math.max(totals.peakTotal, state.units.length);
    if (++commands > 20_000) throw Error('Command ceiling');
  }
  return {
    mode: 'multi',
    source,
    count,
    difficulty,
    seed,
    limit,
    cpuGoal: fourArmyProductionTarget(limit, count, difficulty, FOUR_ARMY_LATEST_CPU_VERSION),
    first: map.order[0],
    round: state.round.round,
    winners: battleWinners(state),
    reason: state.decision ? 'deadline' : state.outcome.type === 'ongoing' ? 'horizon' : 'natural',
    ...totals,
    commands,
    hiddenBlockers,
    turnMsP95: p95(times),
    elapsedMs: Math.round(performance.now() - started),
  };
}

const [mode = 'classic', index = '0', parts = '1', seedArg = '40001'] = process.argv.slice(2);
const [partition, partitions, seed] = [index, parts, seedArg].map(Number) as [number, number, number];
if (
  !['classic', 'multi'].includes(mode) ||
  ![partition, partitions, seed].every(Number.isSafeInteger) ||
  partition < 0 ||
  partition >= partitions ||
  seed < 1 ||
  seed > 0xffff_ffff
) {
  throw Error('Expected classic or multi, optional partition index, partition count and seed');
}
const printCases = <T>(cases: readonly (() => T)[]) => {
  cases.forEach((run, i) => {
    if (i % partitions === partition) console.log(JSON.stringify(run()));
  });
};
if (mode === 'classic') {
  const maps = [
    scenarioById('outpost')!,
    scenarioById('admiralty')!,
    ...(['none', 'ocean'] as const).map((sea) => unwrap(generateSymmetricMap({ size: 32, sea, seed: String(seed) }))),
  ];
  printCases(
    maps.flatMap((map) => difficulties.flatMap((difficulty) => [SEA_AIR_RULE_VERSION, FREE_PLAY_RULE_VERSION].map((version) => () => classic(map, seed, difficulty, version)))),
  );
} else {
  printCases(multiMaps.flatMap((map) => difficulties.flatMap((difficulty) => map[2].map((limit) => () => multi(map, seed, difficulty, limit)))));
}
