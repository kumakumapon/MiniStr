import { transportEvents } from './transport-assessment';
import { chooseCpuAction, type CpuDifficulty } from '../src/ai/rules';
import {
  applyGameCommand,
  createScenarioInitialState,
  decisionStanding,
  FREE_PLAY_RULE_VERSION,
  isGameOver,
  loadScenarioDefinitions,
  scenarioById,
  scenarioDefinitionToData,
  scenarioHistory,
  tacticalScenario,
  victoryReason,
  type GameState,
  type ScenarioDefinition,
} from '../src/game';
import { LOGISTICS_RULE_VERSION } from '../src/game/logisticsOrders';
import { combinedTactics, tacticalFeatures } from '../src/game/tactics';
import { withTransportTrial } from '../src/game/transportTrial';
import { weaponAmmo } from '../src/game/weapons';

// Run the same match initialization and CPU used for play, including the tactical map variant.
const [seedList, red = 'normal', blue = 'normal', mapId = 'highland-crossing', profile] = process.argv.slice(2);
const difficulty = (name: string): CpuDifficulty => {
  if (name === 'easy' || name === 'normal' || name === 'hard') return name;
  throw Error('Expected easy, normal or hard');
};
const redDifficulty = difficulty(red);
const blueDifficulty = difficulty(blue);
if (!seedList || (profile !== undefined && profile !== 'study' && profile !== 'opening' && profile !== 'carrier'))
  throw Error('Usage: duel-assessment.ts seed[,seed...] [red difficulty] [blue difficulty] [map id] [study|opening|carrier]');
const seeds = seedList.split(',').map((input) => {
  const seed = Number(input);
  if (!/^\d+$/.test(input) || !Number.isSafeInteger(seed) || seed > 0xffffffff) throw Error('Invalid battle seed');
  return seed;
});
const source = scenarioById(mapId);
if (!source) throw Error(`Unknown scenario: ${mapId}`);
const variants: { name: string; scenario: ScenarioDefinition; carrierRepair?: true; reserveRedRepairs?: true; varyWeather?: true }[] = [
  { name: 'standard', scenario: source },
  { name: 'tactical', scenario: tacticalScenario(source) },
];
if (profile === 'carrier') {
  for (const { name, scenario } of variants.slice()) variants.push({ name: name + '-carrier-repair', scenario, carrierRepair: true });
}
if (profile === 'opening') {
  if (mapId === 'siege') {
    const data = scenarioDefinitionToData(source);
    data.initialUnits = data.initialUnits.map((unit) => (unit.owner === 'red' && unit.kind === 'infantry' && unit.x === 6 && unit.y === 10 ? { ...unit, x: 8, y: 5 } : unit));
    data.secondPlayerBonus = 3000;
    const loaded = loadScenarioDefinitions([data]);
    if (!loaded.ok) throw Error(loaded.error);
    const candidate = loaded.value[0]!;
    variants.push({ name: 'standard-northern-opening', scenario: candidate }, { name: 'tactical-northern-opening', scenario: tacticalScenario(candidate) });
  } else if (mapId === 'industrial') {
    variants.push({ name: 'tactical-archived', scenario: tacticalScenario(source, false) });
  } else {
    const archived = scenarioHistory(mapId).at(-1);
    if (!archived) throw Error(`No previous opening for ${mapId}`);
    variants.push({ name: 'standard-archived', scenario: archived }, { name: 'tactical-archived', scenario: tacticalScenario(archived) });
  }
}
if (profile === 'study') {
  const fixedLayoutTactics = tacticalScenario(source, false);
  // Non-authored operations can change terrain in the default tactical mode.
  const sameLayout = JSON.stringify(fixedLayoutTactics.board) === JSON.stringify(variants[1]!.scenario.board);
  if (!sameLayout) variants.push({ name: 'tactical-original-terrain', scenario: fixedLayoutTactics });
  variants.push({ name: 'tactical-varied-weather', scenario: fixedLayoutTactics, varyWeather: true });
  variants.push(
    ...tacticalFeatures.map((feature) => ({
      name: `tactical-without-${feature}`,
      scenario: tacticalScenario(source, false, { ...combinedTactics, [feature]: false }),
    })),
  );
  for (const { name, scenario } of variants.slice(0, 2)) {
    if (mapId === 'relief-corridor') {
      for (const [key, turns] of [
        ['victoryConditions', 8],
        ['defeatConditions', 3],
      ] as const) {
        const data = scenarioDefinitionToData(scenario);
        data[key] = data[key].map((condition) => (condition.type === 'hold' ? { ...condition, turns } : condition));
        const loaded = loadScenarioDefinitions([data]);
        if (!loaded.ok) throw Error(loaded.error);
        variants.push({ name: `${name}-${key === 'victoryConditions' ? 'red' : 'blue'}-hold-${turns}`, scenario: loaded.value[0]! });
      }
    }
    if (mapId === 'island-fortress') variants.push({ name: `${name}-red-repair-reserve`, scenario, reserveRedRepairs: true });
  }
}
for (const seed of seeds) {
  for (const { name, scenario: definition, reserveRedRepairs, varyWeather, carrierRepair } of variants) {
    const scenario = varyWeather ? { ...definition, battleSeed: seed } : definition;
    const tactics = name.startsWith('tactical');
    let state: GameState = {
      ...createScenarioInitialState(scenario),
      ruleVersion: profile === 'opening' || profile === 'carrier' ? FREE_PLAY_RULE_VERSION : LOGISTICS_RULE_VERSION,
      rngSeed: seed,
    };
    if (carrierRepair) state = withTransportTrial(state, 'carrier-repair-v1');
    const transport = profile === 'carrier' ? transportEvents() : undefined;
    let carriersBuilt = 0;
    if (reserveRedRepairs) {
      if (state.activePlayer !== 'red') throw Error('Expected red to take the first turn');
      const result = applyGameCommand(state, { type: 'repairReserve', amount: 1_000_000 });
      if (!result.ok) throw Error(result.error);
      state = result.value;
    }
    let commands = 0;
    const peakUnits = { red: scenario.initialUnits.filter((unit) => unit.owner === 'red').length, blue: scenario.initialUnits.filter((unit) => unit.owner === 'blue').length };
    const landings: Record<string, number> = {};
    const captureRounds: Record<string, number> = {};
    const supply = { red: 0, blue: 0 };
    const service = { red: { repaired: 0, hp: 0, refueled: 0, rearmed: 0 }, blue: { repaired: 0, hp: 0, refueled: 0, rearmed: 0 } };
    const maxHold = { red: 0, blue: 0 };
    while (!isGameOver(state) && state.turn <= 100 && commands < 12000) {
      const action = chooseCpuAction(state, state.activePlayer === 'red' ? redDifficulty : blueDifficulty);
      const next = applyGameCommand(state, action);
      if (!next.ok) throw Error(`Illegal CPU action at seed ${seed} round ${state.turn}: ${next.error}`);
      transport?.compare(new Map(state.units.map((unit) => [unit.id, unit])), next.value);
      if (action.type === 'produce') {
        if (action.kind === 'carrier') carriersBuilt++;
        const side = state.activePlayer;
        peakUnits[side] = Math.max(peakUnits[side], next.value.units.filter((unit) => unit.owner === side).length);
      }
      if (action.type === 'disembark' || action.type === 'deployCargo') {
        const transport = state.units.find((unit) => unit.id === action.transportId);
        if (transport) {
          const key = `${transport.owner}:${transport.kind}`;
          landings[key] = (landings[key] ?? 0) + 1;
        }
      }
      if (action.type === 'capture') {
        const unit = state.units.find((unit) => unit.id === action.unitId);
        const p = unit?.position;
        if (p && state.board.terrain[p.y]![p.x]!.owner !== unit.owner && next.value.board.terrain[p.y]![p.x]!.owner === unit.owner) {
          const key = `${unit.owner}:${p.x},${p.y}`;
          captureRounds[key] ??= state.turn;
        }
      }
      if (action.type === 'endTurn') {
        for (const player of ['red', 'blue'] as const) maxHold[player] = Math.max(maxHold[player], ...Object.values(next.value.objectiveHoldTurns?.[player] ?? {}));
        const actor = next.value.activePlayer;
        const before = new Map(state.units.filter((unit) => unit.owner === actor).map((unit) => [unit.id, unit]));
        for (const unit of next.value.units.filter((unit) => unit.owner === actor)) {
          const old = before.get(unit.id);
          if (!old) continue;
          const repaired = Math.max(0, unit.hp - old.hp);
          const refueled = (unit.fuel ?? 0) > (old.fuel ?? 0);
          const rearmed = weaponAmmo(unit, 0) > weaponAmmo(old, 0) || weaponAmmo(unit, 1) > weaponAmmo(old, 1);
          service[actor].repaired += Number(repaired > 0);
          service[actor].hp += repaired;
          service[actor].refueled += Number(refueled);
          service[actor].rearmed += Number(rearmed);
          if (repaired > 0 || refueled || (unit.ammo ?? 0) > (old.ammo ?? 0)) supply[actor]++;
        }
      }
      state = next.value;
      commands++;
    }
    console.log(
      JSON.stringify({
        ...(transport ? { mapId, carriersBuilt, transport: transport.counts } : {}),
        seed,
        redDifficulty,
        blueDifficulty,
        tactics,
        variant: name,
        weatherSeed: state.tactics?.weatherSeed,
        winner: state.winner ?? (state.draw ? 'draw' : 'cutoff'),
        reason: victoryReason(state, scenario) ?? (state.draw ? 'draw' : 'cutoff'),
        round: state.turn,
        commands,
        peakUnits,
        landings,
        captureRounds,
        supply,
        service,
        maxHold,
        standing: { red: decisionStanding(state, 'red'), blue: decisionStanding(state, 'blue') },
      }),
    );
  }
}
