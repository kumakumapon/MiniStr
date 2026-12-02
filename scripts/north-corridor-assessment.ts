import { chooseCpuAction } from '../src/ai';
import { NORTH_CORRIDOR_ID, campaignStages, createCampaignProgress, northCorridorStages } from '../src/game/campaign';
import { createScenarioInitialState, scenarioById, type ScenarioDefinition } from '../src/game/maps';
import { applyGameCommand } from '../src/game/session';
import { tacticalScenario } from '../src/game/tacticalMaps';
import { isDeployedUnit, LOGISTICS_RULE_VERSION, otherPlayer, type PlayerId } from '../src/game/types';
import { victoryReason } from '../src/game/victory';
import { playCampaignStage } from './campaignHarness';

// Red opens in the engine. Swap owners, forces, and objectives together to let the other authored site open.
function oppositeOpening(map: ScenarioDefinition): ScenarioDefinition {
  return {
    ...map,
    board: { ...map.board, terrain: map.board.terrain.map((row) => row.map((tile) => ({ ...tile, owner: tile.owner && otherPlayer(tile.owner) }))) },
    initialUnits: map.initialUnits.map((unit) => ({ ...unit, owner: otherPlayer(unit.owner) })),
    victoryConditions: map.defeatConditions,
    defeatConditions: map.victoryConditions,
    turnLimit: undefined,
  };
}

function classic(scenario: ScenarioDefinition, seed: number, opener: PlayerId, tactics: boolean) {
  const board = opener === 'red' ? scenario : oppositeOpening(scenario);
  let state = createScenarioInitialState({ ...(tactics ? tacticalScenario(board, false) : board), battleSeed: seed });
  if (!tactics) state = { ...state, ruleVersion: LOGISTICS_RULE_VERSION };
  const first: Partial<Record<'capture' | 'disembark' | 'service', { site: PlayerId; round: number }>> = {};
  const site = (player: PlayerId) => (opener === 'red' ? player : otherPlayer(player));
  const landed = new Set<string>();
  let issued = 0;
  let turnCommands = 0;
  while (!state.winner && !state.draw && state.turn <= 80) {
    const actor = state.activePlayer;
    const units = state.units.filter((unit) => unit.owner === actor && isDeployedUnit(unit));
    const command = turnCommands >= Math.max(30, units.length * 3 + 5) ? { type: 'endTurn' as const } : chooseCpuAction(state, 'normal');
    const next = applyGameCommand(state, command);
    if (!next.ok) throw Error(`${scenario.id}: ${JSON.stringify(command)}: ${next.error}`);
    if (command.type === 'disembark') {
      const passenger = state.units.find((unit) => unit.embarkedIn === command.transportId);
      if (passenger && next.value.units.some((unit) => unit.id === passenger.id && isDeployedUnit(unit))) {
        landed.add(passenger.id);
        first.disembark ??= { site: site(actor), round: state.turn };
      }
    }
    if (
      command.type === 'capture' &&
      next.value.board !== state.board &&
      next.value.board.terrain.some((row, y) => row.some((tile, x) => tile.owner === actor && tile.owner !== state.board.terrain[y]?.[x]?.owner))
    ) {
      first.capture ??= { site: site(actor), round: state.turn };
    }
    if (command.type === 'endTurn' && landed.size && !first.service) {
      const serviced = next.value.units.find((unit) => {
        if (!landed.has(unit.id)) return false;
        const before = state.units.find((item) => item.id === unit.id);
        return before && ((unit.ammo ?? 0) > (before.ammo ?? 0) || (unit.fuel ?? 0) > (before.fuel ?? 0) || unit.hp > before.hp);
      });
      if (serviced) first.service = { site: site(serviced.owner), round: next.value.turn };
    }
    turnCommands = next.value.activePlayer === actor ? turnCommands + 1 : 0;
    state = next.value;
    issued++;
  }
  return { id: scenario.id, seed, opener, tactics, siteWinner: state.winner && site(state.winner), round: state.turn, reason: victoryReason(state), issued, first };
}

const [mode = 'campaign', group = 'tune', only] = process.argv.slice(2);
const seeds = group === 'tune' ? [36911, 36929] : group === 'verify' ? [36991, 37003] : [36947, 36971];
if (mode === 'classic') {
  for (const { scenarioId } of campaignStages) {
    if (only && scenarioId !== only) continue;
    for (const seed of seeds)
      for (const opener of ['red', 'blue'] as const) for (const tactics of [false, true]) console.log(JSON.stringify(classic(scenarioById(scenarioId)!, seed, opener, tactics)));
  }
} else {
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    for (const withoutCarryover of [false, true]) {
      const seed = group === 'tune' ? undefined : seeds[0];
      let progress = createCampaignProgress(undefined, NORTH_CORRIDOR_ID);
      for (const stage of northCorridorStages) {
        const result = playCampaignStage(progress, stage, difficulty, { withoutCarryover, battleSeed: seed });
        console.log(JSON.stringify({ withoutCarryover, seed, ...result.summary }));
        if (result.summary.winner !== 'red') break;
        progress = result.progress;
      }
    }
  }
}
