import { prepareTransportFixture, transportEvents } from './transport-assessment';
import { HOMELAND_ROUTES_LAYOUT_VERSION, HOMELAND_DEFENSE_LAYOUT_VERSION, HIGHLAND_HOMELAND_LAYOUT_VERSION, HOMELAND_SUPPLY_LAYOUT_VERSION } from '../src/game/asymmetricFourSites';
import { chooseFourArmyCpuCommand, rejectedFourArmyCpuOrder } from '../src/ai/fourArmyCpu';
import type { CpuDifficulty } from '../src/ai/rules';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from '../src/game/fourArmyFoundation';
import { isGroundUnit } from '../src/game/logistics';
import { EXPANDED_TERRAIN_LAYOUT_VERSION, STRAIT_DUEL_LAYOUT_VERSION, STRAIT_SUPPLY_LAYOUT_VERSION } from '../src/game/replacementBattlefieldTerrain';
import { supportsStandardEnding } from '../src/game/smallBattle';
import { manhattanDistance } from '../src/game/terrain';
import { isTransportTrial } from '../src/game/transportTrial';
import type { GameResult, Position } from '../src/game/types';
import { unitStats } from '../src/game/units';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

const [source = 'strait', seedsText = '19311,19329', mode = 'release', shardText = '0', shardsText = '1', rule, fixture] = process.argv.slice(2);
const transportTrial = rule === 'standard' ? undefined : rule;
const routeVersion = (['v22', 'v23', 'v24', 'v25', 'v26'] as const).find((version) => mode === `routes-${version}`);
const routeCpu = routeVersion && (`four-army-cpu-${routeVersion}` as const);
const routes = mode === 'routes' || routeCpu !== undefined;
const revised = routes || mode === 'revised' || mode === 'revised-step' || mode === 'beach-27';
const current = revised || mode === 'current' || mode === 'current-step';
const seeds = seedsText.split(',').map(Number);
const shard = Number(shardText),
  shards = Number(shardsText);
if (
  (source !== 'strait' && source !== 'four-homelands' && source !== 'marsh' && source !== 'outpost') ||
  (routes && (source !== 'four-homelands' || transportTrial !== undefined)) ||
  (mode === 'beach-27' && (source !== 'four-homelands' || transportTrial !== 'coastal-beaches-v1')) ||
  (!current && !['baseline', 'placement', 'cpu', 'release', 'trial'].includes(mode)) ||
  (fixture !== undefined && (source !== 'strait' || (fixture !== 'airlift' && fixture !== 'deck' && fixture !== 'deck-ready' && fixture !== 'convoy'))) ||
  (transportTrial !== undefined && !isTransportTrial(transportTrial)) ||
  seeds.some((seed) => !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) ||
  !Number.isInteger(shards) ||
  !Number.isInteger(shard) ||
  shard < 0 ||
  shard >= shards
) {
  throw Error(
    'Usage: coastal-defense-assessment.ts strait|four-homelands|marsh|outpost [seeds] [baseline|placement|cpu|release|trial|current|current-step|revised|revised-step|beach-27|routes|routes-v22|routes-v23|routes-v24|routes-v25|routes-v26] [shard] [shards] [standard|transportTrial] [airlift|deck|deck-ready|convoy]',
  );
}
const cpu = revised
  ? (routeCpu ?? 'four-army-cpu-v21')
  : current
    ? 'four-army-cpu-v20'
    : transportTrial
      ? 'four-army-cpu-v19'
      : mode === 'baseline' || mode === 'placement'
        ? 'four-army-cpu-v17'
        : 'four-army-cpu-v18';
const count = source === 'strait' ? 2 : source === 'four-homelands' ? 4 : 3;
const participants = FOUR_ARMY_IDS.slice(0, count);
const difficulties: CpuDifficulty[] = source === 'strait' ? ['normal', 'hard'] : ['normal'];
// Keep the published #412 controls reproducible even after a layout upgrade.
const straitLayout = mode === 'baseline' || mode === 'cpu' ? EXPANDED_TERRAIN_LAYOUT_VERSION : current ? STRAIT_SUPPLY_LAYOUT_VERSION : STRAIT_DUEL_LAYOUT_VERSION;
const defenseLayout = revised && (transportTrial !== 'coastal-beaches-v1' || mode === 'beach-27');
const homelandLayout = routes
  ? HOMELAND_ROUTES_LAYOUT_VERSION
  : defenseLayout
    ? HOMELAND_DEFENSE_LAYOUT_VERSION
    : current
      ? HOMELAND_SUPPLY_LAYOUT_VERSION
      : HIGHLAND_HOMELAND_LAYOUT_VERSION;
const layoutVersion = source === 'strait' ? straitLayout : source === 'four-homelands' ? homelandLayout : latestExpandedBattleLayout(source, count);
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
            rules: { version: 2, tactics: true, ...(mode === 'trial' || mode.endsWith('-step') ? { deploymentMove: 1 } : {}), ...(transportTrial ? { transportTrial } : {}) },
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
        if (fixture) prepareTransportFixture(map, fixture);
        let state = value(createFourArmyState(map));
        const events = transportEvents();
        events.compare(new Map(map.units.map((unit) => [unit.id, unit])), state);
        const landings = { closer: 0, captured: 0, resupplied: 0 };
        const ashore = new Set<string>();
        const northwestThreats = new Set<FourArmyId>();
        const southernFactory = map.board.terrain.flatMap((row, y) =>
          row.flatMap((tile, x) => (tile.kind === 'factory' && !tile.owner && y >= map.board.height - 4 ? [{ x, y }] : [])),
        )[0];
        const approaches: { northwestPressure?: number; firstSite?: number; southeastArrival?: number; southeastCapture?: number } = {};
        const northeast = { forwardProduction: 0, portCaptured: 0, depotCaptured: 0 };
        const rejections: { round: number; cmd: FourArmyCommand; visible?: boolean; error: string; ready: number; applied: FourArmyCommand }[] = [];
        const island = source === 'four-homelands' ? sites[3] : undefined;
        const shore = { boarded: 0, landed: 0, escorted: 0, captured: 0, factory: 0, resupplied: 0, lost: 0 };
        const landed = new Set<string>();
        const deployments = new Map<string, { position: Position; army: FourArmyId; round: number; advanced: boolean }>();
        const onward = { deployed: 0, evaluated: 0, advanced: 0 };
        // One snapshot per round. Count a queue only when the bridge itself is occupied.
        const interrupted: { round: number; at: Position; unitId: string; cause: 'lost' | 'left' | 'reset'; remaining: number }[] = [];
        const pass = {
          southeastClaims: 0,
          southeastCompletions: 0,
          supportedClaims: 0,
          loneClaims: 0,
          interrupted,
          westGuardRounds: 0,
          factoryOccupiedRounds: 0,
          bridgeQueues: 0,
          bridgeMoves: 0,
          northeastThreatRounds: 0,
          capitalContinuations: 0,
          capitalCompletions: 0,
        };
        const eastBridge = { x: 13, y: 8 };

        const eliminations: { round: number; actorSite: number; eliminatedSite: number; command: FourArmyCommand['type'] }[] = [];
        let commands = 0,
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
          const applied = result.ok ? cmd : rejectedFourArmyCpuOrder(cmd);
          if (!result.ok) {
            const visible = cmd.type === 'produce' ? observer.visible.some((p) => manhattanDistance(cmd.factory, p) === 0) : undefined;
            rejections.push({
              round: state.round.round,
              cmd,
              visible,
              error: result.error,
              ready: observer.units.filter((u) => u.owner === actor && u.position && !u.hasActed).length,
              applied,
            });
          }
          const next = result.ok ? result.value : value(applyFourArmyCommand(state, applied));
          events.compare(before, next);
          if (result.ok && source === 'four-homelands' && actor === sites[1] && cmd.type === 'produce' && cmd.factory.x === 12 && cmd.factory.y === 4)
            northeast.forwardProduction++;
          if (result.ok && cmd.type === 'move' && before.get(cmd.unitId)?.deploymentStep === true) trialSteps++;
          if (result.ok && cmd.type === 'move') {
            const deployment = deployments.get(cmd.unitId);
            const position = next.units.find((unit) => unit.id === cmd.unitId)?.position;
            const start = before.get(cmd.unitId)?.position;
            if (ashore.has(cmd.unitId) && start && position) {
              const distance = (p: Position) =>
                Math.min(...state.round.order.filter((a) => a !== actor && state.alive.includes(a)).map((a) => manhattanDistance(p, state.capitals[a])));
              if (distance(position) < distance(start)) landings.closer++;
            }
            if (deployment && position && manhattanDistance(deployment.position, position) > 0) deployment.advanced = true;
          }
          if (result.ok && cmd.type === 'attack') {
            const target = before.get(cmd.targetId);
            if (target?.position && unitStats[target.kind].capturePower && manhattanDistance(target.position, state.capitals[actor]) <= 1) defenseAttacks++;
          }
          if (source === 'four-homelands' && state.round.round !== next.round.round) northwestThreats.clear();
          for (const unit of next.units) {
            const old = before.get(unit.id);
            if (!old) continue;
            if (old.embarkedIn && unit.position && isGroundUnit(unit.kind)) {
              const carrier = before.get(old.embarkedIn);
              if (carrier?.kind === 'landingShip') ashore.add(unit.id);
              deployments.set(unit.id, { position: unit.position, army: unit.owner, round: state.round.round, advanced: false });
              onward.deployed++;
            }
            if (unit.position && unitStats[unit.kind].capturePower) {
              const enemy = participants.find((army) => army !== unit.owner && manhattanDistance(state.capitals[army], unit.position!) === 0);
              if (enemy) reachedCapital[unit.owner] ??= state.round.round;
              if (source === 'four-homelands') {
                const northwest = sites[0]!;
                if (next.alive.includes(northwest) && (unit.owner === sites[1] || unit.owner === sites[2]) && manhattanDistance(state.capitals[northwest], unit.position) <= 4) {
                  northwestThreats.add(unit.owner);
                  if (northwestThreats.size === 2) approaches.northwestPressure ??= next.round.round;
                }
                if (southernFactory && manhattanDistance(southernFactory, unit.position) === 0) {
                  approaches.firstSite ??= sites.indexOf(unit.owner);
                  if (unit.owner === island) approaches.southeastArrival ??= next.round.round;
                }
              }
            }
            if (unit.embarkedIn) ashore.delete(unit.id);
            const supplied = (unit.fuel ?? 0) > (old.fuel ?? 0) || unit.hp > old.hp || (unit.ammo ?? 0) > (old.ammo ?? 0);
            if (ashore.has(unit.id) && supplied) landings.resupplied++;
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
            if (landed.has(unit.id) && supplied) shore.resupplied++;
          }
          if (result.ok && cmd.type === 'capture') {
            const p = before.get(cmd.unitId)?.position;
            if (p) {
              const oldTile = state.board.terrain[p.y]![p.x]!;
              const tile = next.board.terrain[p.y]![p.x]!;
              if (oldTile.kind === 'capital') captureStarted[actor] ??= state.round.round;
              if (source === 'four-homelands' && actor === sites[1] && oldTile.owner !== actor && tile.owner === actor) {
                if (p.x === 13 && p.y === 6) northeast.portCaptured++;
                if (tile.kind === 'supplyDepot') northeast.depotCaptured++;
              }
              if (actor === island && southernFactory && manhattanDistance(southernFactory, p) === 0 && tile.owner === actor) approaches.southeastCapture ??= state.round.round;
              if (ashore.has(cmd.unitId) && oldTile.owner !== actor && tile.owner === actor) landings.captured++;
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
            if (lost || (actor === deployment.army && state.round.round > deployment.round && applied.type === 'endTurn')) {
              onward.evaluated++;
              if (deployment.advanced) onward.advanced++;
              deployments.delete(id);
            }
          }
          if (routes) {
            const home = state.capitals[sites[1]!];
            for (const at of Object.values(state.capitals)) {
              const tile = state.board.terrain[at.y]![at.x]!;
              const remaining = tile.capturePoints ?? 20;
              const after = next.board.terrain[at.y]![at.x]!;
              if (remaining >= 20 || (after.capturePoints ?? 20) < 20) continue;
              const occupier = state.units.find((u) => u.position && manhattanDistance(u.position, at) === 0);
              if (!occupier || after.owner === occupier.owner) continue;
              const survivor = next.units.find((u) => u.id === occupier.id);
              const cause = !survivor ? 'lost' : !survivor.position || manhattanDistance(survivor.position, at) > 0 ? 'left' : 'reset';
              interrupted.push({ round: state.round.round, at, unitId: occupier.id, cause, remaining });
            }
            if (applied.type === 'move') {
              const at = next.units.find((u) => u.id === applied.unitId)?.position;
              if (at && manhattanDistance(at, eastBridge) === 0) pass.bridgeMoves++;
            }
            if (applied.type === 'capture') {
              const p = before.get(applied.unitId)?.position;
              if (p && state.board.terrain[p.y]![p.x]!.kind === 'capital') {
                if ((state.board.terrain[p.y]![p.x]!.capturePoints ?? 20) < 20) pass.capitalContinuations++;
                if (actor === island) {
                  pass.southeastClaims++;
                  if (next.board.terrain[p.y]![p.x]!.owner === actor) pass.southeastCompletions++;
                }
                if (state.units.some((u) => u.id !== applied.unitId && u.owner === actor && u.position && manhattanDistance(p, u.position) <= 2)) pass.supportedClaims++;
                else pass.loneClaims++;
                if (next.board.terrain[p.y]![p.x]!.owner === actor) pass.capitalCompletions++;
              }
            }
            if (state.round.round !== next.round.round) {
              const defenders = state.units.filter((u) => u.owner === sites[1] && u.position);
              if (defenders.some((u) => u.position?.x === home.x - 1 && u.position.y === home.y)) pass.westGuardRounds++;
              if (defenders.some((u) => u.position?.x === 12 && u.position.y === 4)) pass.factoryOccupiedRounds++;
              const nearBridge = state.units.filter((u) => u.position && manhattanDistance(u.position, eastBridge) <= 2);
              if (
                nearBridge.some((u) => manhattanDistance(u.position!, eastBridge) === 0) &&
                nearBridge.filter((u) => isGroundUnit(u.kind) && manhattanDistance(u.position!, eastBridge) > 0).length >= 2
              )
                pass.bridgeQueues++;
              if (
                state.alive.includes(sites[1]!) &&
                state.units.some((u) => u.owner === sites[0] && u.position && unitStats[u.kind].capturePower > 0 && manhattanDistance(home, u.position) <= 3)
              )
                pass.northeastThreatRounds++;
            }
          }
          for (const loss of next.eliminations.slice(state.eliminations.length)) {
            eliminations.push({ round: loss.round, actorSite: sites.indexOf(actor), eliminatedSite: sites.indexOf(loss.army), command: applied.type });
          }
          state = next;
          commands++;
        }
        if (state.outcome.type === 'ongoing') throw Error('Match exceeded the assessment command limit');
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
            firstEliminationRound: state.eliminations[0]?.round,
            firstEliminatedSite: state.eliminations[0] ? sites.indexOf(state.eliminations[0].army) : undefined,
            round: state.decision?.round ?? state.round.round,
            result: state.decision ? 'deadline' : state.outcome.type,
            commands,
            fallbacks: rejections.length,
            rejections,
            fixture,
            transport: events.counts,
            landings,
            reachedCapital,
            captureStarted,
            defenseAttacks,
            trialSteps,
            onward,
            ...(source === 'four-homelands' ? { shore, northeast, approaches, eliminations, ...(routes ? { pass } : {}) } : {}),
          }),
        );
      }
    }
  }
}
