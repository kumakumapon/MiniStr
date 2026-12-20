import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { rotateOrder } from './cpu-seats';
import { Survival } from './cpu-traffic';
import { ClaimTracker, explainFourArmyDecision, resumeTrace, type ScoredOrder } from './cpu-diagnostics';
import { FactoryTrial } from './cpu-factory-trial';
import { OperationPlanner } from './cpu-operations';
import { FieldTrial } from './cpu-field';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const [mode, rawSeed, direction, offset] = process.argv.slice(2);
const seed = Number(rawSeed);
if (!mode || !Number.isSafeInteger(seed) || seed < 1 || !['f', 'r'].includes(direction ?? '') || !offset) throw Error('Expected mode, positive seed, f|r and rotation');
const participants = [...FOUR_ARMY_IDS];
const order = rotateOrder(participants, direction === 'r', Number(offset));
const map = value(
  createExpandedBattleMap({
    sourceMapId: 'four-homelands',
    participants,
    order,
    siteArmies: participants,
    seed,
    layoutVersion: latestExpandedBattleLayout('four-homelands', 4),
    setupVersion: 2,
    ending: 'standard',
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
let hq = 0,
  completed = 0,
  ports = 0,
  earlyPorts = 0,
  scans = 0,
  step = 0;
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
  const c = trial.choose(o, keep.change?.command ?? normal.command, ranked, planner, inspection, deadline);
  if (c.type === 'recon') scans++;
  if (c.type === 'capture' && state.round.round <= 2) {
    const pos = state.units.find((u) => u.id === c.unitId)!.position!;
    const tile = state.board.terrain[pos.y]![pos.x]!;
    if (tile.kind === 'port' && (tile.capturePoints ?? 20) === 20) earlyPorts++;
  }
  const next = value(applyFourArmyCommand(state, c));
  for (const e of claims.step(state, next, c, step, state.round.round)) {
    if (e.end !== 'completed') continue;
    completed++;
    if (e.property === 'capital' && e.previousOwner) hq++;
    if (e.property === 'port') ports++;
  }
  state = next;
}
if (state.outcome.type !== 'victory') throw Error('Unexpected result');
console.log(
  JSON.stringify({
    mode,
    seed,
    direction,
    offset: Number(offset),
    step,
    natural: !state.decision,
    site: participants.indexOf(state.outcome.winner) + 1,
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
