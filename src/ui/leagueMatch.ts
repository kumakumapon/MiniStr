import { chooseCpuAction } from '../ai/rules';
import { alternateProduction, chooseFourArmyCpuCommand, rejectedFourArmyCpuOrder } from '../ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../ai/fourArmyCpuVersion';
import { applyGameCommand } from '../game/session';
import { createScenarioInitialState, scenarioById } from '../game/maps';
import { FREE_PLAY_RULE_VERSION, type GameResult, type GameState } from '../game/types';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { latestFourArmySetup } from '../game/fourArmySetup';
import { FOUR_ARMY_IDS } from '../game/fourArmyFoundation';
import { createFourArmyState, observeFourArmy, applyFourArmyCommand, type FourArmyCommand } from '../game/fourArmyEngine';
import { profileSettings, type Fixture, type LeagueResult } from './league';

const checked = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
// All league battlefields have a deadline. A broken planner or rules mismatch
// must stop this fixture, never turn into a draw in the standings.
const safetyLimit = 8000;
export function playFixture({ map, seats, seed }: Fixture, progress: (round: number) => void): LeagueResult {
  if (seats.length === 2) {
    const scenario = scenarioById(map);
    if (!scenario) throw Error('Unknown map');
    let state: GameState = { ...createScenarioInitialState(scenario), ruleVersion: FREE_PLAY_RULE_VERSION, rngSeed: seed };
    for (let n = 0; n < safetyLimit; n++) {
      const side = state.activePlayer;
      const { difficulty, policy } = profileSettings[seats[side === 'red' ? 0 : 1]!];
      const order = chooseCpuAction(state, difficulty, side, policy);
      let applied = applyGameCommand(state, order);
      if (!applied.ok) {
        const unitId = 'unitId' in order ? order.unitId : order.type === 'disembark' ? order.transportId : undefined;
        if (unitId) applied = applyGameCommand(state, { type: 'wait', unitId });
        if (!applied.ok) applied = applyGameCommand(state, { type: 'endTurn' });
      }
      const next = checked(applied);
      if (next.turn !== state.turn) progress(next.turn);
      state = next;
      if (state.winner || state.draw) return { winner: state.winner ? seats[state.winner === 'red' ? 0 : 1]! : null, rounds: state.turn };
    }
    throw Error('Match exceeded command limit');
  }
  if (map !== 'skirmish' && map !== 'outpost') throw Error('Unsupported multiplayer map');
  const participants = FOUR_ARMY_IDS.slice(0, seats.length);
  const battlefield = checked(
    createExpandedBattleMap({
      sourceMapId: map,
      participants,
      seed,
      ending: 'short',
      rules: { version: 2, tactics: true },
      setupVersion: latestFourArmySetup(map, seats.length),
      layoutVersion: latestExpandedBattleLayout(map, seats.length),
    }),
  );
  let state = checked(createFourArmyState(battlefield));
  const version = FOUR_ARMY_LATEST_CPU_VERSION;
  for (let n = 0; n < safetyLimit; n++) {
    const actor = state.round.order[state.round.index]!;
    const observation = checked(observeFourArmy(state, actor));
    const settings = profileSettings[seats[participants.indexOf(actor)]!];
    const order: FourArmyCommand | undefined = state.paused ? { type: 'resume', actor } : chooseFourArmyCpuCommand(observation, settings, version);
    if (!order) throw Error('No order');
    let result = applyFourArmyCommand(state, order);
    if (!result.ok && order.type === 'produce' && result.error === 'Production facility is occupied') {
      const alternate = alternateProduction(observation, order, version);
      if (alternate) result = applyFourArmyCommand(state, alternate);
    }
    const next = checked(result.ok ? result : applyFourArmyCommand(state, rejectedFourArmyCpuOrder(order)));
    if (next.round.round !== state.round.round) progress(next.round.round);
    state = next;
    if (state.outcome.type !== 'ongoing')
      return { winner: state.outcome.type === 'victory' ? seats[participants.indexOf(state.outcome.winner)]! : null, rounds: state.round.round };
  }
  throw Error('Match exceeded command limit');
}
