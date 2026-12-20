import { scoutEntry } from './cpu-scout';
import { InitiativeReview } from './cpu-initiative';
import { Survival } from './cpu-traffic';
import { assignments, exposure } from './cpu-turn-planning';
import { unitStats } from '../src/game/units';
import { alliedArmies } from '../src/game/smallBattle';
import { intercept, type Opportunity } from './cpu-interception';
import { rejectedFourArmyCpuOrder } from '../src/ai/fourArmyCpu';
import { isDeepStrictEqual } from 'node:util';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, isFourArmyCommand, observeFourArmy, type FourArmyState } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from '../src/game/fourArmyFoundation';
import { fourArmyDeadlineScores, supportsStandardEnding } from '../src/game/smallBattle';
import { samePosition } from '../src/game/terrain';
import type { GameResult } from '../src/game/types';
import type { analyzeTrace } from './cpu-analysis';
import { visibleShots } from './cpu-operation-forecast';

type Trace = ReturnType<typeof analyzeTrace>;
function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
function roster(input: unknown): FourArmyId[] {
  if (!Array.isArray(input) || input.length < 2 || input.length > 4 || new Set(input).size !== input.length || !input.every((a) => FOUR_ARMY_IDS.includes(a)))
    throw Error('Invalid replay roster');
  return input;
}
// Only the expanded, tactical layouts used by the operation study.
function initial(trace: Trace) {
  const { multi, order, siteArmies, seed, layoutVersion, setupVersion, rules, deadline, operations } = trace.summary.setup;
  if (
    !operations ||
    (multi !== 'four-homelands' && multi !== 'outpost-assault' && multi !== 'canyon' && multi !== 'skirmish') ||
    typeof seed !== 'number' ||
    !Number.isSafeInteger(seed) ||
    !isDeepStrictEqual(rules, { version: 2, tactics: true })
  )
    throw Error('Unsupported operation replay');
  const armies = roster(order),
    count = armies.length;
  const layout = latestExpandedBattleLayout(multi, count);
  const sites = multi === 'skirmish' ? undefined : roster(siteArmies);
  if (layoutVersion !== layout || setupVersion !== (count === 2 ? 1 : 2) || (sites ? sites.length !== count : siteArmies !== undefined)) throw Error('Unexpected operation layout');
  const map = value(
    createExpandedBattleMap({
      sourceMapId: multi,
      seed,
      participants: FOUR_ARMY_IDS.slice(0, count),
      order: armies,
      siteArmies: sites,
      layoutVersion: layout,
      setupVersion: count === 2 ? 1 : 2,
      rules: { version: 2, tactics: true },
      ...(supportsStandardEnding(multi, count) && { ending: 'standard' }),
    }),
  );
  if (map.match?.roundLimit !== deadline) throw Error('Unexpected deadline');
  return { state: value(createFourArmyState(map)), sites: sites ?? armies };
}

function startClaim(state: FourArmyState, e: Trace['episodes'][number]) {
  const unit = state.units.find((u) => u.id === e.unitId);
  if (!unit?.position || unit.owner !== e.army || !samePosition(unit.position, e.at) || state.board.terrain[e.at.y]?.[e.at.x]?.owner !== e.previousOwner)
    throw Error('Wrong claim origin');
  const view = value(observeFourArmy(state, unit.owner));
  const shots = visibleShots(view, unit.id);
  return {
    frames: [] as Opportunity[],
    seen: new Set(view.units.map((u) => u.id)),
    hp: unit.hp,
    kind: unit.kind,
    single: shots.single?.damage ?? 0,
    pair: shots.pair.reduce((n, s) => n + s.damage, 0),
    hits: [] as { step: number; army: FourArmyId; attacker: string; kind: string; seen: boolean; damage: number; counter: boolean; moved: boolean }[],
  };
}

// Reconstruct actual damage and elimination only after the trace has closed.
// The attacker identities from this replay never reach the selector.
export function operationOutcomes(trace: Trace, interception = false, planning = false, initiative = false, scout = false) {
  const setup = initial(trace);
  const config = trace.summary.setup;
  if (
    scout &&
    (config.operationMode !== 'route' ||
      config.factoryMode ||
      config.operationScope ||
      config.cpu !== 'four-army-cpu-v26' ||
      config.difficulty !== 'normal' ||
      config.policy !== 'balanced')
  )
    throw Error('Scouting requires unscoped route v26 normal balanced');
  const review = initiative ? new InitiativeReview() : undefined;
  const survival = new Survival();
  let state = setup.state;
  const claims = trace.episodes.filter((e) => e.property === 'capital' && e.previousOwner !== undefined);
  const starts = new Map(claims.map((e) => [e.start, e]));
  const active = new Map<string, { e: (typeof claims)[number]; start: ReturnType<typeof startClaim> }>();
  const rejected = new Map(trace.rejections.map((r) => [r.step, r]));
  const events = [];
  const trial = trace.summary.factoryTrial;
  const conflicts = new Map(trial?.conflictSteps.map((step, i) => [step, trial.conflictTargets[i]!]));
  const factoryStaff = [];
  const history: Opportunity[] = [];
  let first: Opportunity | undefined;

  let turn: Opportunity[] = [];
  for (const [index, order] of trace.orders.entries()) {
    survival.observe(state);
    const step = index + 1;
    const command = order.command;
    if (!isFourArmyCommand(command) || command.actor !== order.actor || order.round !== state.round.round) throw Error('Invalid replay order');
    review?.record(state, rejected.has(step) ? rejectedFourArmyCpuOrder(command) : command, Number(trace.summary.setup.deadline), step);
    if (planning || scout) {
      const applied = rejected.has(step) ? rejectedFourArmyCpuOrder(command) : command;
      const current = { step, state, actor: command.actor, applied };
      history.push(current);
      if (first?.actor !== command.actor || first.state.round.round !== order.round) first = current;
    }
    if (conflicts.has(step)) {
      if (command.type !== 'move') throw Error('Missing factory move');
      const o = value(observeFourArmy(state, command.actor));
      const tile = o.board.terrain[command.destination.y]?.[command.destination.x];
      if (tile?.kind !== 'factory' || (tile.owner && alliedArmies(o.match, o.viewer, tile.owner))) throw Error('Unexpected factory destination');
      const others = o.units.filter((u) => u.owner === o.viewer && u.id !== command.unitId && unitStats[u.kind].capturePower > 0);
      const deployed = others.filter((u) => u.position);
      const ready = deployed.filter((u) => !u.hasMoved && !u.hasActed);
      const target = conflicts.get(step)!;
      const allocation = planning && first ? assignments(first, command.destination, target, Number(trace.summary.setup.deadline)) : undefined;
      factoryStaff.push({ allocation, step, army: o.viewer, worker: command.unitId, others: others.length, deployed: deployed.length, ready: ready.map((u) => u.id) });
    }
    const claim = starts.get(step);
    if (interception && (turn[0]?.actor !== command.actor || turn[0]?.state.round.round !== order.round)) turn = [];
    if (claim) {
      const start = startClaim(state, claim);
      start.frames.push(...turn);
      active.set(claim.unitId, { e: claim, start });
    }
    const r = applyFourArmyCommand(state, command);
    const rejection = rejected.get(step);
    if (r.ok === !!rejection || (!r.ok && r.error !== rejection?.error)) throw Error('Inconsistent rejection');
    if (rejection && !isDeepStrictEqual(rejection.applied, rejectedFourArmyCpuOrder(command))) throw Error('Unexpected rejected order fallback');
    const next = r.ok ? r.value : value(applyFourArmyCommand(state, rejection?.applied));
    const frame = interception && command.type !== 'resume' ? { step, state, actor: command.actor, applied: r.ok ? command : rejectedFourArmyCpuOrder(command) } : undefined;
    if (frame) turn.push(frame);
    for (const [id, { e, start }] of active) {
      if (frame && step > e.start && frame.actor === e.army) start.frames.push(frame);
      const before = state.units.find((u) => u.id === id)!;
      const after = next.units.find((u) => u.id === id);
      if (r.ok && command.type === 'attack' && (command.targetId === id || command.unitId === id) && (!after || after.hp < before.hp)) {
        const counter = command.unitId === id;
        const enemy = state.units.find((u) => u.id === (counter ? command.targetId : command.unitId))!;
        start.hits.push({
          step,
          army: enemy.owner,
          attacker: enemy.id,
          kind: enemy.kind,
          seen: start.seen.has(enemy.id),
          damage: before.hp - (after?.hp ?? 0),
          counter,
          moved: enemy.hasMoved,
        });
      }
      if (step !== e.stop) continue;
      const { hp, kind, single, pair, hits } = start;
      if ((e.end === 'lost') !== !after) throw Error('Inconsistent capture survival');
      const cause = e.end === 'lost' ? lossCause(step, hits, !next.alive.includes(before.owner)) : e.end;
      const windows =
        interception && cause === 'attack' && hits.length >= 2
          ? hits.map((hit, index) => {
              const previous = hits
                .slice(0, index)
                .reverse()
                .find((h) => h.attacker === hit.attacker);
              const since = previous?.step ?? e.start;
              const frames = start.frames.filter((f) => f.step > since && f.step < hit.step);
              // Pre-capture branches measure only the possibility of killing
              // the attacker. The subsequent approach may no longer be legal.
              const preparation = previous
                ? undefined
                : intercept(
                    start.frames.filter((f) => f.step < e.start),
                    id,
                    hit.attacker,
                  );
              const repeatAttack = !hit.counter && hits.slice(0, index).some((h) => !h.counter && h.attacker === hit.attacker);
              return { attacker: hit.attacker, step: hit.step, since, repeated: !!previous, repeatAttack, preparation, ...intercept(frames, id, hit.attacker) };
            })
          : undefined;
      const artillery = (planning || scout) && cause === 'attack' ? hits.filter((h) => !h.counter && h.kind === 'artillery') : [];
      const escorts =
        planning || scout
          ? artillery
              .filter((h, i) => artillery.findIndex((v) => v.attacker === h.attacker) === i && artillery.slice(i + 1).some((v) => v.attacker === h.attacker))
              .map((h) => {
                const e = exposure(history, id, h.attacker, h.step, planning);
                const probe = scout && e.primary && e.by === 'capturer' && e.entry ? scoutEntry(history[e.entry - 1]!, Number(config.deadline)) : undefined;
                return { ...e, probe };
              })
          : undefined;
      events.push({
        escorts,
        windows,
        start: e.start,
        stop: step,
        unitId: id,
        army: e.army,
        target: e.previousOwner,
        attempts: e.attempts,
        remaining: e.remaining,
        hp,
        kind,
        single,
        pair,
        hits,
        cause,
      });
      active.delete(id);
    }
    state = next;
  }
  if (
    events.length !== claims.length ||
    state.outcome.type === 'ongoing' ||
    (state.outcome.type === 'victory' ? state.outcome.winner : undefined) !== trace.summary.winner ||
    (state.decision ? 'deadline' : state.outcome.type) !== trace.summary.result
  )
    throw Error('Replay result mismatch');
  const scores = fourArmyDeadlineScores(state);
  const site = trace.summary.setup.multi === 'four-homelands' ? setup.sites[3] : undefined;
  return {
    events,
    ...(review && { initiative: review.turns }),
    survival: { all: survival.all, capturers: survival.capturers },
    ...(trace.summary.factoryTrial && { factoryStaff }),
    scores,
    eliminations: state.eliminations,
    sites: setup.sites,
    ...(site && { site4: siteOutcome(site, state.outcome.type === 'victory' ? state.outcome.winner : undefined, scores, events) }),
  };
}

export function siteOutcome(
  site: FourArmyId,
  winner: FourArmyId | undefined,
  scores: ReturnType<typeof fourArmyDeadlineScores>,
  events: readonly { army: string; target: unknown; cause: string }[],
) {
  const own = scores.find((s) => s.army === site);
  const top = scores[0];
  const capturedBy = events.find((e) => e.target === site && e.cause === 'completed')?.army;
  if (!own) return { army: site, result: capturedBy ? 'hq' : 'eliminated', capturedBy };
  if (!winner || site === winner) return { army: site, result: winner ? 'win' : 'draw' };
  if (!top || top.army !== winner) throw Error('Unexpected four-homelands winner');
  return { army: site, result: top.properties === own.properties ? 'hp' : 'properties', propertyGap: top.properties - own.properties, hpGap: top.hp - own.hp };
}

export function lossCause(step: number, hits: readonly { step: number; counter: boolean }[], eliminated: boolean) {
  const last = hits.at(-1);
  if (last?.step === step) return last.counter ? 'counter' : 'attack';
  if (eliminated) return 'eliminated';
  throw Error('Unexplained claim end');
}
