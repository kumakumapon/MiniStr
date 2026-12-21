import { chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';
import { missedEntry, withoutCutoff } from './cpu-field-horizon';
import { OpportunityReview } from './cpu-opportunities';
import { fourArmyDeadlineScores } from '../src/game/smallBattle';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { labelSites, rotateOrder } from './cpu-seats';
import { Survival } from './cpu-traffic';
import { ClaimTracker, explainFourArmyDecision, resumeTrace, type ScoredOrder } from './cpu-diagnostics';
import { FactoryTrial } from './cpu-factory-trial';
import { OperationPlanner } from './cpu-operations';
import { FieldTrial, applyFieldOrder } from './cpu-field';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const [mode, rawSeed, direction, offset, source = 'four-homelands', detail, rawCount = '4', labels = '123'] = process.argv.slice(2);
const seed = Number(rawSeed);
if (!mode || !Number.isSafeInteger(seed) || seed < 1 || !['f', 'r'].includes(direction ?? '') || !offset) throw Error('Expected mode, positive seed, f|r and rotation');
if (source !== 'four-homelands' && source !== 'canyon' && source !== 'marsh' && source !== 'skirmish' && source !== 'outpost') throw Error('Unknown field');
const count = Number(rawCount);
if (![2, 3, 4].includes(count)) throw Error('Invalid participant count');
const audit = detail !== undefined && detail !== 'summary' && detail !== 'review';
const prefix = detail === 'first' ? 1 : detail === 'two' ? 2 : detail?.startsWith('prefix-') ? Number(detail.slice(7)) : undefined;
if (
  audit &&
  ((detail !== 'audit' && (!Number.isSafeInteger(prefix) || !prefix || prefix < 1)) ||
    !['v26', 'keep', 'assets', 'damage', 'combined', 'overtime', 'capital', 'cover', 'horizon'].includes(mode))
)
  throw Error('Invalid audit');
const review = detail === 'review' || audit ? new OpportunityReview() : undefined;
const participants = FOUR_ARMY_IDS.slice(0, count);
if (count !== 3 && labels !== '123') throw Error('Only three armies can be relabelled');
const sites = count === 3 ? labelSites(participants, labels) : participants;
const order = rotateOrder(sites, direction === 'r', Number(offset));
const map = value(
  createExpandedBattleMap({
    sourceMapId: source,
    participants,
    order,
    siteArmies: source === 'skirmish' || source === 'outpost' ? undefined : sites,
    seed,
    layoutVersion: latestExpandedBattleLayout(source, count),
    setupVersion: count === 2 ? 1 : 2,
    ending: count === 2 ? 'short' : 'standard',
    rules: { version: 2, tactics: true },
  }),
);
const trial = new FieldTrial(mode);
let state = value(createFourArmyState(trial.setup(map)));
const overtime = mode === 'overtime';
if ((overtime || mode === 'capital') && count !== 2) throw Error('Expected two armies');
let deadline: number = map.match!.roundLimit!;
const planner = new OperationPlanner(true),
  factory = new FactoryTrial('keep'),
  claims = new ClaimTracker(),
  survival = new Survival();
let rejected = 0,
  hqStarts = 0,
  hq = 0,
  completed = 0,
  ports = 0,
  earlyPorts = 0,
  scans = 0,
  step = 0;
const changes: unknown[] = [],
  events: unknown[] = [],
  turns: unknown[] = [];
let turn = '';
while (state.outcome.type === 'ongoing' && state.round.round <= deadline) {
  if (++step > 12000) throw Error('Exceeded command limit');
  const actor = state.round.order[state.round.index]!;
  const resume = resumeTrace(state);
  if (resume) {
    state = resume.next;
    continue;
  }
  survival.observe(state);
  const o = value(observeFourArmy(state, actor));
  const ranked: ScoredOrder[] = [];
  const options = { difficulty: 'normal', policy: 'balanced' } as const;
  const version = 'four-army-cpu-v26';
  const normal = mode === 'v26' ? chooseFourArmyCpuCommand(o, options, version) : explainFourArmyDecision(trial.ordinary(o), options, version, false, ranked).command;
  if (!normal) throw Error('Expected an active CPU');
  const inspection = planner.inspect(o, deadline);
  const keep = mode === 'v26' ? undefined : factory.select(o, normal, ranked, planner, inspection, deadline);
  const base = keep?.change?.command ?? normal;
  const c = mode === 'v26' || (prefix !== undefined && changes.length >= prefix) ? base : trial.choose(o, base, ranked, planner, inspection, deadline);
  if (audit) {
    const round = state.round.round;
    if (turn !== actor + '/' + round) {
      turn = actor + '/' + round;
      turns.push({
        actor,
        round,
        step,
        reason: inspection.reason,
        plan: inspection.plan,
        units: state.units.filter((u) => u.owner === actor).map((u) => [u.id, u.hp, u.position]),
        scores: fourArmyDeadlineScores(state),
      });
    }
    if (c !== base) changes.push({ step, round, base, c });
    if (c.type === 'attack' || c.type === 'capture' || c.type === 'move' || c.type === 'wait')
      events.push({ step, round, c, missed: count === 2 ? missedEntry(state, o, c, planner, deadline) : undefined });
  }
  if (c.type === 'recon') scans++;
  if (c.type === 'capture' && state.round.round <= 2) {
    const pos = state.units.find((u) => u.id === c.unitId)!.position!;
    const tile = state.board.terrain[pos.y]![pos.x]!;
    if (tile.kind === 'port' && (tile.capturePoints ?? 20) === 20) earlyPorts++;
  }
  const result = applyFieldOrder(state, c);
  const applied = result.applied;
  let next = result.next;
  if (overtime && next.decision) {
    next = applyFieldOrder(withoutCutoff(state), applied).next;
    deadline = 40;
  }
  review?.record(state, next, base, c, applied, step);
  if (applied !== c) {
    rejected++;
    if (audit) events.push({ step, rejected: c, applied });
  }
  if (audit) {
    for (const u of state.units) {
      const hp = next.units.find((v) => v.id === u.id)?.hp ?? 0;
      if (hp < u.hp) events.push({ step, round: state.round.round, id: u.id, from: u.hp, hp });
    }
  }
  for (const e of claims.step(state, next, applied, step, state.round.round)) {
    if (audit) events.push({ step, claim: e });
    if (e.property === 'capital' && e.previousOwner) hqStarts++;
    if (e.end !== 'completed') continue;
    completed++;
    if (e.property === 'capital' && e.previousOwner) hq++;
    if (e.property === 'port') ports++;
  }
  state = next;
}

for (const e of claims.finish(state.decision ? 'deadline' : state.outcome.type === 'ongoing' ? 'limit' : 'match-end')) {
  if (e.property === 'capital' && e.previousOwner) hqStarts++;
}
console.log(
  JSON.stringify({
    mode,
    source,
    deadline,
    round: state.round.round,
    count,
    ...(review && { review }),
    ...(audit && { detail, changes, events, turns, scores: fourArmyDeadlineScores(state) }),
    seed,
    direction,
    offset: Number(offset),
    step,
    rejected,
    natural: state.outcome.type === 'victory' && !state.decision,
    ...(count === 3 && { labels, winner: state.outcome.type === 'victory' ? state.outcome.winner : null }),
    site: state.outcome.type === 'victory' ? sites.indexOf(state.outcome.winner) + 1 : null,
    hqStarts,
    hq,
    completed,
    ports,
    earlyPorts,
    scans,
    all: survival.all,
    capturers: survival.capturers,
    stats: trial.stats,
  }),
);
