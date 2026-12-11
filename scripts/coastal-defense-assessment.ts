import { chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';
import type { CpuDifficulty } from '../src/ai/rules';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from '../src/game/fourArmyFoundation';
import { isGroundUnit } from '../src/game/logistics';
import { EXPANDED_TERRAIN_LAYOUT_VERSION, STRAIT_DUEL_LAYOUT_VERSION } from '../src/game/replacementBattlefieldTerrain';
import { supportsStandardEnding } from '../src/game/smallBattle';
import { manhattanDistance } from '../src/game/terrain';
import { isTransportTrial } from '../src/game/transportTrial';
import type { GameResult, Position } from '../src/game/types';
import { unitStats } from '../src/game/units';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

const [source = 'strait', seedsText = '19311,19329', mode = 'release', shardText = '0', shardsText = '1', transportTrial] = process.argv.slice(2);
const seeds = seedsText.split(',').map(Number);
const shard = Number(shardText),
  shards = Number(shardsText);
if (
  (source !== 'strait' && source !== 'four-homelands' && source !== 'marsh' && source !== 'outpost') ||
  !['baseline', 'placement', 'cpu', 'release', 'trial'].includes(mode) ||
  (transportTrial !== undefined && !isTransportTrial(transportTrial)) ||
  seeds.some((seed) => !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) ||
  !Number.isInteger(shards) ||
  !Number.isInteger(shard) ||
  shard < 0 ||
  shard >= shards
) {
  throw Error('Usage: coastal-defense-assessment.ts strait|four-homelands|marsh|outpost [seeds] [baseline|placement|cpu|release|trial] [shard] [shards] [transportTrial]');
}
const cpu = transportTrial ? 'four-army-cpu-v19' : mode === 'baseline' || mode === 'placement' ? 'four-army-cpu-v17' : 'four-army-cpu-v18';
const count = source === 'strait' ? 2 : source === 'four-homelands' ? 4 : 3;
const participants = FOUR_ARMY_IDS.slice(0, count);
const difficulties: CpuDifficulty[] = source === 'strait' ? ['normal', 'hard'] : ['normal'];
const layoutVersion =
  source === 'strait' ? (mode === 'baseline' || mode === 'cpu' ? EXPANDED_TERRAIN_LAYOUT_VERSION : STRAIT_DUEL_LAYOUT_VERSION) : latestExpandedBattleLayout(source, count);
let index = 0;
for (const seed of seeds) {
  for (const first of [0, 1]) {
    for (const difficulty of difficulties) {
      for (const shift of source === 'four-homelands' || source === 'marsh' ? [0, 1] : [0]) {
        if (index++ % shards !== shard) continue;
        const order = first === 0 ? participants : [...participants].reverse();
        const sites = [...participants.slice(shift), ...participants.slice(0, shift)];
        const map = value(
          createExpandedBattleMap({
            sourceMapId: source,
            seed,
            layoutVersion,
            participants,
            order,
            ending: supportsStandardEnding(source, count) ? 'standard' : 'short',
            rules: { version: 2, tactics: true, ...(mode === 'trial' ? { deploymentMove: 1 } : {}), ...(transportTrial ? { transportTrial } : {}) },
            setupVersion: source === 'strait' ? 1 : 2,
            ...(source === 'four-homelands' || source === 'marsh' ? { siteArmies: sites } : {}),
          }),
        );
        if (source === 'outpost') {
          const infantry = map.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry')!;
          const position = infantry.position!;
          const id = 'apc-assessment';
          delete infantry.position;
          infantry.embarkedIn = id;
          // Give the same initial troop to the APC in both policies. The
          // unmodified CPU does not board an APC in these opening conditions.
          map.units.push({ id, owner: 'army1', kind: 'apc', position, hp: 100, hasMoved: false, hasActed: false });
        }
        let state = value(createFourArmyState(map));
        const island = source === 'four-homelands' ? sites[3] : undefined;
        const shore = { boarded: 0, landed: 0, escorted: 0, captured: 0, factory: 0, resupplied: 0, lost: 0 };
        const landed = new Set<string>();
        const deployments = new Map<string, { position: Position; army: FourArmyId; round: number; advanced: boolean }>();
        const onward = { deployed: 0, evaluated: 0, advanced: 0 };
        let commands = 0,
          fallbacks = 0,
          trialSteps = 0,
          defenseAttacks = 0;
        const reachedCapital: Partial<Record<FourArmyId, number>> = {};
        const captureStarted: Partial<Record<FourArmyId, number>> = {};
        while (state.outcome.type === 'ongoing' && commands < 12000) {
          const actor = state.round.order[state.round.index]!;
          const before = new Map(state.units.map((unit) => [unit.id, unit]));
          const observer = value(observeFourArmy(state, actor));
          const apc = source === 'outpost' && actor === 'army1' && state.round.round === 1 ? before.get('apc-assessment') : undefined;
          const p = apc?.position;
          const orderedLanding =
            p &&
            [
              { x: p.x, y: p.y + 1 },
              { x: p.x + 1, y: p.y },
              { x: p.x - 1, y: p.y },
              { x: p.x, y: p.y - 1 },
            ]
              .map((destination) => ({ actor, type: 'disembark' as const, transportId: apc.id, destination }))
              .find((order) => applyFourArmyCommand(state, order).ok);
          const cmd = orderedLanding ?? chooseFourArmyCpuCommand(observer, { difficulty, policy: 'balanced' }, cpu);
          if (!cmd) throw Error('No command selected in an active turn');
          const result = applyFourArmyCommand(state, cmd);
          if (!result.ok) fallbacks++;
          const next = result.ok ? result.value : value(applyFourArmyCommand(state, { actor, type: 'endTurn' }));
          if (result.ok && cmd.type === 'move' && before.get(cmd.unitId)?.deploymentStep === true) trialSteps++;
          if (result.ok && cmd.type === 'move') {
            const deployment = deployments.get(cmd.unitId);
            const position = next.units.find((unit) => unit.id === cmd.unitId)?.position;
            if (deployment && position && manhattanDistance(deployment.position, position) > 0) deployment.advanced = true;
          }
          if (result.ok && cmd.type === 'attack') {
            const target = before.get(cmd.targetId);
            if (target?.position && unitStats[target.kind].capturePower && manhattanDistance(target.position, state.capitals[actor]) <= 1) defenseAttacks++;
          }
          for (const unit of next.units) {
            const old = before.get(unit.id);
            if (!old) continue;
            if (old.embarkedIn && unit.position && isGroundUnit(unit.kind)) {
              deployments.set(unit.id, { position: unit.position, army: unit.owner, round: state.round.round, advanced: false });
              onward.deployed++;
            }
            if (unit.position && unitStats[unit.kind].capturePower) {
              const enemy = participants.find((army) => army !== unit.owner && manhattanDistance(state.capitals[army], unit.position!) === 0);
              if (enemy) reachedCapital[unit.owner] ??= state.round.round;
            }
            if (unit.owner !== island) continue;
            if (!old.embarkedIn && unit.embarkedIn) shore.boarded++;
            if (old.embarkedIn && unit.position && isGroundUnit(unit.kind)) {
              const carrier = before.get(old.embarkedIn);
              if (carrier?.kind === 'landingShip' || carrier?.kind === 'transportHelicopter') {
                landed.add(unit.id);
                shore.landed++;
                if (
                  next.units.some(
                    (ally) =>
                      ally.owner === island && ally.id !== unit.id && ally.position && !unitStats[ally.kind].capturePower && manhattanDistance(ally.position, unit.position!) <= 3,
                  )
                )
                  shore.escorted++;
              }
            }
            if (landed.has(unit.id) && ((unit.fuel ?? 0) > (old.fuel ?? 0) || unit.hp > old.hp || (unit.ammo ?? 0) > (old.ammo ?? 0))) shore.resupplied++;
          }
          if (result.ok && cmd.type === 'capture') {
            const p = before.get(cmd.unitId)?.position;
            if (p) {
              const oldTile = state.board.terrain[p.y]![p.x]!;
              const tile = next.board.terrain[p.y]![p.x]!;
              if (oldTile.kind === 'capital') captureStarted[actor] ??= state.round.round;
              if (actor === island && landed.has(cmd.unitId) && oldTile.owner !== actor && tile.owner === actor) {
                shore.captured++;
                if (tile.kind === 'factory') shore.factory++;
              }
            }
          }
          for (const id of landed) {
            if (before.has(id) && !next.units.some((unit) => unit.id === id)) shore.lost++;
          }
          for (const [id, deployment] of deployments) {
            const lost = !next.units.some((unit) => unit.id === id);
            if (lost || (actor === deployment.army && state.round.round > deployment.round && (cmd.type === 'endTurn' || !result.ok))) {
              onward.evaluated++;
              if (deployment.advanced) onward.advanced++;
              deployments.delete(id);
            }
          }
          state = next;
          commands++;
        }
        const winner = state.outcome.type === 'victory' ? state.outcome.winner : undefined;
        console.log(
          JSON.stringify({
            source,
            mode,
            transportTrial,
            seed,
            difficulty,
            order,
            sites,
            layoutVersion,
            cpu,
            winner,
            winnerSite: winner ? sites.indexOf(winner) : undefined,
            firstEliminatedSite: state.eliminations[0] ? sites.indexOf(state.eliminations[0].army) : undefined,
            round: state.decision?.round ?? state.round.round,
            result: state.decision ? 'deadline' : state.outcome.type,
            commands,
            fallbacks,
            reachedCapital,
            captureStarted,
            defenseAttacks,
            trialSteps,
            onward,
            ...(source === 'four-homelands' ? { shore } : {}),
          }),
        );
      }
    }
  }
}
