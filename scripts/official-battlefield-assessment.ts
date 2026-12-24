import { alternateProduction, chooseFourArmyCpuCommand, defaultFourArmyCpuSettings } from '../src/ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION, type FourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import { fourArmyChokePoint } from '../src/ai/fourArmyAlliance';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { isAsymmetricSource } from '../src/game/asymmetricBattlefield';
import { createExpandedBattleMap, latestExpandedBattleLayout, type ExpandedBattleOptions } from '../src/game/expandedBattleMap';
import { fourArmyArchiveRuleset } from '../src/game/fourArmyArchive';
import { fourArmyControllers } from '../src/game/fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand, type FourArmyMap, type FourArmyState } from '../src/game/fourArmyEngine';
import { advanceFourArmyExperience, fourArmyExperienceManifest, initialFourArmyExperience, type FourArmyExperience } from '../src/game/fourArmyExperience';
import { FOUR_ARMY_IDS, type FourArmyId } from '../src/game/fourArmyFoundation';
import { fourArmyOpeningResources, fourArmyTeamGroups } from '../src/game/fourArmyHandicap';
import { isPropertyTerrainKind } from '../src/game/facilities';
import { createLatestFourArmyMap32 } from '../src/game/fourArmyMap32';
import { COASTAL_AIR_SETUP, latestFourArmySetup, REINFORCED_SETUP } from '../src/game/fourArmySetup';
import { parseFourArmySpectatorSave, serializeFourArmySpectatorSave } from '../src/game/fourArmySpectatorSave';
import { isGroundUnit } from '../src/game/logistics';
import { canonicalOperationValue } from '../src/game/operationRecords';
import { alliedArmies, battleWinners, fourArmyUnitLimit, hasDefenseDeadline, isExpandedBattle, supportsStandardEnding, type ExpandedBattle } from '../src/game/smallBattle';
import { manhattanDistance } from '../src/game/terrain';
import type { GameResult } from '../src/game/types';
import { unitCategory } from '../src/game/units';
import { armyCountOptions, multiplayerMaps } from '../src/ui/matchVariants';

const [group = 'catalog', part = '0', parts = '1', comparison = 'both'] = process.argv.slice(2);
const first = Number(part);
const buckets = Number(parts);
if (
  !['catalog', 'format', 'deployment', 'support', 'handicap', 'handicap-first', 'economy-opening', 'minority', 'minority-handicap', 'funding'].includes(group) ||
  !['before', 'after', 'both'].includes(comparison) ||
  !Number.isSafeInteger(first) ||
  !Number.isSafeInteger(buckets) ||
  first < 0 ||
  first >= buckets
) {
  throw Error(
    'Expected catalog, format, deployment, support, handicap, handicap-first, economy-opening, minority, minority-handicap or funding, optionally followed by batch index, count and before/after/both.',
  );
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

function measure(map: FourArmyMap, checkRecord: boolean, cpuVersion: FourArmyCpuVersion = FOUR_ARMY_LATEST_CPU_VERSION, until?: number, trackEconomy = false) {
  let state = unwrap(createFourArmyState(map));
  let experience = initialFourArmyExperience(state, 0);
  const horizon = until ?? state.match?.roundLimit ?? 48;
  const commands: FourArmyCommand[] = [];
  const teams = isExpandedBattle(map.match) ? map.match.teams : undefined;
  const firstCapture: Partial<Record<(typeof FOUR_ARMY_IDS)[number], number>> = {};
  const firstProduction: typeof firstCapture = {};
  const counts = { fallback: 0, supportingAttacks: 0, blockedPassageTurns: 0, peakUnits: state.units.length, airProduced: 0, captures: 0 };
  const economies = trackEconomy
    ? new Map(
        map.order.map((army) => {
          const { units, properties, income } = fourArmyOpeningResources(map, army);
          return [army, { openingProperties: properties, openingIncome: income, peak: units.length, produced: 0, captured: 0, factories: 0, supplied: 0, repaired: 0 }];
        }),
      )
    : undefined;
  const start = performance.now();
  while (state.outcome.type === 'ongoing' && state.round.round <= horizon) {
    if (commands.length >= 65536) throw Error('Command ceiling');
    const actor = state.round.order[state.round.index]!;
    const observation = unwrap(observeFourArmy(state, actor));
    let command = chooseFourArmyCpuCommand(observation, { difficulty: 'normal', policy: 'balanced' }, cpuVersion)!;
    const alternate = alternateProduction(observation, command, cpuVersion);
    let next = applyFourArmyCommand(state, command);
    if (!next.ok && next.error === 'Production facility is occupied') {
      counts.fallback++;
      if (alternate) {
        command = alternate;
        next = applyFourArmyCommand(state, command);
      }
      if (!next.ok) {
        command = { actor, type: 'endTurn' };
        next = applyFourArmyCommand(state, command);
      }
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
    const team = teams?.[actor] ?? actor;
    const economical = economies?.get(actor);
    if (command.type === 'produce') {
      firstProduction[team] ??= state.round.round;
      if (economical) {
        economical.produced++;
        economical.peak = Math.max(economical.peak, after.units.filter((unit) => unit.owner === actor).length);
      }
    }
    if (command.type === 'capture') {
      const unitId = command.unitId;
      const position = state.units.find((unit) => unit.id === unitId)?.position;
      if (position && state.board.terrain[position.y]![position.x]!.owner !== actor && after.board.terrain[position.y]![position.x]!.owner === actor) {
        firstCapture[team] ??= state.round.round;
        if (economical) {
          economical.captured++;
          if (after.board.terrain[position.y]![position.x]!.kind === 'factory') economical.factories++;
        }
      }
    }
    if (economies && command.type === 'endTurn') {
      const before = new Map(state.units.map((unit) => [unit.id, unit]));
      for (const unit of after.units) {
        const previous = before.get(unit.id),
          economy = economies.get(unit.owner);
        if (!previous || !economy) continue;
        if ((unit.fuel ?? 0) > (previous.fuel ?? 0) || (unit.ammo ?? 0) > (previous.ammo ?? 0)) economy.supplied++;
        if (unit.hp > previous.hp) economy.repaired++;
      }
    }
    if (checkRecord) experience = advanceFourArmyExperience(experience, state, command, after, commands.length);
    state = after;
    counts.peakUnits = Math.max(counts.peakUnits, state.units.length);
  }
  const elapsedMs = Math.round(performance.now() - start);
  const sites = isExpandedBattle(map.match) ? (map.match.siteArmies ?? map.match.participants) : FOUR_ARMY_IDS;
  const site = (army: (typeof FOUR_ARMY_IDS)[number]) => sites.indexOf(army) + 1;
  const record = checkRecord ? verifyRecord(map, commands, state, experience, cpuVersion) : undefined;
  const battleEconomy =
    economies &&
    Object.fromEntries(
      [...economies].map(([army, economy]) => [
        army,
        {
          ...economy,
          limit: fourArmyUnitLimit(map.match, map.setup!.unitLimitPerArmy, army, map.setup!.version),
          properties: state.board.terrain.flat().filter((tile) => tile.owner === army && isPropertyTerrainKind(tile.kind)).length,
          units: state.units.filter((unit) => unit.owner === army).length,
          gold: state.players[army].gold,
          eliminated: state.eliminations.find((entry) => entry.army === army)?.round ?? null,
        },
      ]),
    );
  return {
    // Site indexes are independent of the actor and its starting order.
    sites,
    order: map.order,
    round: state.decision?.round ?? state.round.round,
    ending: state.decision ? 'deadline' : state.outcome.type === 'ongoing' ? 'horizon' : 'natural',
    winners: battleWinners(state).map(site).sort(),
    winningTeams: [...new Set(battleWinners(state).map((army) => teams?.[army] ?? army))],
    firstEliminated: state.eliminations[0] ? site(state.eliminations[0].army) : null,
    firstEliminatedTeam: state.eliminations[0] ? (teams?.[state.eliminations[0].army] ?? state.eliminations[0].army) : null,
    firstCapture,
    firstProduction,
    opening: map.order.map((army) => map.units.filter((unit) => unit.owner === army).length),
    gold: map.order.map((army) => map.players[army].gold),
    ...(battleEconomy ? { cpuVersion, byArmy: battleEconomy } : {}),
    elapsedMs,
    commands: commands.length,
    ...counts,
    ...record,
  };
}

function verifyRecord(map: FourArmyMap, commands: FourArmyCommand[], state: FourArmyState, experience: FourArmyExperience, cpuVersion: FourArmyCpuVersion) {
  const controllers = fourArmyControllers([]);
  const saveStart = performance.now();
  const encoded = unwrap(
    serializeFourArmySpectatorSave({
      format: 'ministr-four-army-configurable',
      schemaVersion: state.engineVersion === 7 ? 8 : state.engineVersion === 6 ? 7 : 6,
      settings: defaultFourArmyCpuSettings(),
      cpuVersion,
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
if (group === 'economy-opening' || group === 'minority' || group === 'minority-handicap' || group === 'funding') {
  const settings: readonly (readonly [Source, 3 | 4])[] =
    group === 'economy-opening'
      ? [
          ['outpost', 3],
          ['outpost', 4],
          ['frontier', 4],
        ]
      : group === 'minority' || group === 'minority-handicap'
        ? [
            ['outpost', 4],
            ['frontier', 4],
          ]
        : [
            ['strait', 3],
            ['strait', 4],
            ['sandwiched-alliance', 4],
          ];
  const seeds = group === 'economy-opening' ? [341700] : group === 'minority' ? [341701, 341719] : group === 'minority-handicap' ? [341751] : [341727, 341739];
  const placements = group === 'economy-opening' ? [0] : [0, 1];
  const openers = group === 'economy-opening' ? [false] : [false, true];
  const fixtures = settings.flatMap(([source, count]) =>
    seeds.flatMap((seed) => placements.flatMap((placement) => openers.map((soloFirst) => ({ source, count, seed, placement, soloFirst })))),
  );
  for (const [index, fixture] of fixtures.entries()) {
    if (index % buckets !== first) continue;
    const { source, count, placement, soloFirst } = fixture;
    const ids = FOUR_ARMY_IDS.slice(0, count);
    const fixed = source === 'sandwiched-alliance';
    const solo: FourArmyId[] = fixed ? ['army1', 'army4'] : [ids[placement]!];
    if (source === 'strait' && count === 4) solo.push(ids[placement + 2]!);
    const majority = ids.find((army) => !solo.includes(army))!;
    const start = ids.indexOf(soloFirst ? solo[0]! : majority);
    const options: ExpandedBattleOptions = {
      ending: 'standard',
      order: [...ids.slice(start), ...ids.slice(0, start)],
      ...(fixed
        ? { siteArmies: placement ? [...ids].reverse() : ids }
        : { teams: Object.fromEntries(ids.map((army) => [army, solo.includes(army) ? army : majority])), allianceRules: 1 }),
    };
    const base = opening(fixture, options);
    if (!isExpandedBattle(base.match) || base.match.roundLimit !== (count === 3 ? 30 : 32)) throw Error('Expected a standard deadline');
    const teams = fourArmyTeamGroups(base.match);
    if (group === 'funding') {
      const largest = Math.max(...teams.map(({ members }) => members.length));
      const grants = Object.fromEntries(teams.map(({ team, members }) => [team, { gold: (largest - members.length) * 3000, units: 0 }]));
      const funded = opening(fixture, { ...options, handicap: { version: 1, mode: 'manual', teams: grants } });
      for (const [mode, map] of [
        ['none', base],
        ['gold', funded],
      ] as const) {
        console.log(JSON.stringify({ ...fixture, teams, mode, ...measure(map, index === 0, FOUR_ARMY_LATEST_CPU_VERSION, undefined, true) }));
      }
    } else if (group === 'minority-handicap') {
      const wide = source === 'frontier';
      const handicap = {
        version: 2,
        mode: 'manual',
        teams: { [solo[0]!]: { gold: wide ? 26000 : 24000, units: wide ? 8 : 6 }, [majority]: { gold: 0, units: wide ? -18 : -9 } },
      } as const;
      const adjusted = opening(fixture, { ...options, handicap });
      for (const [mode, map] of [
        ['none', base],
        ['manual', adjusted],
      ] as const) {
        console.log(JSON.stringify({ ...fixture, teams, mode, ...measure(map, index === 0 || index === 4, FOUR_ARMY_LATEST_CPU_VERSION, undefined, true) }));
      }
    } else {
      const versions =
        comparison === 'after'
          ? [FOUR_ARMY_LATEST_CPU_VERSION]
          : group === 'economy-opening' || comparison === 'before'
            ? (['four-army-cpu-v14'] as const)
            : (['four-army-cpu-v14', FOUR_ARMY_LATEST_CPU_VERSION] as const);
      for (const cpu of versions) {
        const until = group === 'economy-opening' ? 8 : undefined;
        console.log(JSON.stringify({ ...fixture, teams, ...measure(base, !until && (index === 0 || index === 8), cpu, until, true) }));
      }
    }
  }
  process.exit(0);
}
if (group === 'handicap' || group === 'handicap-first') {
  const startsFirst = group === 'handicap-first';
  const modes = ['none', 'gold', 'units', 'both', 'auto', 'gains'] as const;
  const cases = (['outpost', 'strait', 'strait', 'frontier', 'sandwiched-alliance', 'encirclement'] as const).flatMap((source, i) =>
    [39701, 39719].flatMap((seed) => [0, 1].map((rotation) => ({ source, count: i === 1 ? (3 as const) : (4 as const), seed, rotation }))),
  );
  for (const [index, fixture] of cases.entries()) {
    const { source, count, rotation, seed } = fixture;
    if (startsFirst ? seed !== 39719 || rotation !== 0 : index % buckets !== first) continue;
    const ids = FOUR_ARMY_IDS.slice(0, count);
    const rotate = (by: number) => [...ids.slice(by), ...ids.slice(0, by)];
    const fixed = source === 'sandwiched-alliance' || source === 'encirclement';
    const majority = ids[(rotation + 1) % count]!;
    const smaller = [ids[rotation]!, ...(source === 'strait' && count === 4 ? [ids[(rotation + 2) % count]!] : [])];
    const options: ExpandedBattleOptions = {
      ending: 'short',
      order: rotate(startsFirst ? 0 : rotation + 1),
      ...(fixed ? { siteArmies: rotate(rotation) } : { teams: Object.fromEntries(ids.map((a) => [a, smaller.includes(a) ? a : majority])), allianceRules: 1 }),
    };
    const base = opening(fixture, options);
    if (!isExpandedBattle(base.match)) throw Error('An expanded opening is required');
    const teams = fourArmyTeamGroups(base.match);
    const largest = Math.max(...teams.map(({ members }) => members.length));
    for (const [modeIndex, mode] of modes.entries()) {
      if (startsFirst && (index * modes.length + modeIndex) % buckets !== first) continue;
      const manual = Object.fromEntries(
        teams.map(({ team, members }) => [
          team,
          {
            gold: (mode === 'gold' || mode === 'both' ? 3000 : 0) * (largest - members.length),
            units: (mode === 'units' || mode === 'both' ? 2 : 0) * (largest - members.length),
          },
        ]),
      );
      const map =
        mode === 'none'
          ? base
          : opening(fixture, {
              ...options,
              handicap: mode === 'auto' ? { version: 1, mode: 'auto' } : mode === 'gains' ? undefined : { version: 1, mode: 'manual', teams: manual },
              deadlineScoring: mode === 'gains' ? 'gains' : undefined,
            });
      console.log(
        JSON.stringify({ ...fixture, set: startsFirst ? 'holdout-first' : seed === 39701 ? 'tuning' : 'holdout', mode, teams, ...measure(map, true, 'four-army-cpu-v14') }),
      );
    }
  }
  process.exit(0);
}
const cases = { catalog, format, deployment, support }[group as 'catalog' | 'format' | 'deployment' | 'support'];
for (const [index, fixture] of cases.entries()) {
  if (index % buckets !== first) continue;
  const baseline = measure(opening(fixture, fixture.base), Boolean(fixture.candidate));
  const compared = fixture.candidate ? { baseline, candidate: measure(opening(fixture, fixture.candidate), true) } : { baseline };
  console.log(JSON.stringify({ source: fixture.source, count: fixture.count, seed: fixture.seed, comparison: fixture.comparison, ...compared }));
}
