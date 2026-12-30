import { unitStats } from '../game/units';
import { victoryReason } from '../game/victory';
import { chooseCpuAction } from '../ai/rules';
import { alternateProduction, chooseFourArmyCpuCommand, rejectedFourArmyCpuOrder } from '../ai/fourArmyCpu';
import { leagueSides, LEAGUE_RULES, LEAGUE_COMMAND_LIMIT } from '../game/leagueArchive';
import { applyGameCommand } from '../game/session';
import { createScenarioInitialState, scenarioById } from '../game/maps';
import { type GameResult, type GameState } from '../game/types';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { FOUR_ARMY_IDS, type FourArmyId } from '../game/fourArmyFoundation';
import { createFourArmyState, observeFourArmy, applyFourArmyCommand, type FourArmyCommand } from '../game/fourArmyEngine';
import { profileSettings, type Fixture, type LeagueResult } from './league';

const checked = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
// All league battlefields have a deadline. A broken planner or rules mismatch
// must stop this fixture, never turn into a draw in the standings.
export function playFixture(fixture: Fixture, progress: (round: number) => void): LeagueResult {
  const { map, seats, seed, teams, solo } = fixture;
  if (seats.length === 2) {
    const scenario = scenarioById(map);
    if (!scenario) throw Error('Unknown map');
    let state: GameState = { ...createScenarioInitialState(scenario), ruleVersion: LEAGUE_RULES.classic, rngSeed: seed };
    for (let n = 0; n < LEAGUE_COMMAND_LIMIT; n++) {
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
      if (state.winner || state.draw)
        return {
          ending: state.draw ? 'draw' : victoryReason(state, scenario) === 'decision' ? 'deadline' : 'natural',
          winner: state.winner ? seats[state.winner === 'red' ? 0 : 1]! : null,
          rounds: state.turn,
        };
    }
    throw Error('Match exceeded command limit');
  }
  if (map !== 'skirmish' && map !== 'outpost' && map !== 'marsh' && map !== 'canyon' && map !== 'strait') throw Error('Unsupported multiplayer map');
  const participants = FOUR_ARMY_IDS.slice(0, seats.length);
  const sides = leagueSides(fixture);
  const leader = (index: number) => sides.find((side) => side.includes(index))![0]!;
  const alliances = Object.fromEntries(participants.map((army, i) => [army, participants[leader(i)]])) as Record<FourArmyId, FourArmyId>;
  const battlefield = checked(
    createExpandedBattleMap({
      sourceMapId: map,
      participants,
      seed,
      ending: teams === 'armor' || teams === 'standardTeams' ? 'standard' : 'short',
      rules: { version: 2, tactics: true },
      setupVersion: map === 'skirmish' ? 5 : 2,
      ...(teams ? { allianceRules: 1 as const, teams: alliances } : {}),
      ...(solo !== undefined ? { deadlineScoring: 'gains' as const } : {}),
      ...(teams === 'assisted' ? { handicap: { version: 1 as const, mode: 'auto' as const } } : {}),
      ...(teams === 'reinforced' || teams === 'armor'
        ? {
            order: sides.flat().map((i) => participants[i]!),
            handicap: {
              version: 2 as const,
              mode: 'manual' as const,
              teams: {
                [participants[solo!]!]:
                  map === 'strait' ? { gold: 5000, units: 2 } : teams === 'armor' && map !== 'skirmish' ? { gold: 15000, units: 6 } : { gold: 10000, units: 4 },
                [participants[sides[1]![0]!]!]: { gold: 0, units: map === 'strait' ? 0 : -4 },
              },
            },
          }
        : {}),
      ...((teams === 'balanced' || teams === 'standardTeams') && (map === 'canyon' || map === 'strait' || map === 'marsh')
        ? {
            handicap: {
              version: 2 as const,
              mode: 'manual' as const,
              teams: {
                [map === 'marsh' ? 'army1' : 'army2']: teams === 'standardTeams' && map === 'marsh' ? { gold: 1000, units: 1 } : { gold: map === 'canyon' ? 5000 : 2000, units: 1 },
              },
            },
          }
        : {}),
      layoutVersion: LEAGUE_RULES.layout[map][seats.length === 3 ? 0 : 1],
    }),
  );
  if (teams === 'reinforced' || teams === 'armor') {
    const defender = participants[solo!]!;
    for (const unit of battlefield.units) if (unit.owner === defender) unit.experience = 10;
    for (const army of participants) if (army !== defender) battlefield.players[army].gold = Math.floor(battlefield.players[army].gold / 2);
  }
  if (teams === 'armor' && map !== 'strait') {
    const { fuel, ammo } = unitStats.tank;
    for (const scout of battlefield.units) {
      if (scout.owner === participants[solo!] && scout.kind === 'recon') {
        scout.kind = 'tank';
        scout.fuel = fuel;
        scout.ammo = ammo;
      }
    }
  }
  if (teams === 'standardTeams' && map === 'canyon') {
    for (const unit of battlefield.units) if (unit.owner === 'army2' || unit.owner === 'army4') unit.experience = 3;
  }
  let state = checked(createFourArmyState(battlefield));
  const version = LEAGUE_RULES.cpu;
  for (let n = 0; n < LEAGUE_COMMAND_LIMIT; n++) {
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
      return {
        ending: state.outcome.type === 'draw' ? 'draw' : state.decision ? 'deadline' : 'natural',
        winner: state.outcome.type === 'victory' ? seats[leader(participants.indexOf(state.outcome.winner))]! : null,
        rounds: state.round.round,
      };
  }
  throw Error('Match exceeded command limit');
}
