import { chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';
import { FOUR_ARMY_IDS, type FourArmyId } from '../src/game/fourArmyFoundation';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { resumeTrace } from './cpu-diagnostics';
import { applyFieldOrder } from './cpu-field';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
function countTeams(count: number): Partial<Record<FourArmyId, FourArmyId>> {
  return count === 3 ? { army2: 'army1' } : { army2: 'army1', army3: 'army1' };
}
function permutations(s: string): string[] {
  return s ? [...s].flatMap((c) => permutations(s.replace(c, '')).map((t) => c + t)) : [''];
}
// Physical site order and the army occupying each site vary independently.
function play(layoutVersion: 22 | 29 | 30 | 31, sourceMapId: 'canyon' | 'marsh', seed: number, tactics: boolean, labels: string, order: string, allied: boolean, exits: boolean) {
  const participants = FOUR_ARMY_IDS.slice(0, labels.length);
  const armies = (s: string) => [...s].map((c) => participants[Number(c) - 1]!);
  const siteArmies = armies(labels);
  const site = (army: FourArmyId) => siteArmies.indexOf(army) + 1;
  const map = value(
    createExpandedBattleMap({
      sourceMapId,
      participants,
      siteArmies,
      order: [...order].map((c) => siteArmies[Number(c) - 1]!),
      seed,
      layoutVersion,
      setupVersion: 2,
      ending: 'standard',
      rules: { version: 2, tactics },
      ...(allied ? { allianceRules: 1 as const, teams: countTeams(labels.length) } : {}),
    }),
  );
  let state = value(createFourArmyState(map));
  const acted = new Set<FourArmyId>(),
    factory = siteArmies.map(() => 0),
    crossfire = new Set<number>();
  const attackers = new Map<string, Set<FourArmyId>>();
  let forced = false,
    step = 0;
  while (state.outcome.type === 'ongoing' && step < 12000) {
    step++;
    const actor = state.round.order[state.round.index]!;
    const resume = resumeTrace(state);
    if (resume) {
      state = resume.next;
      continue;
    }
    acted.add(actor);
    const cmd = chooseFourArmyCpuCommand(value(observeFourArmy(state, actor)), { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v26');
    if (!cmd) throw Error('No CPU command');
    if (state.round.round <= 5 && cmd.type === 'attack') {
      const victim = state.units.find((u) => u.id === cmd.targetId)!.owner;
      const key = state.round.round + '/' + victim;
      const set = attackers.get(key) ?? new Set<FourArmyId>();
      set.add(actor);
      attackers.set(key, set);
      if (set.size > 1) crossfire.add(site(victim));
    }
    if (cmd.type === 'move' && !factory[site(actor) - 1]) {
      const p = cmd.destination;
      const t = state.board.terrain[p.y]![p.x]!;
      if (t.kind === 'factory' && !map.board.terrain[p.y]![p.x]!.owner) factory[site(actor) - 1] = state.round.round;
    }
    state = applyFieldOrder(state, cmd).next;
    if (state.eliminations.some((e) => !acted.has(e.army))) forced = true;
  }
  const winner = state.outcome.type === 'victory' ? state.outcome.winner : undefined;
  console.log(
    [
      layoutVersion,
      sourceMapId,
      seed,
      Number(tactics),
      labels,
      order,
      Number(allied),
      winner ? site(winner) : 0,
      state.outcome.type === 'ongoing' ? 'cutoff' : state.decision ? 'deadline' : state.outcome.type,
      state.eliminations[0] ? site(state.eliminations[0].army) : 0,
      Number(forced),
      factory.join('/'),
      [...crossfire].join(''),
      step,
      ...(exits ? [siteArmies.map((army) => state.eliminations.find((e) => e.army === army)?.round ?? 0).join('/')] : []),
    ].join(','),
  );
}

const [version, part = '0', total = '1', seed = '341907', scope = 'full'] = process.argv.slice(2);
const approach = scope === 'approach';
const exits = approach || scope === 'exits' || scope === 'exits-three';
const supported = approach
  ? version === '30' || version === '31'
  : exits
    ? version === 'previous' || version === '30' || version === '31'
    : ['full', 'orders', 'three'].includes(scope) && (version === '22' || version === '29');
if (!supported || ![part, total, seed].every((x) => /^\d+$/.test(x) && Number.isSafeInteger(Number(x))) || Number(part) >= Number(total) || Number(seed) > 0xffffffff)
  throw Error('Expected layout 22|29, zero-based shard, shard count, seed, full|orders|three or previous|30|31 with exits|exits-three, or 30|31 with approach');
let index = 0;
for (const source of ['canyon', 'marsh'] as const)
  for (const ids of ['123', '1234']) {
    if ((scope === 'three' || scope === 'exits-three') && ids.length !== 3) continue;
    // Freeze the published #466 baseline even when defaults change.
    const previous = source === 'canyon' && ids.length === 4 ? 22 : 29;
    if (version === '29' && previous !== 29) continue;
    const adjusted = ids.length === 4;
    if (approach && !adjusted) continue;
    const layout = version === 'previous' ? previous : version === '31' && !adjusted ? 30 : (Number(version) as 22 | 29 | 30 | 31);
    const run = (labels: string, order: string, tactics: boolean, allied = false) => {
      // Both directions and all starting seats, matching the paired trial.
      if (approach && ids.length === 4 && !('12341234'.includes(order) || '43214321'.includes(order))) return;
      if (index++ % Number(total) === Number(part)) play(layout, source, Number(seed), tactics, labels, order, allied, exits);
    };
    for (const tactics of [true, false]) {
      for (const perm of permutations(ids)) {
        run(ids, perm, tactics);
        if (scope === 'full' && perm !== ids) run(perm, ids, tactics);
      }
      if (scope !== 'full') continue;
      for (let offset = 0; offset < ids.length; offset++) run(ids.slice(offset) + ids.slice(0, offset), ids, tactics, true);
    }
  }
