import type { ArmyCount } from './battlefieldFormats';
import { saveBattlefieldVictory, type RecordChange } from './battlefieldRecords';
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
}

export function recordMultiVictory(storage: StorageLike, { map, state, commands, controllers, history, replay }: MultiResult): RecordChange {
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
    !state.alive.includes(human) ||
    !battleWinners(state).includes(human) ||
    (isExpandedBattle(map.match) && map.match.dailyPractice) ||
    dailyMultiOrigin(map)
  )
    return { ok: true, value: { changed: false } };
  const source = map.match?.sourceMapId ?? 'wide';
  const mapId = source === 'skirmish' ? 'compact' : source;
  const format = fourArmyParticipants(state).length as ArmyCount;
  const survivors = state.units.filter((u) => u.owner === human);
  // The map includes the opening roster of a later entrant. Units in a
  // transport stay in the roster and count as survivors until actually lost.
  let losses = map.units.filter((u) => u.owner === human).length - survivors.length;
  for (const c of commands) if (c.actor === human) losses += Number(c.type === 'produce') - Number(c.type === 'merge');
  return saveBattlefieldVictory(storage, state, mapId, format, state.decision?.round ?? state.round.round, losses, survivors);
}
