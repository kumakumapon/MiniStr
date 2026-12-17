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

/** Read only confirmed actions. A capture that spans turns is one observation. */
export function analyzeTrace(lines: Iterable<string>) {
  let setup: Row | undefined;
  let result: Row | undefined;
  const orders: Order[] = [];
  const active = new Map<string, Claim>();
  const all = counters(),
    capital = counters();
  const episodes = [];
  const rejections = [];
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
      if (row.originalCommand) changed++;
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
  const summary = {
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
  for (const match of summaries) {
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
  return {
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
