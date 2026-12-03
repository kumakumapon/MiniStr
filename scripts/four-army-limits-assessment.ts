import { chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from '../src/game/fourArmyFoundation';
import type { GameResult } from '../src/game/types';

const cases = {
  'skirmish-3': { source: 'skirmish', count: 3, versions: [3, 5] },
  'skirmish-4': { source: 'skirmish', count: 4, versions: [3, 5] },
  'strait-4': { source: 'strait', count: 4, versions: [1, 1], trialLimits: [12, 16] },
  'frontier-3': { source: 'frontier', count: 3, versions: [3, 5] },
  'frontier-4': { source: 'frontier', count: 4, versions: [4, 6] },
  'ocean-alliance-4': { source: 'ocean-alliance', count: 4, versions: [2] },
} as const;
const [name, seedText, difficulty = 'normal'] = process.argv.slice(2);
if (!name || !Object.hasOwn(cases, name) || (difficulty !== 'normal' && difficulty !== 'hard')) throw Error('Expected a case, seed, and normal or hard');
const seed = Number(seedText);
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Expected a 32-bit unsigned seed');
const setup = cases[name as keyof typeof cases];
const participants = FOUR_ARMY_IDS.slice(0, setup.count);
const offset = seed % setup.count;
const order = [...participants.slice(offset), ...participants.slice(0, offset)];

function take<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

for (const [capacity, setupVersion] of setup.versions.entries()) {
  for (const ending of ['short', 'standard'] as const) {
    const map = take(
      createExpandedBattleMap({
        sourceMapId: setup.source,
        participants,
        order,
        seed,
        setupVersion,
        ending,
        layoutVersion: latestExpandedBattleLayout(setup.source, setup.count),
        rules: { version: 2, tactics: true },
      }),
    );
    // The strait capacity is experimental. Both variants use the same legacy setup validation and initial deployment.
    if ('trialLimits' in setup) map.setup!.unitLimitPerArmy = setup.trialLimits[capacity]!;
    const cap = map.setup!.unitLimitPerArmy;
    const peaks = new Map<FourArmyId, number>();
    const startsAtLimit = new Map<FourArmyId, number>();
    let state = take(createFourArmyState(map));
    let commands = 0;
    let contacts = 0;
    let savedTurn = '';
    const started = performance.now();
    while (state.outcome.type === 'ongoing') {
      if (commands >= 65536) throw Error('Command limit reached');
      const actor = state.round.order[state.round.index]!;
      const total = state.units.filter((unit) => unit.owner === actor).length;
      const turn = state.round.round + '/' + actor;
      if (savedTurn !== turn) {
        if (total === cap) startsAtLimit.set(actor, (startsAtLimit.get(actor) ?? 0) + 1);
        savedTurn = turn;
      }
      peaks.set(actor, Math.max(peaks.get(actor) ?? 0, total));
      const view = take(observeFourArmy(state, actor));
      let result = applyFourArmyCommand(state, chooseFourArmyCpuCommand(view, { difficulty, policy: 'balanced' }, 'four-army-cpu-v12')!);
      if (!result.ok) {
        // Hidden occupiers can block a legal observed production order in the live game.
        if (result.error !== 'Production facility is occupied') throw Error(result.error);
        contacts++;
        result = applyFourArmyCommand(state, { type: 'endTurn', actor });
      }
      state = take(result);
      peaks.set(actor, Math.max(peaks.get(actor)!, state.units.filter((unit) => unit.owner === actor).length));
      commands++;
    }
    const first = state.eliminations[0];
    console.log(
      JSON.stringify({
        name,
        seed,
        difficulty,
        order,
        cap,
        ending,
        deadline: map.match?.roundLimit,
        rounds: state.decision?.round ?? state.round.round,
        result: state.decision ? 'deadline' : 'natural',
        outcome: state.outcome,
        firstElimination: first && {
          site: (map.match && 'siteArmies' in map.match ? (map.match.siteArmies ?? participants) : participants).indexOf(first.army) + 1,
          round: first.round,
        },
        peaks: Object.fromEntries(peaks),
        startsAtLimit: Object.fromEntries(startsAtLimit),
        commands,
        contacts,
        seconds: (performance.now() - started) / 1000,
      }),
    );
  }
}
