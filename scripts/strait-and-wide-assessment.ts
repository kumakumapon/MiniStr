import { crossingDistances } from '../src/ai/crossing';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { chooseFourArmyCpuCommand, defaultFourArmyCpuSettings } from '../src/ai/fourArmyCpu';
import { isFourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import { chooseCpuAction } from '../src/ai/rules';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { createLatestFourArmyMap32 } from '../src/game/fourArmyMap32';
import { canServiceUnitAt, isGroundUnit } from '../src/game/logistics';
import { createScenarioInitialState, scenarioById, scenarioHistory } from '../src/game/maps';
import { applyGameCommand } from '../src/game/session';
import { positionKey } from '../src/game/terrain';
import type { GameResult, PlayerId, Position } from '../src/game/types';

const [source, countText, seedText, rotationText, version = 'four-army-cpu-v10', wideLayout = 'current'] = process.argv.slice(2);
const count = Number(countText),
  seed = Number(seedText),
  rotation = Number(rotationText);
if (!Number.isInteger(seed) || !Number.isInteger(rotation) || rotation < 0 || rotation >= count || !isFourArmyCpuVersion(version))
  throw Error('Invalid seed, opening order or CPU version');
if (wideLayout !== 'current' && !(source === 'wide-front' && wideLayout === 'previous')) throw Error('Unknown Wide Front layout');
const value = <T>(result: GameResult<T>) => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const condition = { source, count, seed, rotation, version };
if (source === 'wide-front') {
  if (count !== 2) throw Error('Wide Front requires two armies');
  // History contains the original symmetric operation followed by its first asymmetric revision.
  const base = wideLayout === 'previous' ? scenarioHistory(source)[1]! : scenarioById(source)!;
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
    JSON.stringify({
      ...condition,
      wideLayout,
      winner: state.winner ?? (state.draw ? 'draw' : 'horizon'),
      scores: state.controlScores,
      firstArrival,
      firstDepot,
      round: state.turn,
      commands,
    }),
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
  interface Landing {
    army: string;
    unitId: string;
    kind: string;
    round: number;
    shore: Position;
    service?: { round: number; position: Position; terrain: string };
    capture?: number;
    recovered?: number;
    end?: { round: number; reason: 'lost' | 'embarked' };
  }
  const landingHistory: Landing[] = [];
  const onShore = new Map<string, Landing>();
  const firstCrossing: Record<string, { round: number; army: string }> = {};
  const gates = [
    { x: 20, y: 8 },
    { x: 19, y: 16 },
    { x: 16, y: 24 },
  ];
  const crossingRows = gates.map((g) => g.y);
  const openingView = source === 'frontier' ? fourArmyPlanningView(value(observeFourArmy(state, order[0]!))) : undefined;
  const crossingApproach = openingView
    ? Object.fromEntries(
        gates.map((gate) => {
          const distances = crossingDistances(openingView, 'infantry', [gate]);
          return [gate.y, Object.fromEntries(participants.map((army) => [army, distances.get(positionKey(map.capitals[army]))]))];
        }),
      )
    : undefined;
  const lastBank = new Map<string, number>();
  const channel = map.board.terrain.map((row, y) => {
    if (source !== 'frontier') return 0;
    const water = row.flatMap((tile, x) => (tile.kind === 'sea' ? [x] : []));
    if (water.length) return water.reduce((a, b) => a + b, 0) / water.length;
    return gates.find((gate) => gate.y === y)!.x;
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
        const landing = { army: actor, unitId: cargo.id, kind: cargo.kind, round: state.round.round, shore: action.destination };
        landingHistory.push(landing);
        onShore.set(cargo.id, landing);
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
          const landing = onShore.get(id);
          if (landing) landing.capture ??= state.round.round;
          if (tile.kind === 'capital') increment(hqs, actor);
        }
      }
      if (p && unit?.position && source === 'frontier' && isGroundUnit(unit.kind) && action.type === 'move') {
        const from = unit.position;
        const beforeBank = bank(from) || lastBank.get(id);
        const afterBank = bank(p);
        if (beforeBank && afterBank && beforeBank !== afterBank) {
          const y = (p.y + from.y) / 2;
          const row = crossingRows.reduce((a, b) => (Math.abs(a - y) < Math.abs(b - y) ? a : b)).toString();
          increment(crossings, row);
          firstCrossing[row] ??= { round: state.round.round, army: actor };
        }
        if (afterBank || beforeBank) lastBank.set(id, afterBank || beforeBank!);
      }
    }
    for (const [id, landing] of onShore) {
      const unit = after.units.find((u) => u.id === id);
      if (!unit?.position) {
        landing.end = { round: state.round.round, reason: unit ? 'embarked' : 'lost' };
        onShore.delete(id);
      } else if (!landing.service) {
        const tile = after.board.terrain[unit.position.y]![unit.position.x]!;
        if (canServiceUnitAt(tile.kind, unit.kind)) landing.service = { round: state.round.round, position: unit.position, terrain: tile.kind };
      }
    }
    if (action.type === 'endTurn' && delivered.size)
      for (const u of after.units) {
        if (!delivered.has(u.id) || u.embarkedIn) continue;
        const old = state.units.find((before) => before.id === u.id);
        if (old && (u.hp > old.hp || (u.ammo ?? 0) > (old.ammo ?? 0) || (u.fuel ?? 0) > (old.fuel ?? 0))) {
          supplied.add(u.id);
          const landing = onShore.get(u.id);
          if (landing) landing.recovered ??= after.round.round;
        }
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
      landingHistory,
      crossings,
      firstCrossing,
      crossingApproach,
    }),
  );
}
