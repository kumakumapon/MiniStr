import type { FourArmyFortification } from '../game/fourArmyRules';
import { observeFourArmy, type FourArmyMap, type FourArmyObservation, type FourArmyState, type FourArmyUnit } from '../game/fourArmyEngine';
import type { FourArmyView } from '../game/fourArmySpectatorSave';
import type { PlayerState } from '../game/types';
import type { FourArmyId } from '../game/fourArmyFoundation';

export interface FourArmyDisplay {
  board: FourArmyMap['board'];
  units: FourArmyUnit[];
  visible?: ReadonlySet<string>;
  players: Partial<Record<FourArmyId, PlayerState>>;
  fortifications?: FourArmyFortification[];
  bridges?: FourArmyState['bridges'];
}
export function fourArmyDisplay(state: FourArmyState, view: FourArmyView): FourArmyDisplay {
  if (view === 'all') return { board: state.board, units: state.units, players: state.players, fortifications: state.extensions?.fortifications, bridges: state.bridges };
  const o = observeFourArmy(state, view);
  if (!o.ok) throw Error(o.error);
  return observedFourArmyDisplay(o.value);
}

/** Board and HUD share one restricted observation. Never mix in the full roster here. */
export function observedFourArmyDisplay(observation: FourArmyObservation): FourArmyDisplay {
  return {
    fortifications: observation.extensions?.fortifications,
    bridges: observation.bridges,
    board: observation.board,
    units: observation.units,
    players: { [observation.viewer]: observation.player },
    visible: new Set(observation.visible.map((p) => `${p.x},${p.y}`)),
  };
}
