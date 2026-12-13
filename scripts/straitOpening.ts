import { isDeepStrictEqual } from 'node:util';
import { chooseFourArmyCpuCommand, isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import type { FourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import type { CpuDifficulty } from '../src/ai/rules';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand, type FourArmyObservation, type FourArmyState } from '../src/game/fourArmyEngine';
import { manhattanDistance, samePosition } from '../src/game/terrain';
import type { GameResult } from '../src/game/types';
import { unitStats } from '../src/game/units';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

// Deliberately load recorded versions, independently of the default for a new match.
export type StraitOpening = {
  seed: number;
  first: 'army1' | 'army2';
  difficulty: CpuDifficulty;
  limit: 8 | 12 | 16 | 32;
  layoutVersion: 21 | 25;
  cpu: FourArmyCpuVersion;
};

// Probe only visible one-command options, never feeding counterfactual outcomes to the CPU.
function defenses(state: FourArmyState, view: FourArmyObservation) {
  const actor = view.viewer;
  const home = state.capitals[actor];
  const options: FourArmyCommand[] = [];
  const threats = view.units.filter((u) => u.owner !== actor && u.position && unitStats[u.kind].capturePower > 0 && manhattanDistance(u.position, home) <= 4);
  for (const u of view.units) {
    if (u.owner !== actor || u.hasActed || !u.position) continue;
    if (samePosition(u.position, home)) options.push({ actor, type: 'wait', unitId: u.id });
    else if (!u.hasMoved) options.push({ actor, type: 'move', unitId: u.id, destination: home });
    for (const target of threats) for (const weaponSlot of [0, 1] as const) options.push({ actor, type: 'attack', unitId: u.id, targetId: target.id, weaponSlot });
  }
  return options.filter((c) => {
    if (!isObservedFourArmyCommand(view, c)) return false;
    const applied = applyFourArmyCommand(state, c);
    if (!applied.ok) return false;
    if (c.type !== 'move') return true;
    const destination = applied.value.units.find((u) => u.id === c.unitId)?.position;
    return destination && samePosition(destination, home);
  });
}

export function inspectStraitOpening(config: StraitOpening, throughRound = 6) {
  const { first, seed, layoutVersion, difficulty, limit, cpu } = config;
  const second = first === 'army1' ? 'army2' : 'army1';
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      participants: ['army1', 'army2'],
      order: [first, second],
      seed,
      layoutVersion,
      setupVersion: 1,
      rules: { version: 2, tactics: true },
      ending: 'short',
    }),
  );
  let state = value(createFourArmyState({ ...map, setup: { ...map.setup!, unitLimitPerArmy: limit } }));
  const home = state.capitals[second];
  const decisions = [];
  const advance = [];
  const guards = [];
  let arrival, captureStart, captured;
  for (let i = 0; state.outcome.type === 'ongoing' && state.round.round <= throughRound; i++) {
    if (i >= 1000) throw Error('Opening exceeded 1000 commands');
    const round = state.round.round;
    const actor = state.round.order[state.round.index]!;
    const view = value(observeFourArmy(state, actor));
    const chosen = chooseFourArmyCpuCommand(view, { difficulty, policy: 'balanced' }, cpu);
    if (!chosen) throw Error('Missing command');
    const next = value(applyFourArmyCommand(state, chosen));
    if (round > 6) {
      state = next;
      continue;
    }
    if (actor === second) {
      const legal = defenses(state, view);
      decisions.push({ round, chosen, legal, used: legal.some((option) => isDeepStrictEqual(option, chosen)) });
      if (chosen.type === 'endTurn') {
        const guard = next.units.find((u) => u.owner === second && u.position && samePosition(u.position, home));
        guards.push({ round, id: guard?.id, kind: guard?.kind });
      }
    }
    for (const u of next.units) {
      if (u.owner !== first || !u.position || !unitStats[u.kind].capturePower) continue;
      const before = state.units.find((old) => old.id === u.id);
      if (before && (!before.position || !samePosition(before.position, u.position))) {
        const p = u.position;
        advance.push({
          round,
          id: u.id,
          kind: u.kind,
          position: p,
          via: before.embarkedIn,
          terrain: next.bridges?.some((b) => samePosition(b.position, p)) ? 'bridge' : next.board.terrain[p.y]![p.x]!.kind,
        });
      }
      if (!samePosition(u.position, home)) continue;
      arrival ??= { round, id: u.id, kind: u.kind };
      if (chosen.type === 'capture' && chosen.unitId === u.id) captureStart ??= round;
    }
    if (next.board.terrain[home.y]![home.x]!.owner === first) captured ??= round;
    state = next;
  }
  return {
    config,
    second,
    home,
    outcome: state.outcome,
    deadline: !!state.decision,
    round: state.decision?.round ?? state.round.round,
    arrival,
    captureStart,
    captured,
    guards,
    decisions,
    advance,
  };
}
