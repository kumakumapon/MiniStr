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
export function operationOutcomes(trace: Trace) {
  const setup = initial(trace);
  let state = setup.state;
  const claims = trace.episodes.filter((e) => e.property === 'capital' && e.previousOwner !== undefined);
  const starts = new Map(claims.map((e) => [e.start, e]));
  const active = new Map<string, { e: (typeof claims)[number]; start: ReturnType<typeof startClaim> }>();
  const rejected = new Map(trace.rejections.map((r) => [r.step, r]));
  const events = [];
  for (const [index, order] of trace.orders.entries()) {
    const step = index + 1;
    const command = order.command;
    if (!isFourArmyCommand(command) || command.actor !== order.actor || order.round !== state.round.round) throw Error('Invalid replay order');
    const claim = starts.get(step);
    if (claim) active.set(claim.unitId, { e: claim, start: startClaim(state, claim) });
    const r = applyFourArmyCommand(state, command);
    const rejection = rejected.get(step);
    if (r.ok === !!rejection || (!r.ok && r.error !== rejection?.error)) throw Error('Inconsistent rejection');
    if (rejection && !isDeepStrictEqual(rejection.applied, rejectedFourArmyCpuOrder(command))) throw Error('Unexpected rejected order fallback');
    const next = r.ok ? r.value : value(applyFourArmyCommand(state, rejection?.applied));
    for (const [id, { e, start }] of active) {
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
      events.push({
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
