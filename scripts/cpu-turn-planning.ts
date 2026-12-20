import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { propertyCaptureProgress, reachablePositionsForPlayer } from '../src/game/commands';
import { applyFourArmyCommand, observeFourArmy, type FourArmyState } from '../src/game/fourArmyEngine';
import { manhattanDistance, positionKey, samePosition } from '../src/game/terrain';
import type { Position } from '../src/game/types';
import { unitStats } from '../src/game/units';
import { strike, type Opportunity } from './cpu-interception';
import { OperationPlanner } from './cpu-operations';
import { optionsFor } from './cpu-support';

function ready(frame: Opportunity) {
  const result = observeFourArmy(frame.state, frame.actor);
  if (!result.ok) throw Error(result.error);
  const o = result.value;
  const view = fourArmyPlanningView(o);
  return {
    o,
    units: o.units.filter((u) => u.owner === frame.actor && u.position && !u.hasActed && !u.hasMoved).map((u) => ({ u, moves: reachablePositionsForPlayer(view, u.id, 'red') })),
  };
}

function place(frame: Opportunity, unitId: string, destination: Position) {
  const { state, actor } = frame;
  if (state.units.some((u) => u.id === unitId && u.position && samePosition(u.position, destination))) return state;
  const moved = applyFourArmyCommand(state, { actor, type: 'move', unitId, destination });
  if (moved.ok && moved.value.units.some((u) => u.id === unitId && u.position && samePosition(u.position, destination))) return moved.value;
}

// Keep the two objectives from the logged conflict. Test both role assignments,
// requiring compatible first steps before projecting the rest of the route.
function beginFactory(frame: Opportunity, worker: string, factory: Position, deadline: number) {
  const { o, units } = ready(frame);
  const candidate = units.find(({ u }) => u.id === worker);
  if (!candidate) return;
  const { u, moves } = candidate;
  const here = samePosition(u.position!, factory);
  if (!here && !moves.some((p) => samePosition(p, factory))) return;
  const placed = place(frame, worker, factory);
  if (!placed) return;
  const taken = applyFourArmyCommand(placed, { actor: frame.actor, type: 'capture', unitId: worker });
  if (!taken.ok) return;
  const progress = propertyCaptureProgress(here ? o.board.terrain[factory.y]![factory.x]! : {}, u);
  const factoryFinish = o.round.round + Math.ceil(progress.before / progress.power) - 1;
  if (factoryFinish <= deadline) return { state: taken.value, factoryFinish };
}

export function assignments(frame: Opportunity, factory: Position, target: string, deadline: number) {
  const { o, units } = ready(frame);
  const army = o.alive.find((a) => a === target);
  if (!army) throw Error('Invalid operation target');
  const planner = new OperationPlanner(true);
  const available = units.filter(({ u }) => unitStats[u.kind].capturePower > 0).map(({ u }) => u.id);
  const pairs = [];
  const starters = [];
  for (const worker of available) {
    const initial = beginFactory(frame, worker, factory, deadline);
    if (initial) starters.push(worker);
    for (const advance of available) {
      if (advance === worker) continue;
      const fixed = { unitId: advance, target: army };
      for (const factoryFirst of [true, false]) {
        if (factoryFirst && !initial) continue;
        const state = factoryFirst ? initial!.state : frame.state;
        const obs = observeFourArmy(state, frame.actor);
        if (!obs.ok) continue;
        const plan = planner.inspect(obs.value, deadline, fixed).plan;
        if (!plan || plan.finish > deadline) continue;
        const at = o.capitals[army];
        const forward = new Set(plan.forward);
        const steps = plan.turns ? reachablePositionsForPlayer(fourArmyPlanningView(obs.value), advance, 'red').filter((p) => forward.has(positionKey(p))) : [at];
        for (const destination of steps) {
          const moved = place({ ...frame, state }, advance, destination);
          if (!moved) continue;
          const taken = factoryFirst ? initial : beginFactory({ ...frame, state: moved }, worker, factory, deadline);
          if (!taken) continue;
          const final = factoryFirst ? moved : taken.state;
          const after = observeFourArmy(final, frame.actor);
          if (!after.ok) continue;
          const projected = planner.inspect(after.value, deadline, fixed).plan;
          if (!projected || projected.finish > deadline || projected.nextBlocked) continue;
          if (!projected.turns && !applyFourArmyCommand(final, { actor: frame.actor, type: 'capture', unitId: advance }).ok) continue;
          pairs.push({ worker, advance, factoryFirst, destination, factoryFinish: taken.factoryFinish, hqFinish: projected.finish });
          break;
        }
      }
    }
  }
  return { start: frame.step, round: o.round.round, target, factory, available, starters, pairs };
}
function distance(state: FourArmyState, id: string, enemy: string) {
  const a = state.units.find((u) => u.id === id)?.position,
    b = state.units.find((u) => u.id === enemy)?.position;
  return a && b ? manhattanDistance(a, b) : Infinity;
}

// Find the last continuous exposure to the weapon used for the first hit.
// An enemy moving into range is not an advance by the capturer.
export function exposure(history: Opportunity[], id: string, enemy: string, hit: number, search = true) {
  const shot = history[hit - 1]!;
  const actor = shot.state.units.find((u) => u.id === id)!.owner;
  const d = distance(shot.state, id, enemy);
  const [min, max] = unitStats.artillery.range;
  const primary = d >= min && d <= max;
  if (!primary && d !== 1) throw Error('Unexpected artillery distance');
  let i = hit - 1;
  while (i > 0) {
    const gap = distance(history[i - 1]!.state, id, enemy);
    if (primary ? gap < min || gap > max : gap !== 1) break;
    i--;
  }
  const entry = history[i - 1];
  const from = entry?.applied;
  const by = from && 'unitId' in from && from.unitId === id ? 'capturer' : from && 'unitId' in from && from.unitId === enemy ? 'artillery' : 'other';
  const info = { enemy, hit, primary, entry: entry?.step, by };
  if (!entry || !search) return info;
  let j = i - 2;
  while (j >= 0 && (history[j]!.actor !== actor || (entry.actor === actor && history[j]!.state.round.round === entry.state.round.round))) j--;
  if (j < 0) return info;
  const round = history[j]!.state.round.round;
  while (j > 0 && history[j - 1]!.actor === actor && history[j - 1]!.state.round.round === round) j--;
  const turn = history[j]!;
  const next = history.findIndex((f, k) => k > j && k < hit - 1 && f.actor === actor && f.state.round.round !== round);
  const { o, units } = ready(turn);
  const visible = o.units.some((u) => u.id === enemy);
  const present = o.units.some((u) => u.id === id);
  const plan = { ...info, start: turn.step, round, visible, present, next: history[next]?.step };
  if (next < 0 || !present) return plan;
  const original = history[next]!;
  const observed = observeFourArmy(original.state, actor);
  if (!observed.ok) throw Error(observed.error);
  const baseline = optionsFor({ ...original, observation: observed.value, ranked: [] }, { unitId: id }, enemy).some((option) => strike(original, option) !== undefined);
  const approaches = [];
  let placed = 0,
    replayed = 0,
    seen = 0,
    armed = 0;
  for (const { u, moves } of units) {
    if (u.id === id) continue;
    for (const destination of [u.position!, ...moves]) {
      const moved = place(turn, u.id, destination);
      if (!moved) continue;
      const wait = applyFourArmyCommand(moved, { actor, type: 'wait', unitId: u.id });
      if (!wait.ok) continue;
      placed++;
      const state = continueToTurn(wait.value, history, j, next, u.id);
      if (!state || !state.units.some((v) => v.id === id) || !state.units.some((v) => v.id === u.id)) continue;
      replayed++;
      const obs = observeFourArmy(state, actor);
      if (!obs.ok) continue;
      if (!obs.value.units.some((v) => v.id === enemy)) continue;
      seen++;
      const frame = { ...history[next]!, state, observation: obs.value, ranked: [] };
      let canShoot = false;
      for (const option of optionsFor(frame, { unitId: id }, enemy, u.id)) {
        const result = strike(frame, option);
        if (!result) continue;
        if (!canShoot) armed++;
        canShoot = true;
        if (by === 'capturer' && !continueToTurn(result, history, next, i, u.id)) continue;
        const hp = result.units.find((v) => v.id === enemy)?.hp ?? 0;
        approaches.push({ helper: u.id, kind: u.kind, destination, stay: samePosition(u.position!, destination), move: option.move?.destination, hp });
      }
    }
  }
  approaches.sort((a, b) => a.hp - b.hp);
  return { ...plan, baseline, placed, replayed, seen, armed, best: approaches[0], stay: approaches.find((a) => a.stay), relocated: approaches.find((a) => !a.stay) };
}

// Replace one helper's turn only. Discard incompatible replays, including
// changes to the actual endpoint of a move in fog. Do not resample the enemy CPU using hindsight.
function continueToTurn(state: FourArmyState, frames: Opportunity[], start: number, stop: number, helper: string) {
  for (let k = start; k < stop; k++) {
    const c = frames[k]!.applied;
    if ('unitId' in c && c.unitId === helper) continue;
    const r = applyFourArmyCommand(state, c);
    if (!r.ok) return;
    state = r.value;
    if (c.type === 'move') {
      const expected = frames[k + 1]!.state.units.find((u) => u.id === c.unitId)?.position;
      const actual = state.units.find((u) => u.id === c.unitId)?.position;
      if (!expected || !actual || !samePosition(expected, actual)) return;
    }
  }
  return state;
}
