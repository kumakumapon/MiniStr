import { expect, it } from 'vitest';
import { defaultArmyPolicies } from './armyPolicy';
import { deploymentSlots } from './deployment';
import { defaultDeploymentPlacements } from './deploymentPositions';
import { fourArmyControllers } from './fourArmyControl';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { maps, operationScenarios, type ScenarioDefinition } from './maps';
import { MAX_MATCH_PRESETS, parseMatchPresets, type ClassicPreset, type MultiPreset } from './matchPresets';
import { tacticalScenario } from './tacticalMaps';

function classic(scenario: ScenarioDefinition): ClassicPreset {
  return {
    format: 'classic',
    map: scenario.id,
    mode: 'cpu',
    human: 'red',
    difficulty: 'normal',
    redDifficulty: 'hard',
    policies: defaultArmyPolicies(),
    finiteSupplies: true,
    deploymentTrial: false,
    tactics: !!scenario.tacticalOptions,
    choices: { red: deploymentSlots(scenario, 'red').map((slot) => slot.kind), blue: deploymentSlots(scenario, 'blue').map((slot) => slot.kind) },
    ...(scenario.id === 'canyon' ? { placements: defaultDeploymentPlacements(scenario) } : {}),
  };
}
const option = { difficulty: 'normal', policy: 'balanced' } as const;
const multi: MultiPreset = {
  format: 'multi',
  map: 'compact',
  count: 4,
  mode: 'custom',
  participants: [...FOUR_ARMY_IDS],
  sites: [...FOUR_ARMY_IDS],
  order: ['army2', 'army3', 'army4', 'army1'],
  human: 'army2',
  controllers: fourArmyControllers(['army2', 'army4']),
  cpu: { army1: option, army2: option, army3: option, army4: option },
  seed: '4294967295',
  ending: 'short',
  version: 5,
  expanded: true,
  open: false,
  coordination: false,
  handicap: 'none',
  amounts: {},
  tactics: true,
  deploymentTrial: false,
};
const parse = (...presets: unknown[]) => parseMatchPresets(JSON.stringify({ version: 1, presets }));

it('accepts catalog deployments and distinct formats for the same battlefield', () => {
  for (const base of [...maps, ...operationScenarios]) {
    for (const map of [base, tacticalScenario(base)]) {
      const p = classic(map);
      expect(parse(p, multi), map.id).toEqual({ ok: true, value: [p, multi] });
    }
  }
});
it('rejects unknown or duplicated battlefields, damaged catalogs and stored live match data', () => {
  const rows = [...maps, ...operationScenarios].slice(0, MAX_MATCH_PRESETS + 1).map(classic);
  expect(parse(...rows.slice(1)).ok).toBe(true);
  expect(parse(...rows).ok).toBe(false);
  expect(parse(multi, multi).ok).toBe(false);
  expect(parse({ ...rows[0], map: 'custom-a' }).ok).toBe(false);
  expect(parse({ ...rows[0], choices: { red: ['invalid'], blue: [] } }).ok).toBe(false);
  expect(parse({ ...multi, commands: [] }).ok).toBe(false);
  expect(parseMatchPresets('{').ok).toBe(false);
  expect(parseMatchPresets(' '.repeat(64001)).ok).toBe(false);
});
it('rejects invalid rosters, handoff settings, seed and playback preferences', () => {
  for (const change of [
    { sites: ['army1', 'army1', 'army3', 'army4'] },
    { participants: null },
    { count: 3 },
    { version: 9 },
    { open: true },
    { teams: { army1: 'army1', army2: 'army1', army3: 'army1', army4: 'army1' } },
    { order: ['army1'] },
    { controllers: { army2: 'cpu' } },
    { map: 'custom' },
    { cpu: { ...multi.cpu, army2: { ...option, difficulty: 'god' } } },
    { seed: '4294967296' },
    { presentation: { speed: 0, zoom: 1 } },
    { presentation: { speed: 1, zoom: 6 } },
    { reservations: { army4: 3 } },
    { amounts: { army1: { gold: 10, units: 9999 } } },
  ])
    expect(parse({ ...multi, ...change }).ok).toBe(false);
});
