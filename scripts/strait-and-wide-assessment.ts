import { chooseFourArmyCpuCommand, defaultFourArmyCpuSettings } from '../src/ai/fourArmyCpu';
import { isFourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import { chooseCpuAction } from '../src/ai/rules';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { createLatestFourArmyMap32 } from '../src/game/fourArmyMap32';
import { isGroundUnit } from '../src/game/logistics';
import { createScenarioInitialState, scenarioById } from '../src/game/maps';
import { applyGameCommand } from '../src/game/session';
import { positionKey } from '../src/game/terrain';
import type { GameResult, PlayerId, Position } from '../src/game/types';

const [source, countText, seedText, rotationText, version = 'four-army-cpu-v10'] = process.argv.slice(2);
const count = Number(countText),
  seed = Number(seedText),
  rotation = Number(rotationText);
if (!Number.isInteger(seed) || !Number.isInteger(rotation) || rotation < 0 || rotation >= count || !isFourArmyCpuVersion(version))
  throw Error('Invalid seed, opening order or CPU version');
const value = <T>(result: GameResult<T>) => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const condition = { source, count, seed, rotation, version };
if (source === 'wide-front') {
  if (count !== 2) throw Error('Wide Front requires two armies');
  const base = scenarioById(source)!;
  const swap = (side: PlayerId) => (side === 'red' ? ('blue' as const) : ('red' as const));
  // Swap site ownership before the normal initialization: opening income and second-player compensation follow turn order.
  const map = rotation
    ? {
        ...base,
        board: { ...base.board, terrain: base.board.terrain.map((row) => row.map((tile) => (tile.owner ? { ...tile, owner: swap(tile.owner) } : tile))) },
        initialUnits: base.initialUnits.map((unit) => ({ ...unit, owner: swap(unit.owner) })),
      }
    : base;
  let state = createScenarioInitialState({ ...map, battleSeed: seed });
  const firstDepot: Record<string, { army: PlayerId; round: number }> = {};
  const firstArrival: typeof firstDepot = {};
  let commands = 0;
  while (!state.winner && !state.draw && state.turn <= 90 && commands < 20000) {
    const action = chooseCpuAction(state, 'normal', state.activePlayer, 'balanced');
    const after = value(applyGameCommand(state, action));
    if (action.type === 'move' || action.type === 'capture') {
      const p = after.units.find((u) => u.id === action.unitId)?.position;
      if (p && after.board.terrain[p.y]![p.x]!.kind === 'supplyDepot') {
        const key = positionKey(p);
        firstArrival[key] ??= { army: state.activePlayer, round: state.turn };
        if (state.board.terrain[p.y]![p.x]!.owner !== after.board.terrain[p.y]![p.x]!.owner) firstDepot[key] ??= { army: state.activePlayer, round: state.turn };
      }
    }
    commands++;
    state = after;
  }
  console.log(
    JSON.stringify({ ...condition, winner: state.winner ?? (state.draw ? 'draw' : 'horizon'), scores: state.controlScores, firstArrival, firstDepot, round: state.turn, commands }),
  );
} else {
  if ((source !== 'strait' && source !== 'strait-revised' && source !== 'frontier' && source !== 'four-fronts') || (count !== 3 && count !== 4)) throw Error('Unknown battlefield');
  const participants = FOUR_ARMY_IDS.slice(0, count),
    order = [...participants.slice(rotation), ...participants.slice(0, rotation)];
  const map = value(
    source === 'four-fronts'
      ? createLatestFourArmyMap32(seed, order, { version: 1, tactics: true }, 2)
      : createExpandedBattleMap({
          sourceMapId: source,
          layoutVersion: latestExpandedBattleLayout(source, count),
          participants,
          order,
          seed,
          rules: { version: 1, tactics: true },
          setupVersion: 2,
          ending: source === 'frontier' ? 'unlimited' : 'short',
        }),
  );
  let state = value(createFourArmyState(map)),
    commands = 0,
    fallbacks = 0;
  const settings = defaultFourArmyCpuSettings(),
    delivered = new Set<string>(),
    supplied = new Set<string>();
  const landings: Record<string, number> = {},
    captures: Record<string, number> = {},
    hqs: Record<string, number> = {},
    crossings: Record<string, number> = {};
  const firstFacility: Record<string, { army: string; round: number }> = {};
  const crossingRows = [8, 16, 24];
  const lastBank = new Map<string, number>();
  const channel = map.board.terrain.map((row, y) => {
    if (source !== 'frontier') return 0;
    const water = row.flatMap((tile, x) => (tile.kind === 'sea' ? [x] : []));
    if (water.length) return water.reduce((a, b) => a + b, 0) / water.length;
    return y === 8 ? 20 : y === 16 ? 19 : 16;
  });
  const bank = (p: Position) => Math.sign(p.x - channel[p.y]!);
  const increment = (counts: Record<string, number>, key: string) => {
    counts[key] = (counts[key] ?? 0) + 1;
  };
  while (state.outcome.type === 'ongoing' && state.round.round <= 30 && commands < 8000) {
    const actor = state.round.order[state.round.index]!;
    let action: FourArmyCommand = chooseFourArmyCpuCommand(value(observeFourArmy(state, actor)), settings[actor], version)!;
    let next = applyFourArmyCommand(state, action);
    if (!next.ok) {
      const unitId = 'unitId' in action ? action.unitId : 'transportId' in action ? action.transportId : undefined;
      action = unitId ? { actor, type: 'wait', unitId } : { actor, type: 'endTurn' };
      next = applyFourArmyCommand(state, action);
      fallbacks++;
    }
    const after = value(next);
    if (action.type === 'disembark') {
      const transport = action.transportId;
      const cargo = state.units.find((u) => u.embarkedIn === transport);
      if (cargo && state.units.find((u) => u.id === transport)?.kind === 'landingShip') {
        delivered.add(cargo.id);
        increment(landings, actor);
      }
    }
    if (action.type === 'capture' || (source === 'frontier' && action.type === 'move')) {
      const id = action.unitId,
        unit = state.units.find((u) => u.id === id),
        p = after.units.find((u) => u.id === id)?.position;
      if (p && unit?.position && action.type === 'capture') {
        const old = state.board.terrain[p.y]![p.x]!,
          tile = after.board.terrain[p.y]![p.x]!;
        if (tile.owner === actor && old.owner !== actor) {
          firstFacility[positionKey(p)] ??= { army: actor, round: state.round.round };
          if (delivered.has(id)) increment(captures, actor);
          if (tile.kind === 'capital') increment(hqs, actor);
        }
      }
      if (p && unit?.position && source === 'frontier' && isGroundUnit(unit.kind) && action.type === 'move') {
        const from = unit.position;
        const beforeBank = bank(from) || lastBank.get(id);
        const afterBank = bank(p);
        if (beforeBank && afterBank && beforeBank !== afterBank) {
          const y = (p.y + from.y) / 2;
          increment(crossings, crossingRows.reduce((a, b) => (Math.abs(a - y) < Math.abs(b - y) ? a : b)).toString());
        }
        if (afterBank || beforeBank) lastBank.set(id, afterBank || beforeBank!);
      }
    }
    if (action.type === 'endTurn' && delivered.size)
      for (const u of after.units) {
        if (!delivered.has(u.id) || u.embarkedIn) continue;
        const old = state.units.find((before) => before.id === u.id);
        if (old && (u.hp > old.hp || (u.ammo ?? 0) > (old.ammo ?? 0) || (u.fuel ?? 0) > (old.fuel ?? 0))) supplied.add(u.id);
      }
    commands++;
    state = after;
  }
  console.log(
    JSON.stringify({
      ...condition,
      map: map.id,
      order,
      outcome: state.outcome,
      ending: state.decision ? 'deadline' : state.outcome.type === 'ongoing' ? 'horizon' : 'natural',
      round: state.round.round,
      eliminated: state.eliminations,
      commands,
      fallbacks,
      landings,
      supplied: supplied.size,
      captures,
      hqs,
      firstFacility,
      crossings,
    }),
  );
}
