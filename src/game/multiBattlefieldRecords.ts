import { recordPlayerResult } from './playerStats';
import { fourArmyUnentered } from './fourArmyMobilization';
import type { ArmyCount } from './battlefieldFormats';
import { personalRoster, saveBattlefieldVictory, type RecordChange, validMap, withStatsReceipt } from './battlefieldRecords';
import { dailyMultiOrigin } from './dailyMultiBattle';
import { fourArmyHumanArmies, type FourArmyControllers } from './fourArmyControl';
import type { FourArmyControlHistory } from './fourArmyControlHistory';
import type { FourArmyCommand, FourArmyMap, FourArmyState } from './fourArmyEngine';
import { battleWinners, fourArmyParticipants, isExpandedBattle } from './smallBattle';
import type { StorageLike } from './session';

interface MultiResult {
  map: FourArmyMap;
  state: FourArmyState;
  commands: readonly FourArmyCommand[];
  controllers: FourArmyControllers;
  history: FourArmyControlHistory;
  replay: boolean;
  play?: { effects?: import('./battlefieldActivity').OrderEffects; seconds?: number; difficulty?: import('./playerStats').Level };
}

export function recordMultiVictory(storage: StorageLike, { map, state, commands, controllers, history, replay, play }: MultiResult): RecordChange {
  const humans = fourArmyHumanArmies(controllers);
  const human = humans[0];
  if (
    replay ||
    !commands.length ||
    history.events.length ||
    humans.length !== 1 ||
    !human ||
    history.initial[human] !== 'human' ||
    fourArmyHumanArmies(history.initial).length !== 1 ||
    state.outcome.type === 'ongoing' ||
    fourArmyUnentered(state).includes(human) ||
    (isExpandedBattle(map.match) && map.match.dailyPractice) ||
    dailyMultiOrigin(map)
  )
    return { ok: true, value: { changed: false } };
  const source = map.match?.sourceMapId ?? 'wide';
  const mapId = source === 'skirmish' ? 'compact' : source;
  const format = fourArmyParticipants(state).length as ArmyCount;
  // Version 4 can leave seats empty on an authored four-army battlefield.
  // Count the chosen format without inventing a new row in the medal gallery.
  const listed = validMap(mapId, format);
  if (!listed && map.match?.version !== 4) return { ok: true, value: { changed: false } };
  const survivors = state.units.filter((u) => u.owner === human);
  // The map includes the opening roster of a later entrant. Units in a
  // transport stay in the roster and count as survivors until actually lost.
  const roster = personalRoster(map.units, human);
  for (const [i, c] of commands.entries()) if (c.actor === human) roster.order(c, play?.effects?.get(i + 1));
  const won = battleWinners(state).includes(human);
  const stats =
    play &&
    recordPlayerResult(
      storage,
      state,
      format,
      won ? 'wins' : state.outcome.type === 'draw' ? 'draws' : 'losses',
      roster.usedKinds,
      play.seconds,
      listed
        ? { id: mapId, round: state.decision?.round ?? state.round.round, losses: roster.losses(survivors.length), details: roster.details(survivors), difficulty: play.difficulty }
        : undefined,
    );
  // Team results include eliminated participants. Personal medals still require survival.
  if (!listed || !won || !state.alive.includes(human)) return withStatsReceipt({ ok: true, value: { changed: false } }, stats);
  return withStatsReceipt(
    saveBattlefieldVictory(storage, state, mapId, format, state.decision?.round ?? state.round.round, roster.losses(survivors.length), survivors, roster.usedKinds),
    stats,
  );
}
