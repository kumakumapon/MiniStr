import { createHash } from 'node:crypto';
import { chooseFourArmyCpuCommand, fourArmyProductionTarget } from '../src/ai/fourArmyCpu';
import { chooseCpuAction, cpuDifficultyConfig, difficultyForceLimit, type CpuDifficulty } from '../src/ai/rules';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { idleProductionFacilities, productionKindsForRule, unitLimit } from '../src/game/facilities';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { fourArmyRuleVersion } from '../src/game/fourArmyRules';
import { OUTPOST_DUEL_CAPACITY_SETUP } from '../src/game/fourArmySetup';
import { isGroundUnit } from '../src/game/logistics';
import { generateSymmetricMap } from '../src/game/mapGenerator';
import { createScenarioInitialState, scenarioById, type ScenarioDefinition } from '../src/game/maps';
import { EXPANDED_TERRAIN_LAYOUT_VERSION } from '../src/game/replacementBattlefieldTerrain';
import { applyGameCommand } from '../src/game/session';
import { battleWinners, fourArmyUnitLimit, supportsStandardEnding } from '../src/game/smallBattle';
import { positionKey } from '../src/game/terrain';
import { FREE_PLAY_RULE_VERSION, SEA_AIR_RULE_VERSION, isDeployedUnit, isGameOver, type GameResult, type GameState, type UnitKind } from '../src/game/types';
import { unitCost } from '../src/game/units';
import { victoryReason } from '../src/game/victory';
import { evaluationScenario } from './tacticsV151Scenario';

const unwrap = <T>(result: GameResult<T>) => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const difficulties = ['normal', 'hard'] as const;
const assessedCpu = 'four-army-cpu-v16';
const counters = () => ({
  turns: 0,
  atCap: 0,
  capBlocked: 0,
  fundsBlocked: 0,
  facilitiesBlocked: 0,
  occupiedWithoutProduction: 0,
  noMoves: 0,
  produced: 0,
  peakArmy: 0,
  peakTotal: 0,
});
function recordTurn(totals: ReturnType<typeof counters>, count: number, limit: number, facilities: number, prices: number[], gold: number, moves: number, builds: number) {
  totals.turns++;
  if (!moves) totals.noMoves++;
  if (count >= limit) totals.atCap++;
  if (facilities && !prices.length) {
    totals.facilitiesBlocked++;
    if (!builds) totals.occupiedWithoutProduction++;
  }
  if (prices.length && prices.every((price) => price > gold)) totals.fundsBlocked++;
  if (count >= limit && prices.some((price) => price <= gold)) totals.capBlocked++;
}
const p95 = (turns: number[]) => Math.round((turns.sort((a, b) => a - b)[Math.ceil(turns.length * 0.95) - 1] ?? 0) * 10) / 10;

function waterCrossings(board: GameState['board']): Set<string> {
  return new Set(
    board.terrain.flatMap((row, y) =>
      row.flatMap((tile, x) =>
        tile.kind === 'road' &&
        ((row[x - 1]?.kind === 'sea' && row[x + 1]?.kind === 'sea') || (board.terrain[y - 1]?.[x]?.kind === 'sea' && board.terrain[y + 1]?.[x]?.kind === 'sea'))
          ? [positionKey({ x, y })]
          : [],
      ),
    ),
  );
}

function classic(
  scenario: ScenarioDefinition,
  seed: number,
  difficulty: CpuDifficulty,
  ruleVersion: typeof SEA_AIR_RULE_VERSION | typeof FREE_PLAY_RULE_VERSION,
  sidesSwapped = false,
) {
  let state: GameState = { ...createScenarioInitialState(scenario), ruleVersion, rngSeed: seed };
  const limit = unitLimit(state.board, ruleVersion);
  const cpuGoal = difficultyForceLimit(state.board, cpuDifficultyConfig[difficulty]);
  const totals = counters(),
    times: number[] = [];
  const digest = createHash('sha256');
  const crossings = waterCrossings(state.board);
  const water = { portOccupancies: 0, crossingOccupancies: 0, seaLandings: 0 };
  const table = productionKindsForRule(scenario.productionRules, ruleVersion);
  const started = performance.now();
  let turnStarted = started,
    moves = 0,
    builds = 0,
    commands = 0;
  while (!isGameOver(state) && state.turn <= 60) {
    const actor = state.activePlayer;
    const command = chooseCpuAction(state, difficulty);
    if (command.type === 'move') moves++;
    if (command.type === 'produce') {
      totals.produced++;
      builds++;
    }
    if (command.type === 'endTurn') {
      const idle = idleProductionFacilities(state, actor, scenario.productionRules);
      const owned = state.board.terrain.flat().filter((tile) => tile.owner === actor && table[tile.kind]?.some((kind) => kind !== 'submarine')).length;
      const bridgeCells = new Set(state.bridges?.map(({ position }) => positionKey(position)));
      for (const unit of state.units) {
        if (unit.owner !== actor || !isDeployedUnit(unit)) continue;
        if (state.board.terrain[unit.position.y]![unit.position.x]!.kind === 'port') water.portOccupancies++;
        const key = positionKey(unit.position);
        if (crossings.has(key) || bridgeCells.has(key)) water.crossingOccupancies++;
      }
      recordTurn(
        totals,
        state.units.filter((unit) => unit.owner === actor).length,
        limit,
        owned,
        idle.flatMap(({ kinds }) => kinds.map((kind) => unitCost(kind, ruleVersion))),
        state.players[actor].gold,
        moves,
        builds,
      );
      times.push(performance.now() - turnStarted);
      turnStarted = performance.now();
      moves = 0;
      builds = 0;
    }
    const next = unwrap(applyGameCommand(state, command));
    if ((command.type === 'disembark' || command.type === 'deployCargo') && state.units.some((unit) => unit.id === command.transportId && unit.kind === 'landingShip')) {
      water.seaLandings += state.units.filter(
        (unit) => unit.embarkedIn === command.transportId && isGroundUnit(unit.kind) && next.units.some((after) => after.id === unit.id && isDeployedUnit(after)),
      ).length;
    }
    state = next;
    digest.update(JSON.stringify(command)).update('\n');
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
    ...(sidesSwapped ? { sidesSwapped } : {}),
    ruleVersion,
    limit,
    cpuGoal,
    round: state.turn,
    winner: state.winner,
    reason,
    ...totals,
    ...water,
    commands,
    commandDigest: digest.digest('hex'),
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
const duels = [multiMaps[0], ['strait', 2, [8, 12, 16, 32]]] as const;
type CapacityMatch = (typeof multiMaps)[number] | (typeof duels)[number];

function multi([source, count]: CapacityMatch, seed: number, difficulty: CpuDifficulty, limit: number, first = seed % count) {
  const participants = FOUR_ARMY_IDS.slice(0, count);
  const setupVersion = source === 'outpost' && count === 2 && limit === 12 ? OUTPOST_DUEL_CAPACITY_SETUP : 1;
  const map = unwrap(
    createExpandedBattleMap({
      sourceMapId: source,
      participants,
      order: [...participants.slice(first), ...participants.slice(0, first)],
      layoutVersion: source === 'strait' && count === 2 ? EXPANDED_TERRAIN_LAYOUT_VERSION : latestExpandedBattleLayout(source, count),
      seed,
      setupVersion,
      rules: { version: 2, tactics: true },
      ending: supportsStandardEnding(source, count) ? 'standard' : 'short',
    }),
  );
  // Compare the real Outpost option with v1. Other experimental caps use the
  // v1 contract to keep the same deployment when changing the limit.
  let state = unwrap(createFourArmyState({ ...map, setup: { ...map.setup!, unitLimitPerArmy: limit } }));
  const ruleVersion = fourArmyRuleVersion(map.rules);
  const table = productionKindsForRule('facility-v2', ruleVersion);
  const totals = counters(),
    times: number[] = [];
  const digest = createHash('sha256');
  const started = performance.now();
  let turnStarted = started,
    moves = 0,
    builds = 0,
    commands = 0,
    hiddenBlockers = 0;
  let capitalCaptured = false;
  while (state.outcome.type === 'ongoing' && state.round.round <= 32) {
    const actor = state.round.order[state.round.index]!;
    const options = { difficulty, policy: 'balanced' };
    const observation = unwrap(observeFourArmy(state, actor));
    let command = chooseFourArmyCpuCommand(observation, options, assessedCpu)!;
    let next = applyFourArmyCommand(state, command);
    if (!next.ok && command.type === 'produce' && next.error === 'Production facility is occupied') {
      hiddenBlockers++;
      command = { actor, type: 'endTurn' };
      next = applyFourArmyCommand(state, command);
    }
    if (command.type === 'move') moves++;
    if (command.type === 'produce') {
      totals.produced++;
      builds++;
    }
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
      recordTurn(totals, armySize, fourArmyUnitLimit(state.match, limit, actor, state.setup!.version), owned, prices, state.players[actor].gold, moves, builds);
      times.push(performance.now() - turnStarted);
      turnStarted = performance.now();
      moves = 0;
      builds = 0;
    }
    const after = unwrap(next);
    if (command.type === 'capture') {
      const position = state.units.find((unit) => unit.id === command.unitId)?.position;
      if (position && state.board.terrain[position.y]![position.x]!.kind === 'capital' && after.outcome.type === 'victory') capitalCaptured = true;
    }
    state = after;
    digest.update(JSON.stringify(command)).update('\n');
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
    setupVersion,
    cpuGoal: fourArmyProductionTarget(limit, count, difficulty, assessedCpu),
    first: map.order[0],
    round: state.round.round,
    winners: battleWinners(state),
    reason: state.decision ? 'deadline' : state.outcome.type === 'ongoing' ? 'horizon' : 'natural',
    capitalCaptured,
    ...totals,
    commands,
    commandDigest: digest.digest('hex'),
    hiddenBlockers,
    turnMsP95: p95(times),
    elapsedMs: Math.round(performance.now() - started),
  };
}

const [mode = 'classic', index = '0', parts = '1', seedArg = '40001'] = process.argv.slice(2);
const partition = Number(index),
  partitions = Number(parts);
const seeds = seedArg.split(',').map(Number);
if (
  !['classic', 'multi', 'duel', 'water', 'compact', 'wide'].includes(mode) ||
  ![partition, partitions].every(Number.isSafeInteger) ||
  partition < 0 ||
  partition >= partitions ||
  seeds.some((seed) => !Number.isSafeInteger(seed) || seed < 1 || seed > 0xffff_ffff)
) {
  throw Error('Expected classic, multi, duel, water, compact or wide, optional partition index, partition count and comma-separated seeds');
}
const printCases = <T>(cases: readonly (() => T)[]) => {
  cases.forEach((run, i) => {
    if (i % partitions === partition) console.log(JSON.stringify(run()));
  });
};
if (mode === 'classic' || mode === 'water') {
  printCases(
    seeds.flatMap((seed) => {
      const maps =
        mode === 'water'
          ? ['admiralty', 'river', 'river-delta'].flatMap((id) => [false, true].map((swap) => ({ map: evaluationScenario(scenarioById(id)!, 'off', seed, swap), swap })))
          : [
              scenarioById('outpost')!,
              scenarioById('admiralty')!,
              ...(['none', 'ocean'] as const).map((sea) => unwrap(generateSymmetricMap({ size: 32, sea, seed: String(seed) }))),
            ].map((map) => ({ map, swap: false }));
      return maps.flatMap(({ map, swap }) =>
        difficulties.flatMap((difficulty) => [SEA_AIR_RULE_VERSION, FREE_PLAY_RULE_VERSION].map((version) => () => classic(map, seed, difficulty, version, swap))),
      );
    }),
  );
} else {
  const maps = mode === 'duel' ? duels : mode === 'compact' ? multiMaps.slice(1, -1) : mode === 'wide' ? multiMaps.slice(-1) : multiMaps;
  printCases(
    seeds.flatMap((seed) =>
      maps.flatMap((map) =>
        (mode === 'duel' ? [0, 1] : [seed % map[1]]).flatMap((first) =>
          difficulties.flatMap((difficulty) => map[2].map((limit) => () => multi(map, seed, difficulty, limit, first))),
        ),
      ),
    ),
  );
}
