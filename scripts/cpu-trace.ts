import { rotateOrder } from './cpu-seats';
import { Retention } from './cpu-retention';
import { OpeningTrial, openingModes } from './cpu-opening-trial';
import { FactoryTrial, factoryModes } from './cpu-factory-trial';
import { appliesToSite, operationScopes, operationModes, selectOperation } from './cpu-operation-trial';
import { TurnForecast } from './cpu-operation-forecast';
import { OperationLossTracker } from './cpu-operation-loss';
import { OperationTracker } from './cpu-operations';
import { trafficModes, TrafficTrial, EntryProbe } from './cpu-traffic';
import { DeadlineTracker } from './cpu-deadline';
import { finishModes } from './cpu-finish-trial';
import { SupportTracker, overrideMove, supportMove } from './cpu-support';
import { CapitalTrial } from './cpu-capital-trial';
import { ApproachTracker } from './cpu-approach';
import { parseArgs } from 'node:util';
import { balanceInitialState } from '../src/ai/balance';
import { explainCpuAction } from '../src/ai/rules';
import { alternateProduction, rejectedFourArmyCpuOrder } from '../src/ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION, isFourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import { applyGameCommand, scenarioById, type GameCommand, type GameResult } from '../src/game';
import { decisionRound, victoryReason } from '../src/game/victory';
import { isAsymmetricSource } from '../src/game/asymmetricBattlefield';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { supportsStandardEnding } from '../src/game/smallBattle';
import { type ScoredOrder, captureProgress, ClaimTracker, explainDeparture, explainFourArmyDecision, resumeTrace } from './cpu-diagnostics';

const { values: args } = parseArgs({
  options: {
    'capital-trial': { type: 'string' },
    'finish-trial': { type: 'string' },
    'entry-at': { type: 'string' },
    'traffic-trial': { type: 'string' },
    'operation-scope': { type: 'string' },
    'factory-trial': { type: 'string' },
    'opening-trial': { type: 'string' },
    retain: { type: 'boolean' },
    'first-opening': { type: 'boolean' },
    'operation-trial': { type: 'string' },
    operations: { type: 'boolean' },
    'operation-forecast': { type: 'boolean' },
    'operation-loss': { type: 'boolean' },
    'deadline-review': { type: 'boolean' },
    departures: { type: 'boolean' },
    support: { type: 'boolean' },
    'support-bonus': { type: 'string' },
    'support-move': { type: 'string' },
    approach: { type: 'boolean' },
    classic: { type: 'string' },
    multi: { type: 'string' },
    count: { type: 'string' },
    seed: { type: 'string', default: '21653' },
    difficulty: { type: 'string', default: 'normal' },
    version: { type: 'string' },
    compare: { type: 'string' },
    'without-island-bonus': { type: 'boolean' },
    reverse: { type: 'boolean' },
    shift: { type: 'string' },
    rotate: { type: 'string' },
    limit: { type: 'string', default: '12000' },
  },
});
function integer(input: string, min: number, max: number) {
  const n = Number(input);
  if (!/^\d+$/.test(input) || !Number.isSafeInteger(n) || n < min || n > max) throw Error('Invalid number: ' + input);
  return n;
}
function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
function version(input: string) {
  const cpu = 'four-army-cpu-v' + input;
  if (!isFourArmyCpuVersion(cpu)) throw Error('Invalid CPU version: ' + input);
  return cpu;
}
const seed = integer(args.seed, 0, 0xffffffff);
const limit = integer(args.limit, 1, 12000);
const difficulty = args.difficulty;
if (difficulty !== 'easy' && difficulty !== 'normal' && difficulty !== 'hard') throw Error('Invalid difficulty');
const control = args['without-island-bonus'];
if (control && (args.multi !== 'four-homelands' || (args.count ?? '4') !== '4' || args.compare !== undefined))
  throw Error('Island control requires four-homelands with four armies and no --compare');
const mode = args['capital-trial'];
if (mode !== undefined && (!args.multi || (mode !== 'baseline' && mode !== 'priority') || args.compare !== undefined || control))
  throw Error('Use --capital-trial baseline|priority with --multi and no other comparison');
const branch = args['support-move'] === undefined ? undefined : supportMove(args['support-move']);
if (branch && (!args.multi || !args.support || control || mode || args.compare !== undefined))
  throw Error('Use --support-move with --multi --support only, without another comparison');
const supportBonus = args['support-bonus'] === undefined ? undefined : integer(args['support-bonus'], 0, 2200);
if (supportBonus !== undefined && (!args.multi || branch || mode || control || args.compare !== undefined)) throw Error('Use --support-bonus with --multi and no other comparison');
if (args.departures && (!args.multi || branch || mode || control || args.compare !== undefined)) throw Error('Use --departures with --multi, optionally with --support-bonus');
const finishMode = finishModes.find((m) => m === args['finish-trial']);
if (args['finish-trial'] !== undefined && (!finishMode || !args.multi || branch || mode || control || args.compare !== undefined || supportBonus !== undefined))
  throw Error('Use --finish-trial baseline|priority|penalty|both with --multi and no other comparison');
const trial = mode && new CapitalTrial(mode);
if (args['deadline-review'] && !args.multi) throw Error('Use --deadline-review with --multi');
const trafficMode = trafficModes.find((m) => m === args['traffic-trial']);
if (
  args['traffic-trial'] !== undefined &&
  (!trafficMode ||
    !args.multi ||
    args.departures ||
    args.support ||
    args.approach ||
    branch ||
    mode ||
    control ||
    args.compare !== undefined ||
    finishMode ||
    supportBonus !== undefined)
)
  throw Error(`Use --traffic-trial ${trafficModes.join('|')} with --multi and no other trial`);
const probe = args['entry-at'] === undefined ? undefined : new EntryProbe(integer(args['entry-at'], 1, limit - 1));
if (probe && (!args.multi || branch || mode || control || finishMode || trafficMode || supportBonus !== undefined || args.compare !== undefined || args.departures))
  throw Error('Use --entry-at with --multi and no other trial');
const forecast = args['operation-forecast'] ? new TurnForecast() : undefined;
if (forecast) args['operation-loss'] = true;
const losses = args['operation-loss'] ? new OperationLossTracker() : undefined;
if (losses) args.operations = true;
const operationMode = args['operation-trial'];
if (operationMode !== undefined) {
  if (!operationModes.some((m) => m === operationMode) || args.operations) throw Error('Use --operation-trial plan|route separately from --operations');
  args.operations = true;
}
const operationScope = args['operation-scope'];
if (
  operationScope !== undefined &&
  (operationMode !== 'route' || args.multi !== 'four-homelands' || (args.count ?? '4') !== '4' || !operationScopes.some((s) => s === operationScope))
)
  throw Error('Use --operation-scope site4|others|skip-site4-r2 with --operation-trial route on four-homelands with four armies');
const factoryMode = factoryModes.find((m) => m === args['factory-trial']);
if (args['factory-trial'] !== undefined && (!factoryMode || operationMode !== 'route' || operationScope !== undefined))
  throw Error('Use --factory-trial keep|split|relay|reserve with --operation-trial route and no scope');
const openingMode = openingModes.find((m) => m === args['opening-trial']);
if (args['opening-trial'] !== undefined && (!openingMode || factoryMode !== 'keep')) throw Error('Use --opening-trial protect|push with --factory-trial keep');
if (args.retain && openingMode !== 'protect') throw Error('Use --retain with --opening-trial protect');
const retentionTrial = args.retain ? new Retention() : undefined;
const firstOpening = args['first-opening'];
if (firstOpening && (openingMode !== 'protect' || args.retain)) throw Error('Use --first-opening with protect alone');
let openingTrial = openingMode && new OpeningTrial(openingMode);
const factoryTrial = factoryMode && new FactoryTrial(factoryMode);
const traffic = trafficMode && new TrafficTrial(trafficMode);
if (
  args.operations &&
  (!args.multi ||
    args.classic ||
    args.compare !== undefined ||
    traffic ||
    probe ||
    trial ||
    control ||
    args.support ||
    supportBonus !== undefined ||
    args.departures ||
    args.approach ||
    finishMode)
)
  throw Error('Use --operations with --multi and no other trial');
const operations = args.operations ? new OperationTracker(operationMode === 'route') : undefined;
const review = operations || args['deadline-review'] || traffic ? new DeadlineTracker() : undefined;
const claims = new ClaimTracker();
const emit = (row: object) => console.log(JSON.stringify(row));
let step = 0,
  rejected = 0;
const session = { seed, difficulty, policy: 'balanced', limit };
if (args.classic && args.multi === undefined) {
  if ([args.support, args.approach, args.count, args.version, args.compare, args.reverse, args.shift, args.rotate].some((x) => x !== undefined))
    throw Error('Multi-army options require --multi');
  const scenario = scenarioById(args.classic);
  if (!scenario) throw Error('Unknown scenario');
  let state = value(balanceInitialState(scenario, 'modern', seed));
  const deadline = decisionRound(state);
  emit({ type: 'setup', ...session, classic: scenario.id, ruleVersion: state.ruleVersion, deadline });
  while (!state.winner && !state.draw && step < limit) {
    const round = state.turn;
    const decision = explainCpuAction(state, difficulty);
    const { action: command, ...explanation } = decision;
    const result = applyGameCommand(state, command);
    let applied: GameCommand = command;
    if (!result.ok) {
      rejected++;
      const unitId =
        'unitId' in command && ['bridge', 'fortify', 'move', 'wait', 'evacuate', 'attack', 'merge', 'capture', 'embark'].includes(command.type)
          ? command.unitId
          : command.type === 'disembark'
            ? command.transportId
            : undefined;
      applied = unitId ? { type: 'wait', unitId } : { type: 'endTurn' };
      if (!applyGameCommand(state, applied).ok) applied = { type: 'endTurn' };
    }
    const next = result.ok ? result.value : value(applyGameCommand(state, applied));
    step++;
    emit({
      type: 'decision',
      step,
      round,
      actor: state.activePlayer,
      command,
      ...explanation,
      ...(result.ok && command.type === 'capture' && { progress: captureProgress(state, command.unitId, round, deadline) }),
      ...(!result.ok && { error: result.error, applied }),
      ended: claims.step(state, next, applied, step, round),
    });
    state = next;
  }
  const result = victoryReason(state) ?? (state.draw ? 'draw' : state.winner ? 'victory' : 'limit');
  const ended = claims.finish(result === 'decision' ? 'deadline' : result === 'limit' ? 'limit' : 'match-end');
  emit({ type: 'result', step, rejected, result, winner: state.winner, ended, claims: claims.totals });
} else if (args.multi && args.classic === undefined) {
  const source = args.multi;
  if (!isAsymmetricSource(source) && source !== 'skirmish' && source !== 'outpost' && source !== 'strait' && source !== 'frontier' && source !== 'wide')
    throw Error('Unknown battlefield');
  const pinned = operations || traffic || probe || args.departures || finishMode || supportBonus !== undefined;
  const cpu = args.version === undefined ? (pinned ? 'four-army-cpu-v26' : FOUR_ARMY_LATEST_CPU_VERSION) : version(args.version);
  if (pinned && cpu !== 'four-army-cpu-v26') throw Error('Operation, departure, support and traffic diagnostics require v26');
  const compare = args.compare === undefined ? undefined : version(args.compare);
  const count = integer(args.count ?? '4', 2, 4);
  const shift = integer(args.shift ?? '0', 0, count - 1);
  if (shift && !isAsymmetricSource(source)) throw Error('Site shift requires an asymmetric battlefield');
  const participants = FOUR_ARMY_IDS.slice(0, count);

  const rotate = integer(args.rotate ?? '0', 0, count - 1);
  const order = rotateOrder(participants, !!args.reverse, rotate);
  const siteArmies = isAsymmetricSource(source) ? [...participants.slice(shift), ...participants.slice(0, shift)] : undefined;
  const layoutVersion = latestExpandedBattleLayout(source, count);
  const setupVersion = count === 2 || source === 'strait' ? 1 : 2;
  const map = value(
    createExpandedBattleMap({
      sourceMapId: source,
      ...(source === 'wide' ? { variant: 'open' } : {}),
      participants,
      order,
      siteArmies,
      seed,
      layoutVersion,
      setupVersion,
      ...(supportsStandardEnding(source, count) ? { ending: 'standard' } : {}),
      rules: { version: 2, tactics: true },
    }),
  );
  if (review && !map.match?.roundLimit) throw Error('Deadline review requires a finite round limit');
  let state = value(createFourArmyState(map));
  emit({
    type: 'setup',
    ...session,
    multi: source,
    finishMode,
    trafficMode,
    operationMode,
    operationScope,
    factoryMode,
    openingMode,
    retain: args.retain,
    firstOpening,
    operations: args.operations,
    operationForecast: args['operation-forecast'],
    operationLoss: args['operation-loss'],
    ...(probe && { control: 'entry-' + probe.step }),
    ...(args.departures && { departures: true }),
    ...(supportBonus !== undefined && { supportBonus }),
    ...(control && { control: 'without-island-bonus' }),
    ...(branch && { control: 'support-move-' + args['support-move'] }),
    ...(trial && { control: 'capital-' + trial.mode }),
    order,
    siteArmies,
    layoutVersion,
    setupVersion,
    cpu,
    compare,
    rules: map.rules,
    deadline: map.match?.roundLimit,
  });
  const support = args.support || supportBonus !== undefined ? new SupportTracker() : undefined;
  const tracker = args.approach || trial || supportBonus !== undefined ? new ApproachTracker() : undefined;
  let appliedBranch = false;
  let firstDifference: number | undefined;
  while (state.outcome.type === 'ongoing' && step < limit) {
    const actor = state.round.order[state.round.index]!;
    const round = state.round.round;
    const resumed = resumeTrace(state);
    if (resumed) {
      const { command, next } = resumed;
      step++;
      emit({ type: 'decision', step, round, actor, command, rule: 'session-resume', ended: claims.step(state, next, command, step, round) });
      state = next;
      continue;
    }
    const observation = value(observeFourArmy(state, actor));
    const options = { difficulty, policy: 'balanced' } as const;
    traffic?.survival.observe(state);
    const audit: ScoredOrder[] | undefined = operationMode || traffic || probe || args.departures || support || trial || (tracker && !tracker.summary.start) ? [] : undefined;
    let inspection = operations?.planner.inspect(observation, map.match!.roundLimit!);
    const normal = explainFourArmyDecision(observation, options, cpu, control, audit, supportBonus, finishMode);
    let decision = trial && audit ? { ...normal, ...trial.select(observation, normal.command, audit, step + 1) } : normal;
    let factory;
    const retained =
      retentionTrial && operations && inspection && audit
        ? retentionTrial.inspect(observation, normal.command, audit, operations.planner, inspection, map.match!.roundLimit!)
        : undefined;
    if (retained) inspection = retained.inspection;
    if (factoryTrial && operations && inspection && audit) {
      const selection = factoryTrial.select(observation, normal.command, audit, operations.planner, inspection, map.match!.roundLimit!);
      inspection = selection.inspection;
      decision = { ...normal, ...selection.change };
      factory = selection.factory;
    } else if (operationMode && operations && inspection && audit && appliesToSite(operationScope, actor === siteArmies?.[3], round))
      decision = { ...normal, ...selectOperation(observation, normal.command, audit, operations.planner, inspection, map.match!.roundLimit!) };
    if (traffic && audit) decision = { ...normal, ...traffic.select(observation, normal.command, audit) };
    if (probe && audit) decision = { ...normal, ...probe.select(step + 1, observation, state, normal.command, audit) };
    if (branch && step + 1 === branch.step && audit) {
      decision = { ...normal, ...overrideMove(observation, normal.command, audit, branch) };
      appliedBranch = true;
    }
    const opening =
      openingTrial && audit && operations && inspection
        ? openingTrial.select(observation, decision.command, audit, operations.planner, inspection, map.match!.roundLimit!)
        : undefined;
    if (firstOpening && (opening?.stage === 3 || opening?.cancelled)) openingTrial = undefined;
    if (opening?.command) {
      decision = { ...normal, command: opening.command };
      factory = undefined;
    }
    const command = decision.command;
    const other = compare && !firstDifference ? explainFourArmyDecision(observation, options, compare) : undefined;
    const differs = other && JSON.stringify(other.command) !== JSON.stringify(command);
    const alternate = alternateProduction(observation, command, cpu);
    const result = applyFourArmyCommand(state, command);
    const retry = !result.ok && result.error === 'Production facility is occupied' && alternate ? applyFourArmyCommand(state, alternate) : undefined;
    const applied = result.ok ? command : retry?.ok && alternate ? alternate : rejectedFourArmyCpuOrder(command);
    if (!result.ok) rejected++;
    const next = result.ok ? result.value : retry?.ok ? retry.value : value(applyFourArmyCommand(state, applied));
    step++;
    trial?.observe(next);
    const ended = claims.step(state, next, applied, step, round);
    review?.record(observation, state, next, applied, step, ended, traffic ? audit : undefined);
    if (differs) firstDifference = step;
    emit({
      type: 'decision',
      step,
      round,
      actor,
      ...decision,
      factory,
      retention: retained?.retention,
      assigned: opening && retentionTrial?.record(observation, opening, command, step, result.ok),
      opening: opening && (opening.opening || opening.command || opening.cancelled) ? opening : undefined,
      operationForecast: forecast?.record(observation, inspection?.plan, applied.type === 'endTurn', step, map.match!.roundLimit!),
      operationLoss: inspection && losses?.record(observation, inspection, applied, state, next, step, map.match!.roundLimit!),
      operation: inspection && operations?.record(observation, inspection, applied, next, step),
      departure: args.departures && audit ? explainDeparture(state, next, observation, applied, audit, ended) : undefined,
      support: support && audit ? support.record({ observation, step, state, applied, ranked: audit }, next, ended) : undefined,
      approach: audit && tracker?.record(observation, state, next, applied, step, audit),
      ...(result.ok && command.type === 'capture' && { progress: captureProgress(state, command.unitId, round, state.match?.roundLimit) }),
      ...(differs && { alternative: other }),
      ...(!result.ok && { error: result.error, applied }),
      ended,
    });
    state = next;
  }
  if (probe && !probe.completed) throw Error('Entry step not reached');
  if (branch && !appliedBranch) throw Error('Support move step not reached');
  const result = state.decision ? 'deadline' : state.outcome.type === 'ongoing' ? 'limit' : state.outcome.type;
  const ended = claims.finish(result === 'deadline' || result === 'limit' ? result : 'match-end');
  emit({
    type: 'result',
    step,
    rejected,
    result,
    outcome: state.outcome,
    approach: tracker?.summary,
    capitalTrial: trial?.report(),
    survival: traffic && { all: traffic.survival.all, capturers: traffic.survival.capturers },
    retentionFirst: retentionTrial?.first,
    operations: operations?.report(step, result),
    deadlineReview: review?.report(state, ended, step),
    firstDifference,
    ended,
    claims: claims.totals,
  });
} else throw Error('Specify --classic <scenario> or --multi <battlefield> [--count 2|3|4]');
