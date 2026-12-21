import { readFileSync } from 'node:fs';

// Only the unquoted, scalar tables checked in with the field experiments.
function rows(name: string) {
  const [header, ...lines] = readFileSync('docs/reviews/cpu-' + name + '.csv', 'utf8')
    .trimEnd()
    .split(/\r?\n/);
  const keys = header!.split(',');
  return lines.map((line) => {
    const values = line.split(',');
    if (values.length !== keys.length || line.includes('"')) throw Error('Invalid experiment row');
    const fields: Record<string, string> = Object.fromEntries(keys.map((k, i) => [k, values[i]!]));
    return fields;
  });
}

export interface Result {
  source: string;
  count: number;
  seed: number;
  direction: string;
  offset: number;
  mode: string;
  site: number;
  natural: number;
  hq: number;
  hqStarts?: number;
  completed: number;
  rejected?: number;
}
function result(r: Record<string, string>): Result {
  return {
    source: r.source ?? 'four-homelands',
    count: Number(r.count ?? 4),
    seed: Number(r.seed),
    direction: r.direction!,
    offset: Number(r.offset),
    mode: r.mode!,
    site: Number(r.site),
    natural: Number(r.natural),
    hq: Number(r.hq),
    hqStarts: r.hqStarts === undefined ? undefined : Number(r.hqStarts),
    completed: Number(r.completed),
    rejected: r.rejected === undefined ? undefined : Number(r.rejected),
  };
}

export function archive() {
  return [
    ...rows('field').filter((r) => ['protect', 'gun', 'reserve'].includes(r.mode!)),
    ...[...rows('combined'), ...rows('opportunities')].filter((r) => ['keep', 'assets', 'damage', 'combined'].includes(r.mode!)),
    ...rows('field-causes').filter((r) => r.series === 'policy' || (r.series === 'duel' && r.mode === 'capital')),
  ].map(result);
}
export function baseline() {
  return rows('v26')
    .map(result)
    .filter((r) => r.mode === 'v26');
}

function key(r: Result) {
  if (
    !r.source ||
    !r.mode ||
    ![2, 3, 4].includes(r.count) ||
    !Number.isSafeInteger(r.seed) ||
    r.seed < 1 ||
    !['f', 'r'].includes(r.direction) ||
    !Number.isInteger(r.offset) ||
    r.offset < 0 ||
    r.offset >= r.count ||
    !Number.isInteger(r.site) ||
    r.site < 1 ||
    r.site > r.count ||
    ![0, 1].includes(r.natural) ||
    ![r.hq, r.completed, r.rejected ?? 0].every((v) => Number.isSafeInteger(v) && v >= 0) ||
    (r.hqStarts !== undefined && (!Number.isSafeInteger(r.hqStarts) || r.hqStarts < r.hq)) ||
    r.hq > r.completed
  )
    throw Error('Invalid field result');
  return [r.source, r.count, r.seed, r.direction, r.offset].join('/');
}

// Each seed contributes the same number of orders. Convolve the empirical
// paired differences to get the bootstrap percentiles without random draws.
export function interval(deltas: number[], games: number) {
  let mass = new Map([[0, 1]]);
  for (let i = 0; i < deltas.length; i++) {
    const next = new Map<number, number>();
    for (const [sum, p] of mass) for (const d of deltas) next.set(sum + d, (next.get(sum + d) ?? 0) + p / deltas.length);
    mass = next;
  }
  const distribution = [...mass].sort(([a], [b]) => a - b);
  function percentile(q: number) {
    for (const [sum, p] of distribution) {
      q -= p;
      if (q <= 1e-12) return (sum * 100) / games;
    }
    throw Error('Empty distribution');
  }
  return [percentile(0.025), percentile(0.975)];
}

type Pair = { base: Result; trial: Result };
export function compare(bases: Result[], candidates: Result[]) {
  const index = new Map<string, Result>();
  for (const r of bases) {
    const id = key(r);
    if (r.mode !== 'v26' || index.has(id)) throw Error('Expected unique v26 controls');
    index.set(id, r);
  }
  const groups = new Map<string, Pair[]>(),
    seen = new Set<string>();
  for (const trial of candidates) {
    const id = key(trial),
      base = index.get(id),
      unique = trial.mode + '/' + id;
    if (!base || trial.mode === 'v26' || seen.has(unique)) throw Error('Unmatched or duplicate candidate ' + unique);
    seen.add(unique);
    const group = [trial.source, trial.count, trial.mode].join('/');
    const pairs = groups.get(group) ?? [];
    pairs.push({ base, trial });
    groups.set(group, pairs);
  }
  return [...groups].map(([group, pairs]) => {
    const deltas = new Map<number, number>();
    let gain = 0,
      loss = 0,
      changed = 0;
    for (const { base, trial } of pairs) {
      const d = trial.natural - base.natural;
      deltas.set(base.seed, (deltas.get(base.seed) ?? 0) + d);
      if (d > 0) gain++;
      if (d < 0) loss++;
      if (base.site !== trial.site) changed++;
    }
    const games = pairs.length;
    if (games !== deltas.size * (pairs[0]!.base.count === 2 ? 2 : 2 * pairs[0]!.base.count) || pairs.some((p) => p.base.count === 2 && p.base.direction !== 'f'))
      throw Error('Incomplete order set ' + group);
    const totals = (side: 'base' | 'trial') => {
      const sum = (k: 'natural' | 'hq' | 'completed' | 'rejected' | 'hqStarts') => pairs.reduce((s, p) => s + (p[side][k] ?? 0), 0);
      return {
        natural: sum('natural'),
        hq: sum('hq'),
        hqStarts: pairs.every((p) => p[side].hqStarts !== undefined) ? sum('hqStarts') : null,
        completed: sum('completed'),
        rejected: pairs.every((p) => p[side].rejected !== undefined) ? sum('rejected') : null,
      };
    };
    return {
      group,
      games,
      seeds: deltas.size,
      base: totals('base'),
      trial: totals('trial'),
      gain,
      loss,
      changed,
      points: ((gain - loss) * 100) / games,
      interval: interval([...deltas.values()], games),
    };
  });
}

// Check the original 48 outcomes before pooling with the remaining orders.
export function combinedGroups() {
  const old = archive().filter((r) => r.mode === 'combined' && r.source === 'four-homelands');
  const replay = rows('v26')
    .map(result)
    .filter((r) => r.mode === 'combined');
  const additional = replay.filter((r) => !old.some((v) => key(v) === key(r)));
  for (const v of old) {
    const match = replay.find((r) => key(r) === key(v));
    if (!match || match.site !== v.site || match.natural !== v.natural || match.completed !== v.completed || match.hq !== v.hq || match.rejected !== v.rejected)
      throw Error('Combined replay mismatch ' + key(v));
  }
  return { additional, replay };
}
