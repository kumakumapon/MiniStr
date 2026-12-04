import { isPropertyTerrainKind, productionKindsForRule, type ProductionRule } from '../game/facilities';
import type { GameState, TerrainKind, UnitKind } from '../game/types';
import { unitCategory } from '../game/units';
import { terrainNames, unitNames } from './labels';
import { getLocale } from './locale';
import { escapeHtml } from './strings';

const domains = ['land', 'sea', 'air'] as const;
const availabilityLabels = {
  initial: ['初期配備', 'Deployed at start'],
  production: ['生産可', 'Can produce'],
  capture: ['占領後に生産可', 'Produce after capture'],
  arrivalUnits: ['参入後に配備', 'Deployed on arrival'],
  arrivalProduction: ['参入後に生産可', 'Produce after arrival'],
} as const;
type Status = keyof typeof availabilityLabels;

interface OpeningForces<Army extends string> {
  units: readonly { owner: Army; kind: UnitKind }[];
  board: { terrain: readonly (readonly { owner?: Army; kind: TerrainKind }[])[] };
  productionRule: ProductionRule;
  ruleVersion: GameState['ruleVersion'];
  submarines: boolean;
  reserves?: readonly Army[];
  allied?: (army: Army, owner: Army) => boolean;
}

export function countedNames(names: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => `${name} ×${count}`).join(' · ');
}

export function renderBriefingLoadout<Army extends string>(opening: OpeningForces<Army>, army: Army, extra = ''): string {
  const en = getLocale() === 'en';
  const reserves = opening.reserves?.includes(army);
  const units = countedNames(opening.units.filter((unit) => unit.owner === army).map((unit) => unitNames[unit.kind]));
  const properties = countedNames(
    opening.board.terrain.flatMap((row) => row.filter((tile) => tile.owner === army && isPropertyTerrainKind(tile.kind)).map((tile) => terrainNames[tile.kind])),
  );
  return `<dl class="four-site-resources"><dt>${reserves ? (en ? 'Units on arrival' : '参入後の部隊') : en ? 'Starting units' : '初期部隊'}</dt><dd>${units || '–'}</dd><dt>${reserves ? (en ? 'Properties on arrival' : '参入後の施設') : en ? 'Owned properties' : '保有施設'}</dt><dd>${properties || '–'}</dd>${extra}</dl>`;
}

/** Structural availability at opening. Occupancy, funds and unit limits can change during play. */
export function renderBriefingAvailability<Army extends string>(opening: OpeningForces<Army>, army?: Army): string {
  const groups: Record<Status, Set<UnitKind>> = {
    initial: new Set(),
    production: new Set(),
    capture: new Set(),
    arrivalUnits: new Set(),
    arrivalProduction: new Set(),
  };
  const reserves = opening.reserves ?? [];
  for (const unit of opening.units) {
    if (!army || army === unit.owner) groups[reserves.includes(unit.owner) ? 'arrivalUnits' : 'initial'].add(unit.kind);
  }
  const production = productionKindsForRule(opening.productionRule, opening.ruleVersion);
  for (const row of opening.board.terrain) {
    for (const tile of row) {
      const kinds = production[tile.kind];
      if (!kinds || (army && tile.owner && tile.owner !== army && opening.allied?.(army, tile.owner))) continue;
      const group = tile.owner && (!army || tile.owner === army) ? (reserves.includes(tile.owner) ? 'arrivalProduction' : 'production') : 'capture';
      for (const kind of kinds) if (kind !== 'submarine' || opening.submarines) groups[group].add(kind);
    }
  }
  for (const kind of groups.production) groups.capture.delete(kind);
  for (const kind of groups.arrivalProduction) groups.capture.delete(kind);

  const en = getLocale() === 'en';
  const label = en ? (army ? 'Selected army availability' : 'Land, naval and air availability') : army ? '選択中の軍の利用可否' : '陸海空の利用可否';
  const names = en ? ['Land', 'Naval', 'Air'] : ['陸上', '海上', '航空'];
  const unavailable = en ? 'Unavailable' : '利用なし';
  const categories = domains.map((domain, i) => ({
    domain,
    name: names[i]!,
    statuses: (Object.keys(groups) as Status[]).flatMap((status) => {
      const kinds = [...groups[status]].filter((kind) => {
        const category = unitCategory[kind];
        return (category === 'air' || category === 'sea' ? category : 'land') === domain;
      });
      return kinds.length ? [{ status, label: availabilityLabels[status][en ? 1 : 0], kinds }] : [];
    }),
  }));
  const summary = categories.map(
    ({ domain, name, statuses }) =>
      `<div data-unit-domain="${domain}"><dt>${name}</dt><dd>${statuses.length ? statuses.map(({ status, label }) => `<span data-availability="${status}">${label}</span>`).join(' · ') : unavailable}</dd></div>`,
  );
  const details = categories.flatMap(({ name, statuses }) =>
    statuses.map(({ label, kinds }) => `<div><dt>${name} · ${label}</dt><dd>${kinds.map((kind) => escapeHtml(unitNames[kind])).join(en ? ', ' : '、')}</dd></div>`),
  );
  return `<section class="briefing-availability" aria-label="${label}"><dl>${summary.join('')}</dl>${details.length ? `<details><summary>${en ? 'Unit types' : '兵種の内訳'}</summary><dl class="briefing-availability-details">${details.join('')}</dl></details>` : ''}</section>`;
}
