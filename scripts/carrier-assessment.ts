import { chooseFourArmyCpuCommand, rejectedFourArmyCpuOrder } from '../src/ai/fourArmyCpu';
import { HOMELAND_DEFENSE_LAYOUT_VERSION } from '../src/game/asymmetricFourSites';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { COASTAL_AIR_SETUP, supportsCoastalAirSetup } from '../src/game/fourArmySetup';
import { EXPANDED_TERRAIN_LAYOUT_VERSION } from '../src/game/replacementBattlefieldTerrain';
import type { GameResult } from '../src/game/types';
import { unitCategory } from '../src/game/units';
import { carrierAssessment } from './carrierAssessment';
import { specialistOpportunity } from './specialistOpportunities';

function take<T>(v: GameResult<T>) {
  if (!v.ok) throw Error(v.error);
  return v.value;
}
// Keep the original field study reproducible when a battlefield is revised.
const layouts = {
  'strait-revised': 19,
  'four-homelands': HOMELAND_DEFENSE_LAYOUT_VERSION,
  strait: EXPANDED_TERRAIN_LAYOUT_VERSION,
  'ocean-alliance': 15,
} as const;
const [name, seedText, setup = 'standard', layout = 'study', cpu = 'four-army-cpu-v21'] = process.argv.slice(2);
const sourceMapId = Object.keys(layouts).find((s): s is keyof typeof layouts => s === name);
const seeds = seedText?.split(',').map((s) => (/^\d+$/.test(s) ? Number(s) : NaN));
if (
  (cpu !== 'four-army-cpu-v21' &&
    cpu !== 'four-army-cpu-v23' &&
    cpu !== 'four-army-cpu-v24' &&
    cpu !== 'four-army-cpu-v25' &&
    cpu !== 'four-army-cpu-v26' &&
    cpu !== 'four-army-cpu-v27' &&
    cpu !== 'four-army-cpu-v28' &&
    cpu !== 'four-army-cpu-v29' &&
    cpu !== 'four-army-cpu-v30') ||
  !sourceMapId ||
  (layout !== 'study' && layout !== 'latest') ||
  !seeds ||
  !seedText ||
  seeds.some((s) => !Number.isSafeInteger(s) || s < 0 || s > 0xffffffff) ||
  !(setup === 'standard' || (setup === 'air' && supportsCoastalAirSetup(sourceMapId)))
)
  throw Error('Expected source, seeds, standard|air, study|latest, optional CPU v21/v23/v24/v25/v26/v27/v28/v29/v30');

const setupVersion = setup === 'air' ? COASTAL_AIR_SETUP : 2;
const layoutVersion = layout === 'study' ? layouts[sourceMapId] : latestExpandedBattleLayout(sourceMapId, 4);
for (const seed of seeds) {
  const shift = seed % 4,
    order = [...FOUR_ARMY_IDS.slice(shift), ...FOUR_ARMY_IDS.slice(0, shift)];
  for (const repair of [false, true]) {
    const map = take(
      createExpandedBattleMap({
        sourceMapId,
        order,
        seed,
        setupVersion,
        layoutVersion,
        ending: 'standard',
        rules: { version: 2, tactics: true, ...(repair ? { transportTrial: 'carrier-repair-v1' } : {}) },
      }),
    );
    let state = take(createFourArmyState(map));
    const metrics = carrierAssessment();
    let commands = 0,
      fallbacks = 0;
    const turns = { portWithAircraft: 0, funded: 0, legal: 0 };
    const observed = new Set<keyof typeof turns>();
    metrics.startTurn(state);
    while (state.outcome.type === 'ongoing') {
      if (++commands > 12000) throw Error('command limit');
      const actor = state.round.order[state.round.index]!;
      const view = take(observeFourArmy(state, actor));
      // A later move can free a port. Count each opportunity only once per turn.
      if (
        !observed.has('legal') &&
        view.units.some((u) => u.owner === actor && unitCategory[u.kind] === 'air') &&
        !view.units.some((u) => u.owner === actor && u.kind === 'carrier')
      ) {
        const opportunity = specialistOpportunity(view, 'carrier');
        if (opportunity.facility) observed.add('portWithAircraft');
        if (opportunity.funded) observed.add('funded');
        if (opportunity.legal) observed.add('legal');
      }
      const cmd = chooseFourArmyCpuCommand(view, { difficulty: 'normal', policy: 'balanced' }, cpu);
      if (!cmd) throw Error('no command');
      const result = applyFourArmyCommand(state, cmd);
      const applied = result.ok ? cmd : rejectedFourArmyCpuOrder(cmd);
      if (!result.ok) fallbacks++;
      const next = result.ok ? result.value : take(applyFourArmyCommand(state, applied));
      metrics.compare(state, next);
      if (applied.type === 'endTurn' || next.outcome.type !== 'ongoing') {
        for (const field of observed) turns[field]++;
        observed.clear();
      }
      if (applied.type === 'endTurn' && next.outcome.type === 'ongoing') metrics.startTurn(next);
      state = next;
    }
    console.log(
      JSON.stringify({
        sourceMapId,
        seed,
        setupVersion,
        layoutVersion,
        cpu,
        repair,
        order,
        commands,
        fallbacks,
        round: state.decision?.round ?? state.round.round,
        deadline: !!state.decision,
        outcome: state.outcome,
        turns,
        ...metrics.report(),
      }),
    );
  }
}
