import { forecastModes } from './cpu-operation-forecast';

type Row = Record<string, unknown>;
type Order = { actor: string; round: number; command: Row };
function row(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid forecast record');
  return value as Row;
}
function positive(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw Error('Invalid forecast number');
  return value;
}

function validateShots(p: Row, finish: Row) {
  const shots = row(p.shots);
  if (!Array.isArray(shots.pair) || shots.pair.length > 2) throw Error('Invalid shot count');
  const pair = shots.pair.map(row);
  if (pair.length === 2 && (pair[0]!.unitId === pair[1]!.unitId || pair[0]!.from === pair[1]!.from)) throw Error('Conflicting shots');
  const damage = (s: unknown) => (s === undefined ? 0 : positive(row(s).damage));
  const single = damage(shots.single),
    stationary = damage(shots.stationary);
  const focus = pair.reduce((n, s) => n + damage(s), 0);
  const hp = positive(p.hp);
  if (
    stationary > single ||
    focus < single ||
    focus > 2 * single ||
    stationary >= hp !== (finish.stationary === null) ||
    single >= hp !== (finish.damage === null) ||
    focus >= hp !== (finish.focus === null)
  )
    throw Error('Inconsistent forecast damage');
  return single;
}

function modes() {
  return Object.fromEntries(forecastModes.map((mode) => [mode, { detected: 0, falseAlarm: 0, missed: 0, clear: 0, lethal: 0, falseLethal: 0, priorDetected: 0 }]));
}
function empty() {
  return {
    matches: 0,
    predicted: 0,
    unfinished: 0,
    skipped: 0,
    unknown: 0,
    'target-gone': 0,
    alreadyLate: 0,
    checked: 0,
    exposed: 0,
    reduced: 0,
    exposedReduced: 0,
    failed: 0,
    lost: 0,
    prior: 0,
    modes: modes(),
  };
}
export function combineForecasts(reports: ReturnType<typeof empty>[]) {
  const result = empty();
  for (const report of reports) {
    for (const key of Object.keys(result) as (keyof typeof result)[]) if (key !== 'modes') result[key] += report[key];
    for (const mode of forecastModes) {
      const dest = result.modes[mode]!;
      for (const key of Object.keys(dest) as (keyof typeof dest)[]) dest[key] += report.modes[mode]![key];
    }
  }
  return result;
}

// Evaluate a warning only against the SAME capturer and HQ on the next turn.
// Reassigned armies can still succeed even when this particular pair cannot.
export function forecastReview(
  orders: Order[],
  frames: Map<number, Row>,
  events: Map<number, Row>,
  deadline: number,
  lossSteps: Set<number>,
  replacements = new Map<number, Row>(),
) {
  const report = empty();
  report.matches++;
  const pending = new Map<string, { step: number; round: number; hp: number; damage: number; finish: Row }>();
  for (const [step, frame] of frames) {
    const { actor, round, command } = orders[step - 1]!;
    const event = events.get(step),
      prior = pending.get(actor);
    if (prior) {
      const actual = row(event?.check);
      if (actual.step !== prior.step || round <= prior.round) throw Error('Unmatched forecast');
      pending.delete(actor);
      const status = actual.status;
      if ((status === 'skipped') !== (round !== prior.round + 1)) throw Error('Invalid forecast round');
      if (status === 'skipped' || status === 'unknown' || status === 'target-gone') report[status]++;
      else {
        if (status !== 'observed' && status !== 'lost') throw Error('Unknown forecast outcome');
        const lost = status === 'lost';
        if (lost && (actual.hp !== undefined || actual.finish !== undefined)) throw Error('Unexpected survivor');
        if (!lost) positive(actual.hp);
        const failed = lost || positive(actual.finish) > deadline;
        if (positive(prior.finish.baseline) > deadline) report.alreadyLate++;
        else {
          const previousCase = lossSteps.has(step);
          report.checked++;
          if (prior.damage) report.exposed++;
          if (lost || positive(actual.hp) < prior.hp) {
            report.reduced++;
            if (prior.damage) report.exposedReduced++;
          }
          if (lost) report.lost++;
          if (failed) report.failed++;
          if (previousCase) report.prior++;
          for (const mode of forecastModes) {
            const stats = report.modes[mode]!,
              estimate = prior.finish[mode];
            const warning = estimate === null || positive(estimate) > deadline;
            if (estimate === null) stats[lost ? 'lethal' : 'falseLethal']++;
            if (previousCase && warning) stats.priorDetected++;
            stats[failed ? (warning ? 'detected' : 'missed') : warning ? 'falseAlarm' : 'clear']++;
          }
        }
      }
    } else if (event?.check !== undefined) throw Error('Unexpected forecast check');
    const plan = frame.plan === undefined ? undefined : row(frame.plan);
    if ((replacements.get(step) ?? command).type === 'endTurn' && round < deadline && plan?.delay === 'spent') {
      const p = row(event?.prediction),
        finish = row(p.finish);
      if (
        p.unitId !== plan.unitId ||
        p.target !== plan.target ||
        p.hp !== plan.hp ||
        finish.baseline !== plan.finish ||
        positive(finish.route) !== positive(finish.baseline) + Number(p.delay !== 'none')
      )
        throw Error('Inconsistent forecast');
      for (const mode of forecastModes) if (finish[mode] !== null) positive(finish[mode]);
      if (finish.damage === null ? finish.combined !== null : finish.combined !== positive(finish.damage) + Number(p.delay !== 'none'))
        throw Error('Inconsistent combined estimate');
      pending.set(actor, { step, round, finish, hp: positive(p.hp), damage: validateShots(p, finish) });
      report.predicted++;
    } else if (event?.prediction !== undefined) throw Error('Unexpected forecast');
  }
  report.unfinished = pending.size;
  return report;
}
