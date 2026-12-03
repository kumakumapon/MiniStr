import { convoyEscortTrial } from './navalCoalitionTrial';
import { chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';
import { isFourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyState } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { alliedArmies } from '../src/game/smallBattle';
import { manhattanDistance } from '../src/game/terrain';
import type { GameResult } from '../src/game/types';

const [source = 'ocean-alliance', seedText = '37301', cpu = 'four-army-cpu-v12', rulesText = '2', size = '4', horizonText = '68', trial = 'baseline'] = process.argv.slice(2);
const seed = Number(seedText),
  version = Number(rulesText),
  count = Number(size),
  horizon = Number(horizonText);
if (
  (source !== 'ocean-alliance' && source !== 'strait') ||
  !isFourArmyCpuVersion(cpu) ||
  !Number.isSafeInteger(seed) ||
  seed < 0 ||
  (version !== 1 && version !== 2) ||
  (count !== 4 && (count !== 3 || source !== 'strait')) ||
  !Number.isSafeInteger(horizon) ||
  horizon < 34 ||
  horizon > 200 ||
  (trial !== 'baseline' && trial !== 'escort')
)
  throw Error('Expected battlefield, seed, CPU version, rules (1/2), army count and round limit (34–200), baseline/escort');
const value = <T>(v: GameResult<T>): T => {
  if (!v.ok) throw Error(v.error);
  return v.value;
};
const participants = FOUR_ARMY_IDS.slice(0, count);
const shift = seed % count,
  order = [...participants.slice(shift), ...participants.slice(0, shift)];
const map = value(
  createExpandedBattleMap({
    sourceMapId: source,
    seed,
    order,
    participants,
    layoutVersion: latestExpandedBattleLayout(source, count),
    setupVersion: 2,
    rules: { version, tactics: true },
    ending: source === 'strait' ? 'short' : 'unlimited',
  }),
);
let state = value(createFourArmyState(map));
const tally = {
  commands: 0,
  escortSubstitutions: 0,
  landings: 0,
  reinforced: 0,
  lostAshore: 0,
  transportedAgain: 0,
  suppliedLandings: 0,
  capturingLandings: 0,
  captures: 0,
  capitalCaptures: 0,
  submarinesBuilt: 0,
  destroyersBuilt: 0,
  dives: 0,
  shotsAtSurfacedSubs: 0,
  shotsAtDivedSubs: 0,
  subAttacks: 0,
  subAttacksOnTransports: 0,
  subAttacksOnLoadedTransports: 0,
};
const ashore = new Map<string, { supplied: boolean; captured: boolean }>();
function report(current: FourArmyState) {
  return {
    round: current.round.round,
    ending: current.decision ? 'deadline' : current.outcome.type === 'ongoing' ? 'horizon' : 'natural',
    outcome: current.outcome,
    eliminations: current.eliminations,
    ...tally,
  };
}
let firstWindow: ReturnType<typeof report> | undefined;
while (state.outcome.type === 'ongoing' && state.round.round <= horizon) {
  if (tally.commands >= 65536) throw Error('command ceiling');
  const actor = state.round.order[state.round.index]!;
  const observed = value(observeFourArmy(state, actor));
  const chosen = chooseFourArmyCpuCommand(observed, { difficulty: 'normal', policy: 'balanced' }, cpu)!;
  const action = trial === 'escort' ? convoyEscortTrial(observed, chosen) : chosen;
  if (action !== chosen) tally.escortSubstitutions++;
  // A rejected choice is a failed assessment, never an implicit end turn.
  const after = value(applyFourArmyCommand(state, action));
  if (action.type === 'produce') {
    if (action.kind === 'submarine') tally.submarinesBuilt++;
    if (action.kind === 'destroyer') tally.destroyersBuilt++;
  }
  if (action.type === 'dive') tally.dives++;
  if (action.type === 'attack') {
    const target = state.units.find((u) => u.id === action.targetId)!,
      attacker = state.units.find((u) => u.id === action.unitId)!;
    if (target.kind === 'submarine') {
      if (target.submerged) tally.shotsAtDivedSubs++;
      else tally.shotsAtSurfacedSubs++;
    }
    if (attacker.kind === 'submarine') {
      tally.subAttacks++;
      if (target.kind === 'landingShip') {
        tally.subAttacksOnTransports++;
        if (state.units.some((u) => u.embarkedIn === target.id)) tally.subAttacksOnLoadedTransports++;
      }
    }
  }
  if ((action.type === 'deployCargo' || action.type === 'disembark') && state.units.find((u) => u.id === action.transportId)?.kind === 'landingShip') {
    for (const old of state.units.filter((u) => u.embarkedIn === action.transportId)) {
      const landed = after.units.find((u) => u.id === old.id);
      if (!landed?.position) continue;
      const beach = landed.position;
      // Only troops from earlier deliveries count as reinforcements for this measurement.
      if (state.units.some((u) => ashore.has(u.id) && u.position && alliedArmies(map.match, u.owner, actor) && manhattanDistance(u.position, beach) <= 3)) tally.reinforced++;
      ashore.set(old.id, { supplied: false, captured: false });
      tally.landings++;
    }
  }
  if (action.type === 'capture') {
    const p = state.units.find((u) => u.id === action.unitId)!.position!;
    const tile = after.board.terrain[p.y]![p.x]!;
    if (tile.owner === actor && state.board.terrain[p.y]![p.x]!.owner !== actor) {
      if (tile.kind === 'capital') tally.capitalCaptures++;
      const landing = ashore.get(action.unitId);
      if (landing) {
        tally.captures++;
        if (!landing.captured) {
          landing.captured = true;
          tally.capturingLandings++;
        }
      }
    }
  }
  for (const [id, landing] of ashore) {
    const unit = after.units.find((u) => u.id === id);
    if (!unit?.position) {
      if (unit) tally.transportedAgain++;
      else tally.lostAshore++;
      ashore.delete(id);
      continue;
    }
    if (landing.supplied || action.type !== 'endTurn') continue;
    const old = state.units.find((u) => u.id === id)!;
    if (unit.hp > old.hp || (unit.fuel ?? 0) > (old.fuel ?? 0) || (unit.ammo ?? 0) > (old.ammo ?? 0) || (unit.secondaryAmmo ?? 0) > (old.secondaryAmmo ?? 0)) {
      tally.suppliedLandings++;
      landing.supplied = true;
    }
  }
  state = after;
  tally.commands++;
  if (!firstWindow && state.round.round > 34) firstWindow = report(state);
}
console.log(JSON.stringify({ source, seed, cpu, version, order, horizon, trial, at34: firstWindow ?? report(state), final: report(state) }));
