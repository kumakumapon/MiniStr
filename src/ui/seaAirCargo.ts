import { deployCargo, embarkCargo, isSeaAirTransport, knownCargoBoard } from '../game/seaAirTransport';
import type { GameCommand } from '../game/session';
import { supplyStock } from '../game/supplyStock';
import { isDeployedUnit, usesFiniteSupplyRules, type GameState, type Unit } from '../game/types';
import { transportCapacity, unitStats } from '../game/units';
import { weaponAmmo, weaponsForUnit } from '../game/weapons';
import { unitNames } from './labels';
import { getLocale } from './locale';
import { escapeHtml } from './strings';

type CargoCommand = Extract<GameCommand, { type: 'embarkCargo' | 'deployCargo' }>;
const text = (ja: string, en: string) => (getLocale() === 'en' ? en : ja);

export function renderSeaAirCargo(state: GameState, transport: Unit, enabled: boolean, ownIds?: ReadonlySet<string>): string {
  if (!isSeaAirTransport(state, transport) || !isDeployedUnit(transport)) return '';
  const cargo = state.units.filter((unit) => unit.embarkedIn === transport.id && (!ownIds || ownIds.has(unit.id)));
  const capacity = transportCapacity(transport.kind, state.ruleVersion);
  const transportId = escapeHtml(transport.id);
  const ready = enabled && !transport.hasActed && transport.owner === state.activePlayer;
  const preview = ready ? knownCargoBoard(state, transport.owner) : state;
  const candidates = ready && cargo.length < capacity ? state.units.filter((unit) => (!ownIds || ownIds.has(unit.id)) && embarkCargo(state, transport.id, [unit.id]).ok) : [];
  const { x, y } = transport.position;
  const destinations = [
    { x: x - 1, y },
    { x: x + 1, y },
    { x, y: y - 1 },
    { x, y: y + 1 },
  ];
  const aircraft = transport.kind === 'carrier';
  const stock = aircraft && usesFiniteSupplyRules(state) ? ` · ${text('物資', 'Stock')} ${supplyStock(transport)} / 300` : '';
  let canDeploy = false;
  const passengers = cargo
    .map((unit, index) => {
      const ammo = weaponsForUnit(unit.kind, state)
        .map((weapon, slot) => `${weaponAmmo(unit, slot as 0 | 1)}/${weapon.ammo}`)
        .join(' · ');
      const choices = ready ? destinations.filter((destination) => deployCargo(preview, transport.id, [{ unitId: unit.id, destination }]).ok) : [];
      if (choices.length) canDeploy = true;
      return `<li><strong>${index + 1}. ${escapeHtml(unitNames[unit.kind])}</strong> · HP ${unit.hp} · ${text('燃料', 'Fuel')} ${unit.fuel ?? unitStats[unit.kind].fuel}/${unitStats[unit.kind].fuel}${ammo ? ` · ${text('弾薬', 'Ammo')} ${ammo}` : ''}
      ${choices.length ? `<label>${aircraft ? text('発艦先', 'Launch destination') : text('上陸先', 'Landing destination')} <select name="${escapeHtml(unit.id)}"><option value="">${text('搭載を維持', 'Keep aboard')}</option>${choices.map((p) => `<option value="${p.x},${p.y}">(${p.x + 1}, ${p.y + 1})</option>`).join('')}</select></label>` : ''}</li>`;
    })
    .join('');
  return `<section class="transport-card sea-air-cargo"><strong>${text('搭載', 'Cargo')} ${cargo.length}/${capacity} · ${text('空き枠', 'Free slots')} ${capacity - cargo.length}${stock}</strong>
    ${cargo.length ? `<form data-cargo-action="deployCargo" data-transport-id="${transportId}"><ul>${passengers}</ul>${canDeploy ? `<button type="submit" class="save-action">${aircraft ? text('選択した機体を発艦', 'Launch selected aircraft') : text('選択した部隊を上陸', 'Land selected units')}</button>` : ''}</form>` : ''}
    ${candidates.length ? `<form data-cargo-action="embarkCargo" data-transport-id="${transportId}"><fieldset><legend>${text('搭載する隣接部隊', 'Adjacent units to load')}</legend>${candidates.map((unit) => `<label><input type="checkbox" name="unitId" value="${escapeHtml(unit.id)}"> ${escapeHtml(unitNames[unit.kind])} (${unit.position!.x + 1}, ${unit.position!.y + 1})</label>`).join('')}<button type="submit" class="save-action">${text('選択した部隊を搭載', 'Load selected units')}</button></fieldset></form>` : ''}
  </section>`;
}

export function readSeaAirCargo(form: HTMLFormElement): CargoCommand | undefined {
  const transportId = form.dataset.transportId;
  if (!transportId) return;
  const data = new FormData(form);
  if (form.dataset.cargoAction === 'embarkCargo') {
    const unitIds = data.getAll('unitId').filter((id): id is string => typeof id === 'string');
    return unitIds.length ? { type: 'embarkCargo', transportId, unitIds } : undefined;
  }
  if (form.dataset.cargoAction !== 'deployCargo') return;
  const deployments = [...data.entries()].flatMap(([unitId, value]) => {
    const cell = typeof value === 'string' ? /^(\d+),(\d+)$/.exec(value) : null;
    return cell ? [{ unitId, destination: { x: Number(cell[1]), y: Number(cell[2]) } }] : [];
  });
  return deployments.length ? { type: 'deployCargo', transportId, deployments } : undefined;
}
