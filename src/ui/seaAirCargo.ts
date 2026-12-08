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
type CargoMode = CargoCommand['type'];
const text = (ja: string, en: string) => (getLocale() === 'en' ? en : ja);
const countSelection = (selected: number, available: number) => text(`選択 ${selected}／空き ${available}`, `Selected ${selected} / ${available} free`);

export function renderSeaAirCargo(state: GameState, transport: Unit, enabled: boolean, ownIds?: ReadonlySet<string>, prefix = 'classic'): string {
  if (!isSeaAirTransport(state, transport) || !isDeployedUnit(transport)) return '';
  const cargo = state.units.filter((unit) => unit.embarkedIn === transport.id && (!ownIds || ownIds.has(unit.id)));
  const capacity = transportCapacity(transport.kind, state.ruleVersion);
  const transportId = escapeHtml(transport.id);
  const ready = enabled && !transport.hasActed && transport.owner === state.activePlayer;
  const preview = ready ? knownCargoBoard(state, transport.owner) : state;
  const free = capacity - cargo.length;
  const loading = ready && !transport.hasMoved && free > 0;
  const candidates = loading ? state.units.filter((unit) => (!ownIds || ownIds.has(unit.id)) && embarkCargo(state, transport.id, [unit.id]).ok) : [];
  const { x, y } = transport.position;
  const destinations = [
    { x: x - 1, y },
    { x: x + 1, y },
    { x, y: y - 1 },
    { x, y: y + 1 },
  ];
  const aircraft = transport.kind === 'carrier';
  const stock = aircraft && usesFiniteSupplyRules(state) ? ` · ${text('物資', 'Stock')} ${supplyStock(transport)} / 300` : '';
  const id = `${prefix}-cargo-sheet`;
  const launch = aircraft ? text('発艦', 'Launch') : text('上陸', 'Land');
  const name = aircraft ? text('空母', 'Carrier') : text('輸送艦', 'Landing ship');
  const activity =
    !enabled || transport.owner !== state.activePlayer
      ? text('この手番は輸送命令を出せません。', 'Transport orders are unavailable this turn.')
      : transport.hasActed
        ? text(`${name}は行動済みです。`, `${name} has already acted.`)
        : '';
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
  const loadReason =
    activity ||
    (free === 0
      ? text('満載です。', 'The transport is full.')
      : transport.hasMoved
        ? text(`${name}は移動済みです。搭載は移動前に行います。`, `${name} has moved. Load cargo before moving.`)
        : text('隣接する搭載可能な部隊がありません。', 'There are no eligible adjacent units.'));
  const deployReason =
    cargo.length === 0
      ? text('搭載中の部隊がありません。', 'There are no units aboard.')
      : activity || text('展開できる隣接マスがありません。', 'No adjacent destination is available.');
  const panel = (action: CargoMode, title: string, rows: string, submit: string) => `<form hidden data-cargo-action="${action}" data-transport-id="${transportId}">
    <header><h2 tabindex="-1" id="${id}-${action}">${title}</h2>
    ${action === 'embarkCargo' ? `<p data-cargo-selected aria-live="polite">${countSelection(0, free)}</p>` : `<p>${text('搭載', 'Cargo')} ${cargo.length}/${capacity}${stock}</p>`}</header>
    <div class="cargo-rows">${rows}<p data-cargo-error role="status" hidden></p></div>
    <footer><button type="button" data-cargo-close class="save-action">${text('閉じる', 'Close')}</button><button type="submit" class="end-turn" disabled>${submit}</button></footer>
  </form>`;
  const loadRows = candidates.length
    ? `<div role="group" aria-label="${text('搭載する隣接部隊', 'Adjacent units to load')}">${candidates.map((unit) => `<label class="cargo-choice"><input type="checkbox" name="unitId" value="${escapeHtml(unit.id)}"> <span>${escapeHtml(unitNames[unit.kind])} (${unit.position!.x + 1}, ${unit.position!.y + 1})</span></label>`).join('')}</div>`
    : `<p>${loadReason}</p>`;
  const deployRows = `${cargo.length ? `<ul>${passengers}</ul>` : ''}${canDeploy ? '' : `<p>${deployReason}</p>`}`;
  return `<section class="sea-air-cargo"><strong>${text('搭載', 'Cargo')} ${cargo.length}/${capacity} · ${text('空き枠', 'Free slots')} ${free}</strong>
    <div class="cargo-entry-buttons">${enabled ? `<button type="button" class="save-action" data-cargo-open="embarkCargo" aria-haspopup="dialog" aria-controls="${id}">${text('搭載', 'Load')}</button>` : ''}
    ${enabled || cargo.length ? `<button type="button" class="save-action" data-cargo-open="deployCargo" aria-haspopup="dialog" aria-controls="${id}">${launch}</button>` : ''}</div>
    <dialog class="cargo-dialog" id="${id}" data-cargo-dialog data-cargo-slots="${free}">
    ${panel('embarkCargo', text(`${name}に搭載`, `Load ${name.toLowerCase()}`), loadRows, text('選択した部隊を搭載', 'Load selected units'))}
    ${panel('deployCargo', text(`${name}から${launch}`, aircraft ? 'Launch from carrier' : 'Land from landing ship'), deployRows, aircraft ? text('選択した機体を発艦', 'Launch selected aircraft') : text('選択した部隊を上陸', 'Land selected units'))}
    </dialog>
  </section>`;
}

type CargoSheetState = { mode: CargoMode; transportId: string; command?: CargoCommand; fromEntry: boolean; scroll: number };

export function readCargoSheet(root: ParentNode): CargoSheetState | undefined {
  const form = root.querySelector<HTMLFormElement>('[data-cargo-dialog][open] form:not([hidden])');
  const dialog = form?.closest('dialog');
  if (!form || !dialog) return;
  return {
    mode: form.dataset.cargoAction as CargoMode,
    transportId: form.dataset.transportId!,
    command: readSeaAirCargo(form),
    fromEntry: dialog.dataset.fromEntry === 'true',
    scroll: form.querySelector('.cargo-rows')?.scrollTop ?? 0,
  };
}

function syncCargoSelections(form: HTMLFormElement, free: number): void {
  const boxes = Array.from(form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  const selects = Array.from(form.querySelectorAll<HTMLSelectElement>('select'));
  const checked = boxes.filter((box) => box.checked).length;
  const destinations = selects.map((select) => select.value).filter(Boolean);
  const chosen = form.querySelector<HTMLElement>('[data-cargo-selected]');
  if (chosen) chosen.textContent = countSelection(checked, free);
  for (const box of boxes) box.disabled = !box.checked && checked >= free;
  for (const select of selects) for (const option of select.options) option.disabled = !!option.value && option.value !== select.value && destinations.includes(option.value);
  const confirm = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  confirm.disabled = form.dataset.cargoAction === 'embarkCargo' ? checked === 0 || checked > free : destinations.length === 0 || new Set(destinations).size !== destinations.length;
}

export function bindSeaAirCargo(root: HTMLElement, previous?: CargoSheetState): void {
  const dialog = root.querySelector<HTMLDialogElement>('[data-cargo-dialog]');
  if (!dialog) return;
  const entries = [...root.querySelectorAll<HTMLButtonElement>('[data-cargo-open]')];
  const forms = [...dialog.querySelectorAll<HTMLFormElement>('form')];
  const free = Number(dialog.dataset.cargoSlots);
  const open = (entry: HTMLButtonElement, fromEntry: boolean, state?: CargoSheetState) => {
    if (dialog.open) return;
    const form = forms.find((item) => item.dataset.cargoAction === entry.dataset.cargoOpen);
    if (!form || (state && form.dataset.transportId !== state.transportId)) return;
    const focus = fromEntry ? entry : state ? root.querySelector<HTMLElement>('.board .tile[tabindex="0"]') : document.activeElement;
    for (const item of forms) item.hidden = item !== form;
    form.reset();
    const error = form.querySelector<HTMLElement>('[data-cargo-error]')!;
    error.hidden = true;
    error.textContent = '';
    const saved = state?.command;
    if (saved?.type === 'embarkCargo') for (const box of form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) box.checked = saved.unitIds.includes(box.value);
    if (saved?.type === 'deployCargo')
      for (const select of form.querySelectorAll<HTMLSelectElement>('select')) {
        const destination = saved.deployments.find(({ unitId }) => unitId === select.name)?.destination;
        if (destination) select.value = `${destination.x},${destination.y}`;
      }
    syncCargoSelections(form, free);
    dialog.dataset.fromEntry = String(fromEntry);
    dialog.setAttribute('aria-labelledby', form.querySelector('h2')!.id);
    dialog.onclose = () => {
      if (focus instanceof HTMLElement && focus.isConnected) focus.focus({ preventScroll: true });
    };
    dialog.showModal();
    form.querySelector('h2')?.focus({ preventScroll: true });
    form.querySelector('.cargo-rows')!.scrollTop = state?.scroll ?? 0;
  };
  for (const entry of entries) entry.onclick = (event) => open(entry, event.isTrusted || document.activeElement === entry);
  for (const form of forms) form.onchange = () => syncCargoSelections(form, free);
  for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-cargo-close]')) button.onclick = () => dialog.close();
  dialog.onkeydown = (event) => {
    if (event.key === 'Escape') event.stopPropagation();
  };
  const entry = entries.find((item) => item.dataset.cargoOpen === previous?.mode);
  if (entry && previous) open(entry, previous.fromEntry, previous);
}

export function finishSeaAirCargo(form: HTMLFormElement): void {
  const dialog = form.closest('dialog');
  if (dialog) {
    dialog.onclose = null;
    dialog.close();
  }
  form.closest('.hud-panel[data-sheet="open"]')?.querySelector<HTMLButtonElement>('[data-hud-close]')?.click();
}

export function showCargoError(form: HTMLFormElement, error: string): void {
  const notice = form.querySelector<HTMLElement>('[data-cargo-error]');
  if (!notice) return;
  notice.textContent = error;
  notice.hidden = false;
}

export function cargoResultMessage(command: CargoCommand, before: readonly Pick<Unit, 'embarkedIn'>[], after: readonly Pick<Unit, 'embarkedIn'>[]): string {
  const aboard = (units: readonly Pick<Unit, 'embarkedIn'>[]) => units.filter((unit) => unit.embarkedIn === command.transportId).length;
  const change = aboard(after) - aboard(before);
  if (command.type === 'embarkCargo') return text(`${change}部隊を搭載しました。`, `Loaded ${change} units.`);
  if (change === 0) return text('展開先で未発見の敵に接触しました。部隊は搭載を維持します。', 'A hidden contact blocked deployment. The units remain aboard.');
  return text(`${-change}部隊を展開しました。`, `Deployed ${-change} units.`);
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
