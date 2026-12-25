import { produceUnit } from '../game/commands';
import { idleProductionFacilities } from '../game/facilities';
import { scenarioForState } from '../game/maps';
import { knownThreatBoard } from '../game/threat';
import type { GameState, PlayerId, Position } from '../game/types';
import { countOpportunities, forecastCandidates, type MoveForecast, type Opportunities } from './moveForecast';

const candidates = new WeakMap<GameState, { viewer: PlayerId; unitId: string; en: boolean; preview: ReturnType<typeof forecastCandidates> }>();

function ownUnits(state: GameState, viewer: PlayerId) {
  return new Set(state.units.filter((unit) => unit.owner === viewer).map((unit) => unit.id));
}

export function classicForecast(state: GameState, viewer: PlayerId, unitId: string, destination: Position, en: boolean): MoveForecast | undefined {
  let selection = candidates.get(state);
  if (!selection || selection.viewer !== viewer || selection.unitId !== unitId || selection.en !== en) {
    const army = viewer === 'red' ? (en ? 'Blue' : '青軍') : en ? 'Red' : '赤軍';
    const preview = forecastCandidates(
      {
        state: knownThreatBoard(state, viewer),
        own: ownUnits(state, viewer),
        opponents: (view) => () => ({ view, army }),
      },
      unitId,
      en,
    );
    selection = { viewer, unitId, en, preview };
    candidates.set(state, selection);
  }
  return selection.preview(destination);
}

export function classicOpportunities(state: GameState, viewer: PlayerId): Opportunities {
  const known = knownThreatBoard(state, viewer);
  const rule = scenarioForState(known)?.productionRules ?? 'legacy-factory-air';
  const produce = idleProductionFacilities(known, viewer, rule).filter(({ position, kinds }) => kinds.some((kind) => produceUnit(known, position, kind).ok)).length;
  return countOpportunities(known, ownUnits(known, viewer), produce);
}
