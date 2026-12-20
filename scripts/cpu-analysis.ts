import { retentionTurns } from './cpu-retention';
import { openingModes } from './cpu-opening-trial';
import { isFourArmyCommand } from '../src/game/fourArmyEngine';
import { factoryModes } from './cpu-factory-trial';
import { appliesToSite, operationScopes, operationModes } from './cpu-operation-trial';
import { combineForecasts, forecastReview } from './cpu-forecast-analysis';
import { trafficModes } from './cpu-traffic';
import { classifyDeadline } from './cpu-deadline';
import { isDeepStrictEqual } from 'node:util';
import { finishModes } from './cpu-finish-trial';

type Row = Record<string, unknown>;
function record(input: unknown): Row {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a trace object');
  return input as Row;
}
function positive(input: unknown) {
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < 1) throw Error('Expected a positive integer');
  return input;
}
function text(input: unknown) {
  if (typeof input !== 'string' || !input) throw Error('Expected a trace identifier');
  return input;
}

function location(input: unknown) {
  const { x, y } = record(input);
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0) throw Error('Invalid property position');
  return { x, y };
}
// Check the opening decision independently of the normal operation override.
// A protected turn must not issue any of the three reserved orders.
class OpeningReview {
  private pending: unknown[] = [];
  private turn = '';
  readonly summary = { planned: 0, atRisk: 0, protected: 0, cancelled: 0, advanced: 0, started: 0, changed: 0, first: undefined as undefined | { step: number; previous: Row } };
  record(mode: unknown, input: unknown, order: Order, step: number) {
    const { actor, round, command } = order;
    const key = actor + '/' + round;
    const first = this.turn !== key;
    if (first) {
      if (this.pending.length) throw Error('Unfinished opening assignment');
      this.turn = key;
    }
    if (input === undefined) {
      if (this.pending.length > 0 && this.pending.length < 3) throw Error('Interrupted opening assignment');
      return;
    }
    if (!mode) throw Error('Missing opening mode');
    const event = record(input);
    const counts = this.summary;
    if (event.opening !== undefined) {
      const pair = record(event.opening);
      const a = pair.advance,
        b = pair.factory;
      if (
        !first ||
        !isFourArmyCommand(a) ||
        !isFourArmyCommand(b) ||
        a.type !== 'move' ||
        b.type !== 'move' ||
        a.actor !== actor ||
        b.actor !== actor ||
        a.unitId === b.unitId ||
        isDeepStrictEqual(a.destination, b.destination) ||
        text(pair.target) === actor ||
        !Array.isArray(pair.lost) ||
        !Array.isArray(pair.workerShots)
      )
        throw Error('Invalid opening pair');
      const risk = [...pair.lost, ...pair.workerShots].map(text).length > 0;
      if (pair.protectedShot !== (mode === 'protect' && risk)) throw Error('Invalid opening protection');
      counts.planned++;
      if (risk) counts.atRisk++;
      if (pair.protectedShot) counts.protected++;
      else this.pending = [a, b, { type: 'capture', actor, unitId: b.unitId }];
    }
    if (event.cancelled === true) {
      if (!this.pending.length || event.command || event.previous || event.stage) throw Error('Invalid opening cancellation');
      counts.cancelled++;
      this.pending = [];
      return;
    }
    if (event.stage === undefined && event.opening !== undefined && !event.previous && !event.command) return;
    if (!this.pending.length || event.stage !== 4 - this.pending.length || !isDeepStrictEqual(event.command, command) || !isDeepStrictEqual(this.pending.shift(), command))
      throw Error('Invalid opening order');
    if (event.stage === 1) counts.advanced++;
    if (event.stage === 3) counts.started++;
    if (event.previous !== undefined) {
      const previous = record(event.previous);
      if (!isFourArmyCommand(previous) || previous.actor !== actor || isDeepStrictEqual(previous, command)) throw Error('Invalid previous opening order');
      counts.changed++;
      counts.first ??= { step, previous };
    }
  }
}
class RetentionReview {
  private active = new Map<string, { role: Row; turns: Set<number>; overrides: Set<number> }>();
  private proposed?: Row;
  private releases = new Map<string, number>();
  private assignments = 0;
  private turns = 0;
  private overrides = 0;
  private multiple = 0;
  record(row: Row, order: Order) {
    const { actor, round } = order;
    const open = row.opening === undefined ? undefined : record(row.opening);
    if (open?.opening) {
      const pair = record(open.opening);
      this.proposed = pair.protectedShot ? undefined : { round, unitId: record(pair.advance).unitId, target: pair.target };
    }
    const current = this.active.get(actor);
    const age = current ? round - positive(current.role.round) : 0;
    if (age > 0 !== (row.retention !== undefined)) throw Error('Missing or unexpected retention record');
    if (current && age > 0) {
      const { reason, overrode, ...role } = record(row.retention);
      if (!isDeepStrictEqual(role, current.role) || age > retentionTurns !== (reason === 'expired')) throw Error('Wrong retained assignment');
      if (reason === 'feasible') {
        const plan = record(record(row.operation).plan);
        if (plan.target !== role.target || plan.unitId !== role.unitId || typeof overrode !== 'boolean') throw Error('Wrong retained plan');
        if (!current.turns.has(round)) {
          current.turns.add(round);
          this.turns++;
          if (current.turns.size === 2) this.multiple++;
        }
        if (overrode && !current.overrides.has(round)) {
          current.overrides.add(round);
          this.overrides++;
        }
      } else {
        const end = text(reason);
        if (!['expired', 'unavailable', 'no-target', 'unknown-route', 'no-capturer', 'too-late', 'delay'].includes(end) || overrode !== undefined)
          throw Error('Invalid assignment end');
        this.releases.set(end, (this.releases.get(end) ?? 0) + 1);
        this.active.delete(actor);
      }
    }
    const starts = open?.stage === 3 && !row.error && !this.active.has(actor);
    if (starts !== (row.assigned !== undefined)) throw Error('Wrong retention start');
    if (starts) {
      if (!this.proposed || !isDeepStrictEqual(row.assigned, this.proposed)) throw Error('Wrong retention pair');
      this.active.set(actor, { role: this.proposed, turns: new Set(), overrides: new Set() });
      this.assignments++;
    }
  }
  summary(input: unknown, orders: Order[]) {
    let first;
    if (input !== undefined) {
      const event = record(input),
        step = positive(event.step),
        previous = event.previous;
      const order = orders[step - 1];
      if (!order || !this.overrides || !isFourArmyCommand(previous) || previous.actor !== order.actor || isDeepStrictEqual(previous, order.command))
        throw Error('Invalid retention divergence');
      first = { step, previous };
    }
    return { assignments: this.assignments, turns: this.turns, multiple: this.multiple, overrides: this.overrides, releases: Object.fromEntries(this.releases), first };
  }
}
function counters() {
  return {
    starts: 0,
    completed: 0,
    neutralCompletions: 0,
    lost: 0,
    left: 0,
    reset: 0,
    deadline: 0,
    'match-end': 0,
    limit: 0,
    shortAtStart: 0,
    shortAfterStart: 0,
    lostWithCapital: 0,
    shortAtDeadline: 0,
    lostOnAttack: 0,
    leftByMove: 0,
  };
}
const supportReasons = ['supported', 'available', 'before-arrival', 'no-option', 'unseen'] as const;
type Claim = {
  hits?: { step: number; attacker: string; before: number; after: number; reason: (typeof supportReasons)[number] }[];
  start: number;
  round: number;
  army: string;
  unitId: string;
  at: ReturnType<typeof location>;
  property: string;
  required: number;
  available?: number;
  attempts: number;
  firstShortStep?: number;
};
type Order = { actor: string; round: number; command: Row };
const ends = ['completed', 'lost', 'left', 'reset', 'deadline', 'match-end', 'limit'] as const;

// Count A -> B -> A, ignoring consecutive duplicates. Destinations are
// movement orders, not evidence of the actual path through hidden tiles.
function reversals(history: Map<string, string[]>, key: string, value: string) {
  const recent = history.get(key) ?? [];
  if (recent.at(-1) === value) return 0;
  history.set(key, [...recent.slice(-1), value]);
  return Number(recent[0] === value);
}

function operationSummary(setup: Row, orders: Order[], frames: Map<number, Row>, result: Row, lastStart: number) {
  const report = record(result.operations);
  const deadline = positive(setup.deadline);
  if (!Array.isArray(report.episodes) || !Array.isArray(report.openings) || !Array.isArray(setup.order)) throw Error('Invalid operation report');
  const history = new Map<number, Row>(),
    lastStop = new Map<string, number>();
  const ends: Record<string, number> = {},
    lanes: Record<string, number> = {},
    reasons: Record<string, number> = {};
  const targets = new Map<string, string[]>(),
    destinations = new Map<string, string[]>();
  let targetReturns = 0,
    moveReturns = 0;
  for (const { command } of orders) {
    if (command.type === 'move') {
      const p = location(command.destination);
      moveReturns += reversals(destinations, text(command.unitId), p.x + ',' + p.y);
    }
  }
  for (const item of report.episodes) {
    const e = record(item),
      start = positive(e.start),
      stop = positive(e.stop),
      actor = text(e.actor),
      end = text(e.end);
    if (
      start <= (lastStop.get(actor) ?? 0) ||
      stop < start ||
      stop > orders.length ||
      orders[start - 1]?.actor !== actor ||
      frames.get(start)?.start !== start ||
      !setup.order.includes(e.target) ||
      e.target === actor ||
      !['completed', 'retargeted', 'reassigned', 'eliminated', 'target-gone', 'lost', 'no-capturer', 'unknown-route', 'no-target', result.result].includes(end)
    )
      throw Error('Invalid operation episode');
    const command = orders[stop - 1]!.command;
    if (end === 'completed' && (command.type !== 'capture' || command.unitId !== e.unitId)) throw Error('Invalid operation completion');
    targetReturns += reversals(targets, actor, text(e.target));
    history.set(start, e);
    lastStop.set(actor, stop);
    ends[end] = (ends[end] ?? 0) + 1;
  }
  const firstRisk = new Map<
    string,
    { actor: string; step: number; round: number; reason: string; delay: unknown; previousStep?: number; transition: string; recoveredAt?: number }
  >();
  const previousStep = new Map<string, number>();
  const firstOutlook = new Map<string, string>();
  let advanced = 0,
    threatened = 0;
  for (const [step, f] of frames) {
    const { actor, round } = orders[step - 1]!,
      reason = text(f.reason);
    if (step >= lastStart && !firstOutlook.has(actor)) firstOutlook.set(actor, reason);
    if (!f.plan) {
      if (f.start !== undefined || !['no-capturer', 'unknown-route', 'no-target'].includes(reason)) throw Error('Invalid absent operation');
    } else {
      const plan = record(f.plan),
        e = history.get(positive(f.start));
      if (!e || e.actor !== actor || text(plan.unitId) !== e.unitId || plan.target !== e.target || positive(e.start) > step || step > positive(e.stop))
        throw Error('Unmatched operation');
      const optimistic = positive(plan.earliest),
        finish = positive(plan.finish),
        earliest = positive(f.earliest);
      if (
        typeof plan.turns !== 'number' ||
        !Number.isSafeInteger(plan.turns) ||
        plan.turns < 0 ||
        !Array.isArray(plan.forward) ||
        optimistic !== round + Math.max(0, plan.turns - 1) + positive(plan.required) - 1 ||
        earliest > optimistic ||
        !['none', 'spent', 'movement-budget', 'friendly', 'enemy', 'both', 'either', 'zoc'].includes(text(plan.delay)) ||
        (plan.nextBlocked !== undefined && (plan.nextBlocked !== true || setup.operationMode !== 'route' || plan.delay !== 'spent' || !plan.turns)) ||
        plan.arrival !== round + Number(!!plan.nextBlocked) + Math.max(0, plan.turns - 1) + Number(plan.turns > 0 && plan.delay !== 'none') ||
        finish !== optimistic + Number(!!plan.nextBlocked) + Number(plan.delay !== 'none') ||
        reason !== (earliest > deadline ? 'too-late' : finish > deadline ? 'delay' : 'feasible')
      )
        throw Error('Invalid operation estimate');
      if (plan.attack) threatened++;
      if (f.action === 'advanced') advanced++;
    }
    reasons[reason] = (reasons[reason] ?? 0) + 1;
    if (step >= lastStart) {
      const risk = firstRisk.get(actor);
      if (reason !== 'feasible' && !risk) {
        const before = previousStep.get(actor);
        const transition = before === undefined ? 'initial' : orders[before - 1]!.round !== round ? 'next-turn' : text(frames.get(before)?.action ?? 'other-command');
        firstRisk.set(actor, { actor, step, round, reason, delay: f.plan && record(f.plan).delay, previousStep: before, transition });
      }
      if (risk && reason === 'feasible') risk.recoveredAt ??= step;
      previousStep.set(actor, step);
    }
  }
  const seen = new Set<number>();
  for (const item of report.openings) {
    const event = record(item),
      step = positive(event.step),
      stop = positive(event.stop),
      end = text(event.end);
    const order = orders[step - 1],
      frame = frames.get(step),
      plan = record(frame?.plan);
    if (
      seen.has(step) ||
      stop <= step ||
      stop > orders.length ||
      order?.actor !== event.actor ||
      order?.command.type !== 'move' ||
      order.command.unitId !== event.by ||
      event.unitId !== plan.unitId ||
      event.target !== plan.target ||
      !Array.isArray(plan.forward) ||
      plan.forward.length ||
      !Array.isArray(event.tiles) ||
      !event.tiles.length ||
      !['used', 'other', 'unused', 'reblocked', result.result].includes(end)
    )
      throw Error('Invalid operation opening');
    seen.add(step);
    lanes[end] = (lanes[end] ?? 0) + 1;
  }
  return {
    episodes: history.size,
    ends,
    lanes,
    reasons,
    advanced,
    threatened,
    targetReturns,
    moveReturns,
    firstOutlook: Object.fromEntries(firstOutlook),
    firstRisk: [...firstRisk.values()],
  };
}

function lossSummary(
  ops: ReturnType<typeof operationSummary>,
  frames: Map<number, Row>,
  events: Map<number, Row>,
  category: string,
  deadline: number,
  orders: Order[],
  phaseStart: number,
) {
  const cases = [];
  const changes: Record<string, number> = {};
  for (const [step, event] of events) {
    const change = text(event.change),
      status = text(event.status);
    const current = frames.get(step)?.plan;
    if (!['same', 'unit', 'target', 'both', 'no-plan'].includes(change) || !['kept', 'optional', 'restored', 'still-late', 'unavailable', 'lost'].includes(status))
      throw Error('Invalid operation change');
    if (current) {
      const plan = record(current),
        chosen = record(event.chosen);
      if (chosen.unitId !== plan.unitId || chosen.target !== plan.target || chosen.finish !== plan.finish) throw Error('Mismatched operation choice');
    } else if (event.chosen !== undefined || change !== 'no-plan') throw Error('Unexpected operation choice');
    if (event.previous) {
      const previous = record(event.previous);
      const expected =
        change === 'same' ? 'kept' : positive(previous.finish) <= deadline ? 'optional' : current && positive(record(current).finish) <= deadline ? 'restored' : 'still-late';
      if (status !== expected) throw Error('Invalid operation status');
    } else if (status !== 'lost' && status !== 'unavailable') throw Error('Missing former estimate');
    if (!['same', 'no-plan'].includes(change)) {
      const k = change + '/' + status;
      changes[k] = (changes[k] ?? 0) + 1;
    }
  }
  if (['out-of-range', 'blocked-entry', 'unused-entry'].includes(category)) {
    for (const risk of ops.firstRisk) {
      if (risk.transition !== 'next-turn') continue;
      const { actor, step, previousStep } = risk;
      const e = record(events.get(step)),
        before = record(e.before),
        old = record(frames.get(positive(previousStep))?.plan);
      if (
        e.previousStep !== previousStep ||
        before.unitId !== old.unitId ||
        before.target !== old.target ||
        before.hp !== old.hp ||
        before.finish !== old.finish ||
        positive(e.elapsed) !== risk.round - orders[positive(previousStep) - 1]!.round ||
        !Array.isArray(e.hits) ||
        !Array.isArray(e.moved) ||
        typeof e.conflict !== 'boolean'
      )
        throw Error('Invalid operation loss');
      const hitSteps = [];
      for (const item of e.hits) {
        const hit = record(item),
          at = positive(hit.step);
        if (
          at < positive(previousStep) ||
          at >= step ||
          orders[at - 1]?.command.type !== hit.command ||
          typeof hit.after !== 'number' ||
          hit.after < 0 ||
          hit.after >= positive(hit.before)
        )
          throw Error('Invalid operation damage');
        if (hit.attacker !== undefined) {
          const command = orders[at - 1]!.command;
          if (command.type !== 'attack' || command.unitId !== hit.attacker || command.targetId !== old.unitId) throw Error('Invalid operation attacker');
          hitSteps.push(at);
        }
      }
      function meets(value: unknown) {
        if (value === undefined) return null;
        const p = record(value);
        if (p.unitId !== old.unitId || p.target !== old.target) throw Error('Expected original operation');
        return positive(p.finish) <= deadline;
      }
      const alternatives = { ready: meets(e.ready), restoreUnit: meets(e.restoreUnit), undoMoves: meets(e.undoMoves), restoreBoth: meets(e.restoreBoth) };
      if (meets(e.previous) || (e.conflict && (alternatives.undoMoves !== null || alternatives.restoreBoth !== null))) throw Error('Inconsistent operation loss');
      // A spent action already costs one turn in the previous estimate.
      // Count only elapsed rounds not covered by that allowance.
      const slack = deadline - positive(old.finish);
      const clockOnly = positive(old.finish) + positive(e.elapsed) - Number(old.delay !== 'none');
      const extraRounds = e.chosen ? positive(record(e.chosen).finish) - deadline : undefined;
      if (e.extraRounds !== extraRounds || before.delay !== old.delay || before.turns !== old.turns) throw Error('Inconsistent operation timing');
      const phaseChanges: Record<string, number> = {};
      for (const [at, event] of events) {
        if (at < phaseStart || orders[at - 1]?.actor !== actor || ['same', 'no-plan'].includes(text(event.change))) continue;
        const k = text(event.change) + '/' + text(event.status);
        phaseChanges[k] = (phaseChanges[k] ?? 0) + 1;
      }
      cases.push({ ...risk, change: text(e.change), status: text(e.status), hitSteps, slack, clockOnly, alternatives, phaseChanges, detail: e });
    }
  }
  return { cases, changes };
}

/** Read only confirmed actions. A capture that spans turns is one observation. */
export function analyzeTrace(lines: Iterable<string>) {
  let setup: Row | undefined;
  let result: Row | undefined;
  const orders: Order[] = [];
  const frames = new Map<number, Row>();
  const losses = new Map<number, Row>();
  const forecasts = new Map<number, Row>();
  const active = new Map<string, Claim>();
  const all = counters(),
    capital = counters();
  const episodes = [];
  const rejections = [];
  const assignments = new Map<string, { round: number; target: string; worker: string }>();
  const opening = new OpeningReview();
  const retention = new RetentionReview();
  const conflictSteps: number[] = [];
  const conflictTargets: string[] = [];
  let conflicts = 0,
    backups = 0,
    redirects = 0;
  let firstFactory: { step: number; avoided: Row } | undefined;
  let changed = 0,
    firstMoves = 0,
    openedMoves = 0;
  let promoted = 0,
    promotionChanges = 0;
  let moves = 0,
    followUps = 0;
  let firstChange: { step: number; original: Row } | undefined;
  const pending = new Map<string, string[]>();
  let lastTurn = '';
  let opportunities = 0;
  let firstOpportunity: { step: number; round: number; actor: string; unitId: string } | undefined;
  for (const line of lines) {
    if (!line.trim()) continue;
    const row = record(JSON.parse(line));
    if (!setup) {
      if (row.type !== 'setup' || !!row.classic === !!row.multi) throw Error('Missing trace setup');
      if (
        row.supportBonus !== undefined &&
        (row.cpu !== 'four-army-cpu-v26' ||
          !row.multi ||
          row.control !== undefined ||
          row.compare !== undefined ||
          typeof row.supportBonus !== 'number' ||
          !Number.isSafeInteger(row.supportBonus) ||
          row.supportBonus < 0 ||
          row.supportBonus > 2200)
      )
        throw Error('Invalid support bonus setup');
      if (
        row.finishMode !== undefined &&
        (!finishModes.some((m) => m === row.finishMode) ||
          row.cpu !== 'four-army-cpu-v26' ||
          !row.multi ||
          row.compare !== undefined ||
          row.control !== undefined ||
          row.supportBonus !== undefined)
      )
        throw Error('Invalid finish trial setup');
      if (
        row.trafficMode !== undefined &&
        (!trafficModes.some((mode) => mode === row.trafficMode) ||
          !row.multi ||
          row.cpu !== 'four-army-cpu-v26' ||
          row.finishMode !== undefined ||
          row.control !== undefined ||
          row.supportBonus !== undefined ||
          row.compare !== undefined)
      )
        throw Error('Invalid traffic mode');
      if (
        row.operations !== undefined &&
        (row.operations !== true ||
          row.cpu !== 'four-army-cpu-v26' ||
          !row.multi ||
          row.control !== undefined ||
          row.compare !== undefined ||
          row.finishMode !== undefined ||
          row.supportBonus !== undefined ||
          row.trafficMode !== undefined)
      )
        throw Error('Invalid operations setup');
      if (
        row.operationScope !== undefined &&
        (row.operationMode !== 'route' ||
          row.multi !== 'four-homelands' ||
          !Array.isArray(row.siteArmies) ||
          row.siteArmies.length !== 4 ||
          !Array.isArray(row.order) ||
          row.order.length !== 4 ||
          new Set(row.siteArmies).size !== 4 ||
          !row.siteArmies.every((a) => Array.isArray(row.order) && row.order.includes(a)) ||
          !operationScopes.some((s) => s === row.operationScope))
      )
        throw Error('Invalid operation scope');
      if (row.factoryMode !== undefined && (row.operationMode !== 'route' || row.operationScope !== undefined || !factoryModes.some((m) => m === row.factoryMode)))
        throw Error('Invalid factory trial');
      if (row.openingMode !== undefined && (row.factoryMode !== 'keep' || !openingModes.some((m) => m === row.openingMode))) throw Error('Invalid opening trial');
      if (row.firstOpening !== undefined && (row.firstOpening !== true || row.openingMode !== 'protect' || row.retain !== undefined)) throw Error('Invalid first opening trial');
      if (row.retain !== undefined && (row.retain !== true || row.openingMode !== 'protect')) throw Error('Invalid retention trial');
      if (row.operationMode !== undefined && (!row.operations || row.operationLoss !== undefined || !operationModes.some((mode) => mode === row.operationMode)))
        throw Error('Invalid operation trial setup');
      if (row.operationLoss !== undefined && (row.operationLoss !== true || !row.operations)) throw Error('Invalid operation loss setup');
      if (row.operationForecast !== undefined && (row.operationForecast !== true || !row.operationLoss)) throw Error('Invalid forecast setup');
      setup = row;
      continue;
    }
    if (result) throw Error('Unexpected data after result');
    let applied: Row | undefined;
    if (row.type === 'decision') {
      if (row.step !== orders.length + 1) throw Error('Nonconsecutive step');
      const actor = text(row.actor),
        round = positive(row.round),
        command = record(row.command);
      text(command.type);
      orders.push({ actor, round, command });
      if (setup.firstOpening && row.opening !== undefined && (opening.summary.started || opening.summary.cancelled)) throw Error('Repeated first opening');
      if (setup.openingMode || row.opening !== undefined) opening.record(setup.openingMode, row.opening, orders.at(-1)!, orders.length);
      if (setup.retain) retention.record(row, orders.at(-1)!);
      else if (row.assigned !== undefined || row.retention !== undefined) throw Error('Unexpected retention');
      if (setup.operations && command.type !== 'resume') frames.set(orders.length, record(row.operation));
      else if (row.operation !== undefined) throw Error('Unexpected operation');
      if (row.operationForecast !== undefined) {
        if (!setup.operationForecast || !frames.has(orders.length)) throw Error('Unexpected forecast record');
        forecasts.set(orders.length, record(row.operationForecast));
      }
      if (row.operationLoss !== undefined) {
        if (!setup.operationLoss || !frames.has(orders.length)) throw Error('Unexpected operation loss');
        losses.set(orders.length, record(row.operationLoss));
      }
      if (row.factory !== undefined) {
        const event = record(row.factory);
        const plan = record(record(row.operation).plan);
        const target = text(event.target),
          worker = text(event.worker),
          assigned = positive(event.round);
        if (!setup.factoryMode || command.type !== 'move' || command.actor !== actor || event.actor !== actor || plan.unitId !== command.unitId || plan.target !== target)
          throw Error('Invalid factory assignment');
        if (event.avoided) {
          const avoided = record(event.avoided);
          if (
            assigned !== round ||
            worker !== command.unitId ||
            row.originalCommand ||
            event.backup ||
            avoided.type !== 'move' ||
            avoided.actor !== actor ||
            avoided.unitId !== worker ||
            isDeepStrictEqual(command, avoided)
          )
            throw Error('Invalid factory conflict');
          firstFactory ??= { step: orders.length, avoided };
          assignments.set(actor, { round, target, worker });
          conflictSteps.push(orders.length);
          conflictTargets.push(target);
          conflicts++;
        } else {
          const dest = location(command.destination);
          if (setup.factoryMode === 'reserve') {
            const preferred = record(event.preferred);
            if (preferred.type !== 'move' || preferred.actor !== actor || preferred.unitId !== worker || !event.redirected) throw Error('Invalid advance assignment');
            firstFactory ??= { step: orders.length, avoided: record(row.originalCommand) };
          } else if (event.preferred !== undefined || !isDeepStrictEqual(assignments.get(actor), { round: assigned, target, worker })) throw Error('Missing factory assignment');
          if (
            setup.factoryMode === 'keep' ||
            assigned > round ||
            round - assigned > (setup.factoryMode === 'relay' ? 1 : 0) ||
            event.backup !== command.unitId ||
            worker === event.backup ||
            event.redirected !== !!row.originalCommand ||
            !Array.isArray(plan.forward) ||
            !plan.forward.includes(dest.x + ',' + dest.y)
          )
            throw Error('Invalid factory backup');
          assignments.delete(actor);
          backups++;
          if (event.redirected) redirects++;
        }
      }
      if (row.originalCommand) changed++;
      if (row.operationChoice !== undefined || (setup.operationMode && row.originalCommand !== undefined)) {
        const choice = record(row.operationChoice);
        const original = record(row.originalCommand);
        const frame = record(row.operation);
        const plan = record(frame.plan);
        const rank = positive(choice.rank);
        const dest = command.type === 'move' ? location(command.destination) : undefined;
        if (
          !setup.operationMode ||
          !appliesToSite(setup.operationScope, Array.isArray(setup.siteArmies) && actor === setup.siteArmies[3], round) ||
          frame.reason !== 'feasible' ||
          command.actor !== actor ||
          original.actor !== actor ||
          (original.type !== 'move' && original.type !== 'wait') ||
          original.unitId !== plan.unitId ||
          command.unitId !== plan.unitId ||
          !Array.isArray(row.top) ||
          !isDeepStrictEqual(record(row.top[0]).command, original) ||
          isDeepStrictEqual(original, command) ||
          rank < 2 ||
          // Filtering unobserved candidates can only improve the displayed rank.
          (rank <= row.top.length && !row.top.slice(1, rank).some((item) => isDeepStrictEqual(record(item).command, command))) ||
          typeof choice.blocked !== 'number' ||
          !Number.isSafeInteger(choice.blocked) ||
          choice.blocked < 0 ||
          choice.blocked >= rank ||
          (choice.blocked && setup.operationMode !== 'route') ||
          (dest ? !Array.isArray(plan.forward) || !plan.forward.includes(String(dest.x) + ',' + String(dest.y)) : command.type !== 'capture' || plan.turns !== 0)
        )
          throw Error('Invalid operation override');
        firstChange ??= { step: orders.length, original };
      }
      if (setup.trafficMode && (row.originalCommand || row.traffic)) {
        const original = record(row.originalCommand);
        const intervention = record(row.traffic);
        if (
          setup.trafficMode === 'baseline' ||
          original.type !== 'move' ||
          original.actor !== actor ||
          command.actor !== actor ||
          !Array.isArray(row.top) ||
          !isDeepStrictEqual(record(row.top[0]).command, original) ||
          isDeepStrictEqual(original, command) ||
          positive(intervention.rank) < 2
        )
          throw Error('Invalid traffic override');
        if (intervention.first === true) {
          if ((setup.trafficMode !== 'first' && setup.trafficMode !== 'both') || command.type !== 'move' || command.unitId === original.unitId)
            throw Error('Invalid priority move');
          firstMoves++;
        } else if (intervention.first !== false || (!intervention.block && !intervention.opened)) throw Error('Missing traffic evidence');
        if (intervention.opened) {
          const gain = record(intervention.opened);
          if ((setup.trafficMode !== 'late-open' && setup.trafficMode !== 'late-both') || command.type !== 'move' || text(gain.unitId) === command.unitId || gain.before !== 0)
            throw Error('Invalid traffic opening');
          positive(gain.after);
          openedMoves++;
        }
        if (intervention.block) {
          const b = record(intervention.block);
          if (
            setup.trafficMode === 'first' ||
            setup.trafficMode === 'late-open' ||
            ((setup.trafficMode === 'late-last' || setup.trafficMode === 'late-both') && b.after !== 0) ||
            text(b.unitId) === original.unitId ||
            typeof b.after !== 'number' ||
            !Number.isSafeInteger(b.after) ||
            b.after < 0 ||
            b.after >= positive(b.before)
          )
            throw Error('Invalid traffic loss');
        }
        firstChange ??= { step: orders.length, original };
      }
      if (setup.finishMode && command.type !== 'resume') {
        const top = Array.isArray(row.top) && row.top.length ? record(row.top[0]) : undefined;
        const priority = Array.isArray(top?.factors) && top.factors.some((f) => record(f).reason === 'finish-capital');
        if (priority) {
          const progress = record(row.progress);
          if (
            (setup.finishMode !== 'priority' && setup.finishMode !== 'both') ||
            command.type !== 'capture' ||
            !isDeepStrictEqual(top?.command, command) ||
            progress.property !== 'capital' ||
            progress.required !== 1 ||
            !Array.isArray(row.ended) ||
            !row.ended.some((e) => record(e).end === 'completed' && record(e).unitId === command.unitId && record(e).previousOwner !== undefined)
          )
            throw Error('Invalid immediate HQ capture');
          promoted++;
        }
        if (row.originalCommand) {
          const original = record(row.originalCommand);
          if (!isDeepStrictEqual(top?.command, command) || isDeepStrictEqual(original, command) || original.actor !== actor) throw Error('Invalid finish trial change');
          if (priority) promotionChanges++;
          else if (
            (setup.finishMode !== 'penalty' && setup.finishMode !== 'both') ||
            original.type !== 'move' ||
            !Array.isArray(row.originalFactors) ||
            !row.originalFactors.some((f) => record(f).reason === 'lost-progress' && Number(record(f).delta) < 0)
          )
            throw Error('Missing progress penalty');
          firstChange ??= { step: orders.length, original };
        }
      }
      if (row.competingCapture !== undefined) {
        const candidate = record(record(row.competingCapture).command);
        const attack = record(row.originalCommand ?? command);
        const unitId = text(attack.unitId);
        const priority = setup.control === 'capital-priority';
        if (
          (!priority && setup.control !== 'capital-baseline') ||
          row.error !== undefined ||
          attack.type !== 'attack' ||
          attack.actor !== actor ||
          candidate.type !== 'capture' ||
          candidate.unitId !== unitId ||
          candidate.actor !== actor ||
          !isDeepStrictEqual(command, priority ? candidate : attack)
        )
          throw Error('Invalid competing capture');
        opportunities++;
        firstOpportunity ??= { step: orders.length, round, actor, unitId };
      }
      applied = row.error === undefined ? command : record(row.applied);
      if (row.error !== undefined) {
        const factors = Array.isArray(row.top) && row.top.length ? record(row.top[0]).factors : undefined;
        const unseenFactory = Array.isArray(factors) && factors.some((f) => record(f).reason === 'unseen-factory');
        rejections.push({ step: row.step, round, actor, command, error: text(row.error), applied, unseenFactory });
      }
      if (setup.supportBonus !== undefined) {
        const turn = actor + ':' + round;
        if (lastTurn !== turn) pending.clear();
        lastTurn = turn;
        if (applied.type === 'attack' && pending.get(text(applied.unitId))?.includes(text(applied.targetId))) {
          followUps++;
          pending.delete(text(applied.unitId));
        }
        if (row.originalCommand) {
          if (!setup.supportBonus || !row.supportTargets) throw Error('Unexpected support override');
          firstChange ??= { step: orders.length, original: record(row.originalCommand) };
        }
        if (row.supportTargets !== undefined) {
          if (!Array.isArray(row.supportTargets) || !row.supportTargets.length || command.type !== 'move' || !Array.isArray(row.top)) throw Error('Invalid support move');
          const winner = record(row.top[0]);
          if (!isDeepStrictEqual(winner.command, command) || !Array.isArray(winner.factors)) throw Error('Missing support winner');
          const deltas = winner.factors
            .map(record)
            .filter((f) => f.reason === 'capture-support')
            .map((f) => f.delta);
          if (!isDeepStrictEqual(deltas, setup.supportBonus ? [setup.supportBonus] : [])) throw Error('Incorrect support bonus');
          const targets = row.supportTargets.map((t) => {
            const { claimant, enemy } = record(t);
            if (text(claimant) === command.unitId) throw Error('A unit cannot support itself');
            return text(enemy);
          });
          if (applied.type === 'move') {
            moves++;
            pending.set(text(applied.unitId), targets);
          }
        }
      }
      if ((applied.type === 'capture') !== (row.progress !== undefined)) throw Error('Missing or spurious capture progress');
      if (applied.type === 'capture') {
        const progress = record(row.progress);
        const unitId = text(applied.unitId),
          at = location(progress.at);
        const key = JSON.stringify([at.x, at.y]);
        const claim: Claim = active.get(key) ?? {
          start: orders.length,
          round,
          army: actor,
          unitId,
          at,
          property: text(progress.property),
          required: positive(progress.required),
          available: progress.available === undefined ? undefined : positive(progress.available),
          attempts: 0,
        };
        if (claim.army !== actor || claim.unitId !== unitId || claim.property !== progress.property) throw Error('Capture changed without a terminal event');
        if (progress.available !== undefined && positive(progress.required) > positive(progress.available)) claim.firstShortStep ??= orders.length;
        claim.attempts++;
        active.set(key, claim);
      }
      if (row.support !== undefined) {
        const hit = record(row.support),
          source = record(hit.claim),
          at = location(source.at);
        const claim = active.get(JSON.stringify([at.x, at.y]));
        const reason = supportReasons.find((k) => k === hit.reason);
        const attacker = text(hit.attacker),
          before = positive(hit.before),
          after = hit.after;
        if (
          !claim ||
          claim.property !== 'capital' ||
          source.start !== claim.start ||
          source.actor !== claim.army ||
          source.unitId !== claim.unitId ||
          applied.type !== 'attack' ||
          applied.unitId !== attacker ||
          applied.targetId !== claim.unitId ||
          !reason ||
          typeof after !== 'number' ||
          !Number.isSafeInteger(after) ||
          after < 0 ||
          after > before ||
          before > 100
        )
          throw Error('Invalid support evidence');
        (claim.hits ??= []).push({ step: orders.length, attacker, before, after, reason });
      }
    } else if (row.type === 'result') {
      if (row.step !== orders.length || row.rejected !== rejections.length) throw Error('Inconsistent result counts');
      result = row;
    } else throw Error('Unexpected trace row');
    if (!Array.isArray(row.ended)) throw Error('Missing terminal events');
    const fallen = new Set(
      row.ended
        .map(record)
        .filter((e) => e.property === 'capital' && e.end === 'completed')
        .map((e) => e.previousOwner),
    );
    const departure = row.departure === undefined ? undefined : record(row.departure);
    let linked = false;
    for (const event of row.ended) {
      const e = record(event),
        at = location(e.at),
        key = JSON.stringify([at.x, at.y]);
      const claim = active.get(key);
      const end = ends.find((name) => name === e.end);
      if (
        !end ||
        !claim ||
        claim.start !== e.start ||
        claim.round !== e.round ||
        claim.unitId !== e.unitId ||
        claim.army !== e.army ||
        claim.property !== e.property ||
        claim.attempts !== e.attempts
      )
        throw Error('Unmatched or duplicate terminal event');
      if (result) {
        const expected = result.result === 'limit' ? 'limit' : result.result === 'deadline' || result.result === 'decision' ? 'deadline' : 'match-end';
        if (end !== expected) throw Error('Invalid final outcome');
      } else if (['deadline', 'match-end', 'limit'].includes(end)) throw Error('Invalid terminal event timing');
      active.delete(key);
      const short = claim.available !== undefined && claim.required > claim.available;
      const lostWithCapital = end === 'lost' && fallen.has(claim.army);
      const attacked = end === 'lost' && applied?.type === 'attack' && applied.targetId === claim.unitId;
      const moved = end === 'left' && applied?.type === 'move' && applied.unitId === claim.unitId;
      if (moved && setup.departures) {
        if (!departure || linked || departure.start !== claim.start || row.actor !== claim.army) throw Error('Unmatched departure');
        const progress = record(departure.progress);
        const probe = record(departure.probe);
        const move = record(departure.move);
        if (
          !isDeepStrictEqual(move.command, applied) ||
          !Array.isArray(row.top) ||
          !isDeepStrictEqual(move, row.top[0]) ||
          !isDeepStrictEqual(location(progress.at), at) ||
          progress.property !== claim.property ||
          positive(departure.hp) > 100 ||
          (probe.error === undefined && (typeof probe.completed !== 'boolean' || probe.completed !== (probe.remaining === 0)))
        )
          throw Error('Invalid departure evidence');
        if (departure.capture !== undefined) {
          const capture = record(departure.capture);
          const command = record(capture.command);
          if (command.type !== 'capture' || command.actor !== row.actor || command.unitId !== claim.unitId || positive(capture.rank) < 2)
            throw Error('Invalid departure alternative');
        }
        linked = true;
      }
      for (const counts of claim.property === 'capital' ? [all, capital] : [all]) {
        counts.starts++;
        counts[end]++;
        if (end === 'completed' && e.previousOwner === undefined) counts.neutralCompletions++;
        if (short) counts.shortAtStart++;
        else if (claim.firstShortStep !== undefined) counts.shortAfterStart++;
        if (lostWithCapital) counts.lostWithCapital++;
        if (short && end === 'deadline') counts.shortAtDeadline++;
        if (attacked) counts.lostOnAttack++;
        if (moved) counts.leftByMove++;
      }
      episodes.push({
        ...claim,
        end,
        stop: orders.length,
        previousOwner: e.previousOwner,
        remaining: e.remaining,
        trigger: applied?.type ?? 'result',
        directAttack: attacked,
        lostWithCapital,
        ownMove: moved,
        ...(moved && departure && { departure }),
      });
    }
    if (departure && !linked) throw Error('Spurious departure');
  }
  if (!setup || !result || active.size) throw Error('Incomplete trace');
  const totals = Object.fromEntries(ends.filter((k) => all[k]).map((k) => [k, all[k]]));
  if (!isDeepStrictEqual(totals, result.claims)) throw Error('Claim totals disagree');
  const outcome = result.outcome === undefined ? undefined : record(result.outcome);
  const capitalStarts = episodes.filter((e) => e.property === 'capital').map((e) => e.round);
  const firstCapitalRound = capitalStarts.length ? Math.min(...capitalStarts) : undefined;
  const trial = setup.control === 'capital-baseline' || setup.control === 'capital-priority';
  const hostile = episodes.filter((e) => e.property === 'capital' && e.previousOwner !== undefined);
  const hostileSummary = {
    starts: hostile.length,
    completed: hostile.filter((e) => e.end === 'completed').length,
    lost: hostile.filter((e) => e.end === 'lost').length,
    firstRound: hostile.length ? Math.min(...hostile.map((e) => e.round)) : undefined,
  };
  let trialSummary;
  if (trial) {
    const report = record(result.capitalTrial);
    const survival = report.survival;
    if (
      report.opportunities !== opportunities ||
      !isDeepStrictEqual(report.first, firstOpportunity) ||
      (firstOpportunity ? survival !== 'alive' && survival !== 'lost' && survival !== 'censored' : survival !== undefined) ||
      changed !== (setup.control === 'capital-priority' ? opportunities : 0)
    )
      throw Error('Capital trial totals disagree');
    trialSummary = { opportunities, first: firstOpportunity, survival, ...hostileSummary };
  }
  let deadlineReview;
  if (result.deadlineReview !== undefined) {
    const review = record(result.deadlineReview);
    if (!setup.multi || !Array.isArray(review.phases) || !review.phases.length || !Array.isArray(review.alive)) throw Error('Invalid deadline review');
    const phases = review.phases.map(record);
    const last = phases.at(-1)!;
    const alive = review.alive.map(text);
    if (!Array.isArray(setup.order)) throw Error('Missing army order');
    let armies = setup.order.map(text).sort();
    let previous = 0;
    for (const [index, phase] of phases.entries()) {
      const stop = phase === last ? orders.length : positive(phases[index + 1]!.start) - 1;
      const start = positive(phase.start);
      if (
        start <= previous ||
        (!previous && start !== 1) ||
        orders[start - 1]?.round !== phase.round ||
        !Array.isArray(phase.armies) ||
        !isDeepStrictEqual(phase.armies.map(text).sort(), armies) ||
        !Array.isArray(phase.eliminated) ||
        (phase !== last && !phase.eliminated.length) ||
        !Array.isArray(phase.claims)
      )
        throw Error('Invalid deadline phase');
      if (
        typeof setup.trafficMode === 'string' &&
        setup.trafficMode.startsWith('late-') &&
        firstChange &&
        firstChange.step >= start &&
        firstChange.step <= stop &&
        (armies.length !== 2 || setup.order.length === 2)
      )
        throw Error('Traffic change outside final two armies');
      previous = start;
      for (const item of [phase.arrival, phase.closest, phase.entry]) {
        if (item === undefined) continue;
        const event = record(item),
          step = positive(event.step);
        if (step < start || step > stop || event.round !== orders[step - 1]?.round || !armies.includes(text(event.actor)) || !text(event.unitId))
          throw Error('Invalid deadline event');
      }
      for (const item of phase.claims) {
        const c = record(item);
        if (
          positive(c.stop) < start ||
          positive(c.stop) > stop ||
          !armies.includes(text(c.army)) ||
          c.army === c.target ||
          !armies.includes(text(c.target)) ||
          !episodes.some(
            (e) =>
              e.property === 'capital' && e.previousOwner === c.target && e.start === c.start && e.stop === c.stop && e.end === c.end && e.unitId === c.unitId && e.army === c.army,
          )
        )
          throw Error('Invalid deadline claim');
      }
      const removed = phase.eliminated.map(text);
      if (new Set(removed).size !== removed.length || removed.some((a) => !armies.includes(a))) throw Error('Invalid elimination');
      armies = armies.filter((a) => !removed.includes(a));
    }
    if (!isDeepStrictEqual(armies, [...alive].sort())) throw Error('Inconsistent survivors');
    const category =
      result.result === 'deadline'
        ? classifyDeadline({
            claims: (last.claims as unknown[]).map((c) => ({ end: text(record(c).end) })),
            arrival: last.arrival,
            entry: last.entry,
            closest: last.closest === undefined ? undefined : { turns: positive(record(last.closest).turns) },
          })
        : text(result.result);
    if (category !== review.category) throw Error('Inconsistent deadline classification');
    deadlineReview = { category, alive, phases };
  }
  let trafficTrial;
  if (setup.trafficMode) {
    const survival = record(result.survival);
    function counts(value: unknown) {
      const { exposed, survived } = record(value);
      if (typeof exposed !== 'number' || !Number.isSafeInteger(exposed) || typeof survived !== 'number' || !Number.isSafeInteger(survived) || survived < 0 || survived > exposed)
        throw Error('Invalid survival counts');
      return { exposed, survived };
    }
    const all = counts(survival.all),
      capturers = counts(survival.capturers);
    if (!deadlineReview || capturers.survived > all.survived || capturers.exposed - capturers.survived > all.exposed - all.survived) throw Error('Invalid traffic result');
    trafficTrial = { all, capturers, firstMoves, openedMoves, clearMoves: changed - firstMoves - openedMoves, firstChange, ...hostileSummary };
  }
  if (setup.operations ? !deadlineReview || (changed && !setup.operationMode) : result.operations !== undefined) throw Error('Invalid operation trace');
  const operations = setup.operations ? operationSummary(setup, orders, frames, result, positive(deadlineReview!.phases.at(-1)!.start)) : undefined;
  const operationLoss =
    setup.operationLoss && operations && deadlineReview
      ? lossSummary(operations, frames, losses, deadlineReview.category, positive(setup.deadline), orders, positive(deadlineReview.phases.at(-1)!.start))
      : undefined;
  if (!setup.retain && result.retentionFirst !== undefined) throw Error('Unexpected retention divergence');
  const summary = {
    ...(setup.retain === true && { retention: retention.summary(result.retentionFirst, orders) }),
    ...(operations && { operations }),
    ...(operationLoss && { operationLoss }),
    ...(setup.operationForecast && operationLoss
      ? {
          operationForecast: forecastReview(
            orders,
            frames,
            forecasts,
            positive(setup.deadline),
            new Set(operationLoss.cases.map((c) => c.step)),
            new Map(rejections.map((r) => [positive(r.step), r.applied])),
          ),
        }
      : {}),
    ...(setup.openingMode !== undefined && { openingTrial: opening.summary }),
    ...(setup.factoryMode !== undefined && { factoryTrial: { conflicts, backups, redirects, firstFactory, conflictSteps, conflictTargets } }),
    ...(setup.operationMode !== undefined && { operationTrial: { firstChange, ...hostileSummary } }),
    ...(trafficTrial && { trafficTrial }),
    ...(deadlineReview && { deadlineReview }),
    ...(setup.finishMode !== undefined && { finishTrial: { promoted, promotionChanges, penaltyChanges: changed - promotionChanges, firstChange, ...hostileSummary } }),
    ...(setup.supportBonus !== undefined && { supportTrial: { moves, followUps, firstChange, ...hostileSummary } }),
    ...(trialSummary && { capitalTrial: trialSummary }),
    setup,
    firstCapitalRound,
    result: text(result.result),
    winner: outcome?.winner ?? result.winner,
    steps: orders.length,
    resumes: orders.filter((order) => order.command.type === 'resume').length,
    rejected: rejections.length,
    changed,
    all,
    capital,
  };
  return { summary, episodes, orders, rejections };
}

type Trace = ReturnType<typeof analyzeTrace>;

export function summarizeTraces(summaries: Trace['summary'][]) {
  const all = counters(),
    capital = counters();
  let deadlines = 0,
    deadlinesWithoutCapitalAttempt = 0,
    resumes = 0,
    limits = 0,
    rejected = 0,
    steps = 0,
    changed = 0;
  const categories: Record<string, number> = {};
  const operations = {
    matches: 0,
    episodes: 0,
    advanced: 0,
    threatened: 0,
    targetReturns: 0,
    moveReturns: 0,
    ends: {} as Record<string, number>,
    lanes: {} as Record<string, number>,
    reasons: {} as Record<string, number>,
  };
  const loss = {
    matches: 0,
    cases: 0,
    hit: 0,
    clockExpired: 0,
    noSlack: 0,
    oneRoundShort: 0,
    recovered: 0,
    changes: {} as Record<string, number>,
    phaseChanges: {} as Record<string, number>,
    outcomes: {} as Record<string, number>,
    probes: {} as Record<string, number>,
  };
  for (const match of summaries) {
    if (match.operationLoss) {
      loss.matches++;
      for (const [key, n] of Object.entries(match.operationLoss.changes)) loss.changes[key] = (loss.changes[key] ?? 0) + n;
      for (const item of match.operationLoss.cases) {
        loss.cases++;
        if (item.clockOnly > positive(match.setup.deadline)) loss.clockExpired++;
        if (item.slack === 0) loss.noSlack++;
        if (item.detail.extraRounds === 1) loss.oneRoundShort++;
        if (item.recoveredAt) loss.recovered++;
        if (item.hitSteps.length) loss.hit++;
        for (const [key, n] of Object.entries(item.phaseChanges)) loss.phaseChanges[key] = (loss.phaseChanges[key] ?? 0) + n;
        const k = item.change + '/' + item.status;
        loss.outcomes[k] = (loss.outcomes[k] ?? 0) + 1;
        for (const [test, outcome] of Object.entries(item.alternatives)) {
          const key = test + '/' + (outcome === null ? 'unknown' : outcome ? 'yes' : 'no');
          loss.probes[key] = (loss.probes[key] ?? 0) + 1;
        }
      }
    }
    if (match.operations) {
      operations.matches++;
      for (const k of ['episodes', 'advanced', 'threatened', 'targetReturns', 'moveReturns'] as const) operations[k] += match.operations[k];
      for (const k of ['ends', 'lanes', 'reasons'] as const)
        for (const [reason, n] of Object.entries(match.operations[k])) operations[k][reason] = (operations[k][reason] ?? 0) + n;
    }
    if (match.deadlineReview && match.result === 'deadline') {
      const key = match.deadlineReview.category;
      categories[key] = (categories[key] ?? 0) + 1;
    }
    if (match.result === 'deadline' || match.result === 'decision') {
      deadlines++;
      if (!match.capital.starts) deadlinesWithoutCapitalAttempt++;
    }
    if (match.result === 'limit') limits++;
    rejected += match.rejected;
    changed += match.changed;
    steps += match.steps;
    resumes += match.resumes;
    for (const key of Object.keys(all) as (keyof typeof all)[]) {
      all[key] += match.all[key];
      capital[key] += match.capital[key];
    }
  }
  const forecasts = summaries.flatMap((m) => (m.operationForecast ? [m.operationForecast] : []));
  return {
    ...(forecasts.length && { operationForecast: combineForecasts(forecasts) }),
    ...(operations.matches && { operations }),
    ...(loss.matches && { operationLoss: loss }),
    ...(Object.keys(categories).length && { deadlineCategories: categories }),
    matches: summaries.length,
    deadlines,
    deadlinesWithoutCapitalAttempt,
    resumes,
    limits,
    rejected,
    changed,
    steps,
    all,
    capital,
  };
}

/** Compare identical starting conditions. A change of order alone can still affect play. */
export function compareTraces(a: Trace, b: Trace) {
  function conditions(t: Trace) {
    const setup = { ...t.summary.setup };
    delete setup.cpu;
    delete setup.compare;
    delete setup.control;
    delete setup.supportBonus;
    delete setup.finishMode;
    delete setup.trafficMode;
    delete setup.operations;
    delete setup.operationMode;
    delete setup.factoryMode;
    delete setup.openingMode;
    delete setup.firstOpening;
    delete setup.retain;
    delete setup.operationScope;
    delete setup.operationLoss;
    delete setup.operationForecast;
    return setup;
  }
  if (!isDeepStrictEqual(conditions(a), conditions(b))) throw Error('Different starting conditions');
  const leftTrial = a.summary.capitalTrial,
    rightTrial = b.summary.capitalTrial;
  if (
    (leftTrial || rightTrial) &&
    (a.summary.setup.control !== 'capital-baseline' ||
      b.summary.setup.control !== 'capital-priority' ||
      a.summary.setup.cpu !== b.summary.setup.cpu ||
      !isDeepStrictEqual(leftTrial?.first, rightTrial?.first))
  )
    throw Error('Expected matched capital trials in baseline, priority order');
  let i = 0;
  while (i < a.orders.length && i < b.orders.length && isDeepStrictEqual(a.orders[i], b.orders[i])) i++;
  const identical = i === a.orders.length && i === b.orders.length;
  const operation = b.summary.operationTrial;
  if (a.summary.retention || b.summary.retention) {
    if (a.summary.retention || !b.summary.retention || a.summary.setup.openingMode !== 'protect' || a.summary.setup.cpu !== b.summary.setup.cpu)
      throw Error('Expected protect then retain');
    const first = b.summary.retention.first;
    if (first?.step !== (identical ? undefined : i + 1) || (!identical && !isDeepStrictEqual(first?.previous, a.orders[i]?.command)))
      throw Error('Unexpected retention divergence');
  } else if (a.summary.openingTrial || b.summary.openingTrial) {
    if (a.summary.openingTrial || a.summary.setup.factoryMode !== 'keep' || !b.summary.openingTrial || a.summary.setup.cpu !== b.summary.setup.cpu)
      throw Error('Expected keep then opening trial');
    const first = b.summary.openingTrial.first;
    if (first?.step !== (identical ? undefined : i + 1) || (!identical && !isDeepStrictEqual(first?.previous, a.orders[i]?.command))) throw Error('Unexpected opening divergence');
  } else if (b.summary.factoryTrial && a.summary.setup.operationMode === 'route' && !a.summary.factoryTrial && a.summary.setup.operationScope === undefined) {
    const first = b.summary.factoryTrial.firstFactory;
    if (first?.step !== (identical ? undefined : i + 1) || (!identical && !isDeepStrictEqual(first?.avoided, a.orders[i]?.command))) throw Error('Unexpected factory divergence');
  } else if (a.summary.operationTrial || operation) {
    if (!operation || !a.summary.operations || a.summary.operationTrial || a.summary.setup.cpu !== b.summary.setup.cpu) throw Error('Expected --operations then operation variant');
    if (operation.firstChange?.step !== (identical ? undefined : i + 1) || (!identical && !isDeepStrictEqual(operation.firstChange?.original, a.orders[i]?.command)))
      throw Error('Unexpected operation trial divergence');
  } else if (a.summary.operations || b.summary.operations) {
    if (
      a.summary.setup.cpu !== b.summary.setup.cpu ||
      !identical ||
      a.summary.winner !== b.summary.winner ||
      a.summary.result !== b.summary.result ||
      !isDeepStrictEqual(a.rejections, b.rejections) ||
      !isDeepStrictEqual(a.episodes, b.episodes)
    )
      throw Error('Operation diagnosis changed play');
  }
  if (leftTrial && leftTrial.first?.step !== (identical ? undefined : i + 1)) throw Error('Unexpected capital trial divergence');
  const traffic = b.summary.trafficTrial;
  if (a.summary.trafficTrial || traffic) {
    if (!traffic || a.summary.setup.trafficMode !== 'baseline' || b.summary.setup.trafficMode === 'baseline') throw Error('Expected baseline then traffic variant');
    if (traffic.firstChange?.step !== (identical ? undefined : i + 1) || (!identical && !isDeepStrictEqual(traffic.firstChange?.original, a.orders[i]?.command)))
      throw Error('Unexpected traffic trial divergence');
  }
  const finish = b.summary.finishTrial;
  if (a.summary.finishTrial || finish) {
    if (!finish || a.summary.setup.finishMode !== 'baseline' || b.summary.setup.finishMode === 'baseline') throw Error('Expected baseline then finish variant');
    if (finish.firstChange?.step !== (identical ? undefined : i + 1) || (!identical && !isDeepStrictEqual(finish.firstChange?.original, a.orders[i]?.command)))
      throw Error('Unexpected finish trial divergence');
  }
  const support = b.summary.supportTrial;
  if (a.summary.supportTrial || support) {
    if (!support || a.summary.setup.supportBonus !== 0 || !b.summary.setup.supportBonus) throw Error('Expected zero bonus then positive bonus');
    if (support.firstChange?.step !== (identical ? undefined : i + 1) || (!identical && !isDeepStrictEqual(support.firstChange?.original, a.orders[i]?.command)))
      throw Error('Unexpected support trial divergence');
  }
  if (identical) return null;
  function remainder(orders: Order[]) {
    const first = orders[i];
    if (!first) return [];
    const commands = [];
    for (let n = i; n < orders.length; n++) {
      const order = orders[n]!;
      if (order.actor !== first.actor || order.round !== first.round) break;
      commands.push(order.command);
    }
    return commands;
  }
  function sameCommands() {
    const remaining = remainder(b.orders);
    for (const command of remainder(a.orders)) {
      const idx = remaining.findIndex((other) => isDeepStrictEqual(command, other));
      if (idx < 0) return false;
      remaining.splice(idx, 1);
    }
    return !remaining.length;
  }
  const left = a.orders[i],
    right = b.orders[i];
  return {
    step: i + 1,
    left,
    right,
    sameTurnCommands: !!left && !!right && left.actor === right.actor && left.round === right.round && sameCommands(),
  };
}
