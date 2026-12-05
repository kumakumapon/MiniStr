import { chooseFourArmyCpuCommand, defaultFourArmyCpuSettings } from '../src/ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../src/ai/fourArmyCpuVersion';
import { fourArmyChokePoint } from '../src/ai/fourArmyAlliance';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { isAsymmetricSource } from '../src/game/asymmetricBattlefield';
import { createExpandedBattleMap, latestExpandedBattleLayout, type ExpandedBattleOptions } from '../src/game/expandedBattleMap';
import { fourArmyArchiveRuleset } from '../src/game/fourArmyArchive';
import { fourArmyControllers } from '../src/game/fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand, type FourArmyMap, type FourArmyState } from '../src/game/fourArmyEngine';
import { advanceFourArmyExperience, fourArmyExperienceManifest, initialFourArmyExperience, type FourArmyExperience } from '../src/game/fourArmyExperience';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { createLatestFourArmyMap32 } from '../src/game/fourArmyMap32';
import { COASTAL_AIR_SETUP, latestFourArmySetup, REINFORCED_SETUP } from '../src/game/fourArmySetup';
import { parseFourArmySpectatorSave, serializeFourArmySpectatorSave } from '../src/game/fourArmySpectatorSave';
import { isGroundUnit } from '../src/game/logistics';
import { canonicalOperationValue } from '../src/game/operationRecords';
import { alliedArmies, battleWinners, hasDefenseDeadline, isExpandedBattle, supportsStandardEnding, type ExpandedBattle } from '../src/game/smallBattle';
import { manhattanDistance } from '../src/game/terrain';
import type { GameResult } from '../src/game/types';
import { unitCategory } from '../src/game/units';
import { armyCountOptions, multiplayerMaps } from '../src/ui/matchVariants';

const [group = 'catalog', part = '0', parts = '1'] = process.argv.slice(2);
const first = Number(part);
const buckets = Number(parts);
if (!['catalog', 'format', 'deployment', 'support'].includes(group) || !Number.isSafeInteger(first) || !Number.isSafeInteger(buckets) || first < 0 || first >= buckets) {
  throw Error('Expected catalog, format, deployment or support, optionally followed by a zero-based batch and the batch count.');
}
const unwrap = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const rules = { version: 2, tactics: true } as const;
type Source = ExpandedBattle['sourceMapId'];
type Count = 2 | 3 | 4;
type Case = { source: Source; count: Count; seed: number; comparison?: string; base?: ExpandedBattleOptions; candidate?: ExpandedBattleOptions };

function opening({ source, count, seed }: Case, trial: ExpandedBattleOptions = {}): FourArmyMap {
  const participants = FOUR_ARMY_IDS.slice(0, count);
  const rotate = (offset: number) => [...participants.slice(offset), ...participants.slice(0, offset)];
  const order = rotate(seed % count);
  const setupVersion = latestFourArmySetup(source, count);
  if (source === 'wide' && trial.variant !== 'open') return unwrap(createLatestFourArmyMap32(seed, order, rules, setupVersion));
  const ending =
    hasDefenseDeadline(source) || source === 'delayed-power' ? 'short' : supportsStandardEnding(source, count) ? 'standard' : source === 'canal-crossroads' ? 'unlimited' : 'short';
  return unwrap(
    createExpandedBattleMap({
      sourceMapId: source,
      participants,
      layoutVersion: latestExpandedBattleLayout(source, count),
      ...(isAsymmetricSource(source) ? { siteArmies: rotate(Math.floor(seed / count) % count) } : {}),
      order,
      ending,
      setupVersion,
      seed,
      rules,
      ...trial,
    }),
  );
}

function measure(map: FourArmyMap, checkRecord: boolean) {
  let state = unwrap(createFourArmyState(map));
  let experience = initialFourArmyExperience(state, 0);
  const horizon = state.match?.roundLimit ?? 48;
  const commands: FourArmyCommand[] = [];
  const counts = { fallback: 0, supportingAttacks: 0, blockedPassageTurns: 0, peakUnits: state.units.length, airProduced: 0, captures: 0 };
  const start = performance.now();
  while (state.outcome.type === 'ongoing' && state.round.round <= horizon) {
    if (commands.length >= 65536) throw Error('Command ceiling');
    const actor = state.round.order[state.round.index]!;
    const observation = unwrap(observeFourArmy(state, actor));
    let command = chooseFourArmyCpuCommand(observation, { difficulty: 'normal', policy: 'balanced' }, FOUR_ARMY_LATEST_CPU_VERSION)!;
    let next = applyFourArmyCommand(state, command);
    if (!next.ok && next.error === 'Production facility is occupied') {
      counts.fallback++;
      command = { actor, type: 'endTurn' };
      next = applyFourArmyCommand(state, command);
    }
    const aliveAllies = observation.alive.filter((army) => army !== actor && alliedArmies(state.match, army, actor));
    if (command.type === 'produce' && unitCategory[command.kind] === 'air') counts.airProduced++;
    if (command.type === 'capture') counts.captures++;
    if (command.type === 'attack' && aliveAllies.length) {
      const { targetId } = command;
      const position = observation.units.find((unit) => unit.id === targetId)?.position;
      if (position && aliveAllies.some((army) => manhattanDistance(position, observation.capitals[army]) <= 3)) counts.supportingAttacks++;
    }
    if (command.type === 'endTurn' && aliveAllies.length) {
      const view = fourArmyPlanningView(observation);
      const alliedGround = observation.units.filter((unit) => unit.position && aliveAllies.includes(unit.owner) && isGroundUnit(unit.kind));
      if (
        observation.units.some(
          (unit) =>
            unit.position &&
            unit.owner === actor &&
            isGroundUnit(unit.kind) &&
            alliedGround.some((ally) => manhattanDistance(ally.position!, unit.position!) <= 2) &&
            fourArmyChokePoint(view, unit.position, false),
        )
      )
        counts.blockedPassageTurns++;
    }
    commands.push(command);
    const after = unwrap(next);
    if (checkRecord) experience = advanceFourArmyExperience(experience, state, command, after, commands.length);
    state = after;
    counts.peakUnits = Math.max(counts.peakUnits, state.units.length);
  }
  const elapsedMs = Math.round(performance.now() - start);
  const sites = isExpandedBattle(map.match) ? (map.match.siteArmies ?? map.match.participants) : FOUR_ARMY_IDS;
  const site = (army: (typeof FOUR_ARMY_IDS)[number]) => sites.indexOf(army) + 1;
  const record = checkRecord ? verifyRecord(map, commands, state, experience) : undefined;
  return {
    // Site indexes are independent of the actor and its starting order.
    sites,
    order: map.order,
    round: state.decision?.round ?? state.round.round,
    ending: state.decision ? 'deadline' : state.outcome.type === 'ongoing' ? 'horizon' : 'natural',
    winners: battleWinners(state).map(site).sort(),
    firstEliminated: state.eliminations[0] ? site(state.eliminations[0].army) : null,
    opening: map.order.map((army) => map.units.filter((unit) => unit.owner === army).length),
    elapsedMs,
    commands: commands.length,
    ...counts,
    ...record,
  };
}

function verifyRecord(map: FourArmyMap, commands: FourArmyCommand[], state: FourArmyState, experience: FourArmyExperience) {
  const controllers = fourArmyControllers([]);
  const saveStart = performance.now();
  const encoded = unwrap(
    serializeFourArmySpectatorSave({
      format: 'ministr-four-army-configurable',
      schemaVersion: state.engineVersion === 7 ? 8 : state.engineVersion === 6 ? 7 : 6,
      settings: defaultFourArmyCpuSettings(),
      cpuVersion: FOUR_ARMY_LATEST_CPU_VERSION,
      name: 'Official battlefield assessment',
      savedAt: '2026-12-05T00:00:00.000Z',
      view: 'all',
      speed: 4,
      controllers,
      controlHistory: { initial: controllers, events: [] },
      experience: fourArmyExperienceManifest(experience),
      archive: { format: 'ministr-four-army-save', ruleset: fourArmyArchiveRuleset(state.engineVersion), schemaVersion: state.engineVersion, payload: { map, commands, state } },
    }),
  );
  const saveMs = Math.round(performance.now() - saveStart);
  const loadStart = performance.now();
  const reopened = unwrap(parseFourArmySpectatorSave(encoded));
  const loadMs = Math.round(performance.now() - loadStart);
  if (canonicalOperationValue(reopened.archive.payload.state) !== canonicalOperationValue(state)) throw Error('Record changed during replay');
  return { bytes: Buffer.byteLength(encoded), saveMs, loadMs };
}

const alliance = (count: Count): ExpandedBattleOptions => ({
  allianceRules: 1,
  teams: Object.fromEntries(FOUR_ARMY_IDS.slice(0, count).map((army, index) => [army, FOUR_ARMY_IDS[index % 2]])),
});

const format: Case[] = [
  ...(['border-river', 'strait-revised', 'four-homelands', 'wide-homelands'] as const).map((source): Case => ({
    source,
    count: 4,
    seed: 39501,
    comparison: 'deadline',
    base: alliance(4),
    candidate: { ...alliance(4), ending: 'extended' },
  })),
  ...(['tundra', 'outpost-assault', 'canal-crossroads', 'delayed-power', 'wide'] as const).map((source): Case => ({
    source,
    count: source === 'tundra' ? 3 : 4,
    seed: 39507,
    comparison: 'open',
    candidate: { variant: 'open', ending: 'standard' },
  })),
  ...(['crown', 'border-river', 'strait-revised'] as const).map((source): Case => ({ source, count: 4, seed: 39508, comparison: 'alliance', candidate: alliance(4) })),
];
const deployment: Case[] = [
  ...(['outpost', 'canyon', 'marsh', 'river', 'strait', 'wide-homelands'] as const).map((source): Case => ({
    source,
    count: source === 'wide-homelands' ? 4 : 3,
    seed: 39502,
    comparison: 'reinforced',
    candidate: { setupVersion: REINFORCED_SETUP },
  })),
  { source: 'wide', count: 4, seed: 39502, comparison: 'reinforced', base: { variant: 'open' }, candidate: { variant: 'open', setupVersion: REINFORCED_SETUP } },
  ...(['strait', 'ocean-alliance'] as const).map((source): Case => ({ source, count: 4, seed: 39503, comparison: 'airfields', candidate: { setupVersion: COASTAL_AIR_SETUP } })),
  ...[39504, 39505].map((seed): Case => ({ source: 'frontier', count: 4, seed, comparison: 'capacity32', candidate: { setupVersion: 6 } })),
];
const support: Case[] = [39506, 39507].flatMap((seed) =>
  (['outpost-assault', 'ocean-alliance', 'encirclement'] as const).map((source): Case => ({ source, count: 4, seed, comparison: 'support', candidate: { allianceRules: 2 } })),
);
const catalog: Case[] = multiplayerMaps.flatMap((map) => armyCountOptions(map).map((count) => ({ source: map === 'compact' ? 'skirmish' : map, count, seed: 39501 })));
const cases = { catalog, format, deployment, support }[group as 'catalog' | 'format' | 'deployment' | 'support'];
for (const [index, fixture] of cases.entries()) {
  if (index % buckets !== first) continue;
  const baseline = measure(opening(fixture, fixture.base), Boolean(fixture.candidate));
  const compared = fixture.candidate ? { baseline, candidate: measure(opening(fixture, fixture.candidate), true) } : { baseline };
  console.log(JSON.stringify({ source: fixture.source, count: fixture.count, seed: fixture.seed, comparison: fixture.comparison, ...compared }));
}
