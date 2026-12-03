import { chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { hasDefenseDeadline } from '../src/game/smallBattle';
import { positionKey } from '../src/game/terrain';
import type { GameResult } from '../src/game/types';
import { specialists, specialistOpportunity } from './specialistOpportunities';

const maps = ['ocean-alliance', 'strait', 'strait-revised', 'four-homelands', 'wide-homelands', 'frontier', 'outpost-assault'] as const;
const [source, seedText, difficulty = 'normal', limitText = '34', request = 'cpu', pilot = 'army3'] = process.argv.slice(2);
const sourceMapId = maps.find((m) => m === source);
const seed = Number(seedText),
  limit = Number(limitText);
const requested = specialists.find((k) => k === request);
if (
  !sourceMapId ||
  !Number.isSafeInteger(seed) ||
  seed < 0 ||
  !Number.isSafeInteger(limit) ||
  limit < 1 ||
  limit > 100 ||
  !['normal', 'hard'].includes(difficulty) ||
  (!requested && request !== 'cpu') ||
  !FOUR_ARMY_IDS.some((a) => a === pilot)
)
  throw Error('Expected map, seed, normal/hard, round limit, optional unit request and pilot army');
const take = <T>(v: GameResult<T>) => {
  if (!v.ok) throw Error(v.error);
  return v.value;
};
const shift = seed % 4,
  order = [...FOUR_ARMY_IDS.slice(shift), ...FOUR_ARMY_IDS.slice(0, shift)];
const map = take(
  createExpandedBattleMap({
    sourceMapId,
    seed,
    order,
    layoutVersion: latestExpandedBattleLayout(sourceMapId, 4),
    // Pin the rosters used by the published specialist comparison.
    setupVersion: sourceMapId === 'frontier' ? 3 : 2,
    ending: sourceMapId === 'strait' || hasDefenseDeadline(sourceMapId) ? 'short' : 'unlimited',
    rules: { version: 2, tactics: true },
  }),
);
let state = take(createFourArmyState(map));
const stats = () => ({ facility: 0, funded: 0, legal: 0, role: 0, built: 0, initial: 0 });
const counts = { carrier: stats(), transportHelicopter: stats(), longRangeAntiAir: stats() };
const airlifted = new Map<string, string>();
const initialUnits = new Set(map.units.map((u) => u.id));
const uses = () => ({ launch: 0, replenish: 0, airlift: 0, airliftCaptures: 0, antiAirShots: 0 });
const use = uses(),
  newlyProduced = uses();
const firstUse: Partial<Record<keyof typeof use, { round: number; operator: string }>> = {};
function noteUse(action: keyof typeof use, operator: string) {
  use[action]++;
  if (!initialUnits.has(operator)) newlyProduced[action]++;
  firstUse[action] ??= { round: state.round.round, operator };
}
let submarinesBuilt = 0,
  hiddenFacilityRejections = 0;
const earlyReport: { round: number; army: string; kind: string }[] = [];
let turn = '',
  seen = new Set<string>(),
  commands = 0,
  ordered = false;
for (const kind of specialists) counts[kind].initial = map.units.filter((u) => u.kind === kind).length;
while (state.outcome.type === 'ongoing' && state.round.round <= limit) {
  if (++commands > 65536) throw Error('command ceiling');
  const actor = state.round.order[state.round.index]!,
    o = take(observeFourArmy(state, actor));
  const turnKey = actor + '/' + state.round.round;
  if (turn !== turnKey) {
    turn = turnKey;
    seen = new Set();
  }
  let command = chooseFourArmyCpuCommand(o, { difficulty, policy: 'balanced' }, 'four-army-cpu-v12')!;
  for (const kind of specialists) {
    if (seen.has(kind + '/role') && !(kind === requested && actor === pilot && !ordered)) continue;
    const opportunity = specialistOpportunity(o, kind);
    for (const field of ['facility', 'funded', 'legal', 'role'] as const) {
      const key = kind + '/' + field;
      if (opportunity[field] && !seen.has(key)) {
        counts[kind][field]++;
        seen.add(key);
      }
    }
    if (kind === requested && actor === pilot && !ordered && opportunity.purchase) {
      command = opportunity.purchase;
      ordered = true;
    }
  }
  let next = applyFourArmyCommand(state, command);
  if (!next.ok) {
    const factory = command.type === 'produce' ? command.factory : undefined;
    if (!factory || next.error !== 'Production facility is occupied' || o.visible.some((p) => positionKey(p) === positionKey(factory)))
      throw Error(JSON.stringify({ source, seed, round: state.round.round, command, error: next.error }));
    // The playable CPU ends its turn after a blocked fog-of-war production order.
    hiddenFacilityRejections++;
    command = { type: 'endTurn', actor };
    next = applyFourArmyCommand(state, command);
  }
  const after = take(next);
  const action = command;
  if (action.type === 'produce') {
    const kind = specialists.find((k) => k === action.kind);
    if (kind) {
      counts[kind].built++;
      if (earlyReport.length < 12) earlyReport.push({ round: state.round.round, army: actor, kind });
    }
    if (action.kind === 'submarine') submarinesBuilt++;
  }
  if (action.type === 'deployCargo' || action.type === 'disembark') {
    const transport = state.units.find((u) => u.id === action.transportId)!;
    for (const old of state.units.filter((u) => u.embarkedIn === transport.id)) {
      if (!after.units.find((u) => u.id === old.id)?.position) continue;
      if (transport.kind === 'carrier') noteUse('launch', transport.id);
      if (transport.kind === 'transportHelicopter') {
        noteUse('airlift', transport.id);
        airlifted.set(old.id, transport.id);
      }
    }
  }
  if (action.type === 'capture' && airlifted.has(action.unitId)) {
    const p = state.units.find((u) => u.id === action.unitId)!.position!;
    if (state.board.terrain[p.y]![p.x]!.owner !== after.board.terrain[p.y]![p.x]!.owner) noteUse('airliftCaptures', airlifted.get(action.unitId)!);
  }
  if (action.type === 'endTurn')
    for (const u of after.units) {
      if (!u.embarkedIn || after.units.find((c) => c.id === u.embarkedIn)?.kind !== 'carrier') continue;
      const old = state.units.find((c) => c.id === u.id)!;
      if ((u.fuel ?? 0) > (old.fuel ?? 0) || (u.ammo ?? 0) > (old.ammo ?? 0) || (u.secondaryAmmo ?? 0) > (old.secondaryAmmo ?? 0)) noteUse('replenish', u.embarkedIn);
    }
  if (action.type === 'attack' && state.units.find((u) => u.id === action.unitId)?.kind === 'longRangeAntiAir') noteUse('antiAirShots', action.unitId);
  for (const id of airlifted.keys()) if (!after.units.find((u) => u.id === id)?.position) airlifted.delete(id);
  state = after;
}
console.log(
  JSON.stringify({
    source,
    seed,
    order,
    difficulty,
    limit,
    request,
    pilot: requested ? pilot : undefined,
    ordered,
    commands,
    round: state.round.round,
    outcome: state.outcome,
    counts,
    use,
    newlyProduced,
    firstUse,
    submarinesBuilt,
    hiddenFacilityRejections,
    earlyReport,
  }),
);
