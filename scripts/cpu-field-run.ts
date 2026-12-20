import { OpportunityReview } from './cpu-opportunities';
import { fourArmyDeadlineScores } from '../src/game/smallBattle';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { rotateOrder } from './cpu-seats';
import { Survival } from './cpu-traffic';
import { ClaimTracker, explainFourArmyDecision, resumeTrace, type ScoredOrder } from './cpu-diagnostics';
import { FactoryTrial } from './cpu-factory-trial';
import { OperationPlanner } from './cpu-operations';
import { FieldTrial, applyFieldOrder } from './cpu-field';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const [mode, rawSeed, direction, offset, source = 'four-homelands', detail, rawCount = '4'] = process.argv.slice(2);
const seed = Number(rawSeed);
if (!mode || !Number.isSafeInteger(seed) || seed < 1 || !['f', 'r'].includes(direction ?? '') || !offset) throw Error('Expected mode, positive seed, f|r and rotation');
if (source !== 'four-homelands' && source !== 'canyon' && source !== 'marsh' && source !== 'skirmish' && source !== 'outpost') throw Error('Unknown field');
const count = Number(rawCount);
if (![2, 3, 4].includes(count)) throw Error('Invalid participant count');
const audit = detail !== undefined && detail !== 'summary' && detail !== 'review';
const prefix = detail === 'first' ? 1 : detail === 'two' ? 2 : detail?.startsWith('prefix-') ? Number(detail.slice(7)) : undefined;
if (audit && ((detail !== 'audit' && (!Number.isSafeInteger(prefix) || !prefix || prefix < 1)) || !['keep', 'assets', 'damage', 'combined'].includes(mode)))
  throw Error('Invalid audit');
const review = detail === 'review' || audit ? new OpportunityReview() : undefined;
const participants = FOUR_ARMY_IDS.slice(0, count);
const order = rotateOrder(participants, direction === 'r', Number(offset));
const map = value(
  createExpandedBattleMap({
    sourceMapId: source,
    participants,
    order,
    siteArmies: source === 'skirmish' || source === 'outpost' ? undefined : participants,
    seed,
    layoutVersion: latestExpandedBattleLayout(source, count),
    setupVersion: count === 2 ? 1 : 2,
    ending: count === 2 ? 'short' : 'standard',
    rules: { version: 2, tactics: true },
  }),
);
const trial = new FieldTrial(mode);
let state = value(createFourArmyState(trial.setup(map)));
const deadline = map.match!.roundLimit!;
const planner = new OperationPlanner(true),
  factory = new FactoryTrial('keep'),
  claims = new ClaimTracker(),
  survival = new Survival();
let rejected = 0,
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
while (state.outcome.type === 'ongoing') {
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
  const normal = explainFourArmyDecision(trial.ordinary(o), { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v26', false, ranked);
  const inspection = planner.inspect(o, deadline);
  const keep = factory.select(o, normal.command, ranked, planner, inspection, deadline);
  const base = keep.change?.command ?? normal.command;
  const c = prefix !== undefined && changes.length >= prefix ? base : trial.choose(o, base, ranked, planner, inspection, deadline);
  if (audit) {
    const round = state.round.round;
    if (turn !== actor + '/' + round) {
      turn = actor + '/' + round;
      turns.push({ actor, round, step, units: state.units.filter((u) => u.owner === actor).map((u) => [u.id, u.hp, u.position]), scores: fourArmyDeadlineScores(state) });
    }
    if (c !== base) changes.push({ step, round, base, c });
    if (c.type === 'attack' || c.type === 'capture' || c.type === 'move' || c.type === 'wait') events.push({ step, round, c });
  }
  if (c.type === 'recon') scans++;
  if (c.type === 'capture' && state.round.round <= 2) {
    const pos = state.units.find((u) => u.id === c.unitId)!.position!;
    const tile = state.board.terrain[pos.y]![pos.x]!;
    if (tile.kind === 'port' && (tile.capturePoints ?? 20) === 20) earlyPorts++;
  }
  const { applied, next } = applyFieldOrder(state, c);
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
    if (e.end !== 'completed') continue;
    completed++;
    if (e.property === 'capital' && e.previousOwner) hq++;
    if (e.property === 'port') ports++;
  }
  state = next;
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
    natural: !state.decision,
    site: state.outcome.type === 'victory' ? participants.indexOf(state.outcome.winner) + 1 : null,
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
