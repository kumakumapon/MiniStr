import type { Position } from '../game/types';
import { positionKey, samePosition } from '../game/terrain';
import { openContextSheet } from './contextPanel';
import { isTouchBoardClick } from './boardInput';
import { getLocale } from './locale';
import { escapeHtml } from './strings';

const text = (ja: string, en: string) => (getLocale() === 'en' ? en : ja);
type Range = { min: number; max: number };
type Action = { label: string; run(): void };
export interface UnitMenuAttack {
  weapon: string;
  damage: Range;
  counter?: Range;
  run(): void;
}
export interface UnitMenuTarget {
  position: Position;
  label: string;
  weapons: readonly UnitMenuAttack[];
}
export interface UnitMenuModel {
  id: string;
  name: string;
  position: Position;
  targets: readonly UnitMenuTarget[];
  capture?: Action & { progress: string };
  wait(): void;
  cargo?: readonly Action[];
  other: readonly Action[];
}

type Stage = 'actions' | 'target' | 'forecast';
type Layout = Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom'>;
const margin = 8;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const range = ({ min, max }: Range) => (min === max ? String(min) : `${min}–${max}`);
const button = (action: string, label: string, className = '') => `<button type="button" data-unit-order="${action}" class="${className}">${escapeHtml(label)}</button>`;
const tileSelector = ({ x, y }: Position) => `button.tile[data-x="${x}"][data-y="${y}"]`;

/** Prefer the side of the tile, then fit the menu to the visible board or screen. */
export function placeUnitMenu(anchor: Layout, board: Layout, menu: { width: number; height: number }, width: number, height: number): Position {
  const boardLeft = Math.max(margin, board.left + margin),
    boardRight = Math.min(width - margin, board.right - margin),
    boardTop = Math.max(margin, board.top + margin),
    boardBottom = Math.min(height - margin, board.bottom - margin);
  const left = boardRight - boardLeft >= menu.width ? boardLeft : margin;
  const right = boardRight - boardLeft >= menu.width ? boardRight : width - margin;
  const top = boardBottom - boardTop >= menu.height ? boardTop : margin;
  const bottom = boardBottom - boardTop >= menu.height ? boardBottom : height - margin;
  const beside = anchor.right + margin <= right - menu.width ? anchor.right + margin : anchor.left - margin - menu.width;
  const x = clamp(beside, left, right - menu.width);
  const overlapsTile = x < anchor.right && x + menu.width > anchor.left;
  const y =
    overlapsTile && anchor.bottom + margin <= bottom - menu.height
      ? anchor.bottom + margin
      : overlapsTile && anchor.top - margin - menu.height >= top
        ? anchor.top - margin - menu.height
        : anchor.top;
  return { x, y: clamp(y, top, bottom - menu.height) };
}

/** Delegate to a legal action already exposed by the existing unit or transport controls. */
export function unitHudActions(root: ParentNode, selector: string, open?: (control: HTMLElement) => void): Action[] {
  return [...root.querySelectorAll<HTMLElement>(selector)].map((control) => ({
    label: (control.textContent ?? '').trim(),
    run: () => (open ? open(control) : control.click()),
  }));
}

function revealControl(control: HTMLElement): void {
  const panel = control.closest<HTMLElement>('.hud-panel');
  const section = control.closest<HTMLElement>('[data-hud-section]')?.dataset.hudSection;
  if (section) panel?.querySelector<HTMLButtonElement>(`[data-hud-page="${section}"]`)?.click();
  openContextSheet(panel ?? null);
  const field = control.closest('form')?.querySelector<HTMLElement>('select, input[type="checkbox"]') ?? control;
  field.focus({ preventScroll: true });
  field.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

export function unitTransportActions(root: ParentNode): Action[] {
  return [
    ...(
      [
        ['.embark', '搭載', 'Embark'],
        ['.disembark', '降車', 'Disembark'],
      ] as const
    ).flatMap(([selector, ja, en]) => {
      const control = root.querySelector<HTMLElement>(`${selector}:enabled`);
      return control ? [{ label: text(ja, en), run: () => revealControl(control) }] : [];
    }),
  ];
}

export function unitCargoActions(root: ParentNode): Action[] {
  return ['embarkCargo', 'deployCargo'].flatMap((mode) => {
    const selector = `[data-cargo-open="${mode}"]`;
    const entry = root.querySelector<HTMLButtonElement>(selector);
    return entry ? [{ label: entry.textContent!.trim(), run: () => root.querySelector<HTMLButtonElement>(selector)?.click() }] : [];
  });
}

export function captureActionCopy(property: string, before: number, after: number) {
  const points = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return {
    label: text('占領', 'Capture'),
    progress: text(`${property} · 占領値 ${points(before)} → ${points(after)}`, `${property} · Capture points ${points(before)} → ${points(after)}`),
  };
}

export function captureResultCopy(property: string, complete: boolean, remaining: number): string {
  return complete
    ? text(`${property}の占領が完了しました。`, `${property} captured.`)
    : text(`拠点の占領を進めました。残り ${remaining.toFixed(1).replace(/\.0$/, '')}。`, `Capture progressed. ${remaining.toFixed(1).replace(/\.0$/, '')} points remaining.`);
}

/** The panel owns selection and focus only. Commands go through the current match handlers. */
export class UnitActionMenu {
  private id?: string;
  private model?: UnitMenuModel;
  private stage: Stage = 'actions';
  private target?: Position;
  private weapon = 0;
  private panel?: HTMLElement;
  private markup = '';
  private listeners?: AbortController;
  private marked = new Set<HTMLButtonElement>();
  private focusPending = false;
  private frame?: number;

  constructor(
    private root: HTMLElement,
    private viewport: string,
    private onFocusTile: (position: Position) => void,
  ) {}

  get unitId(): string | undefined {
    return this.id;
  }

  get visible(): boolean {
    return !!this.panel?.isConnected;
  }

  get ownsFocus(): boolean {
    return !!this.panel?.contains(document.activeElement);
  }

  open(id: string, attackTarget?: Position): void {
    this.id = id;
    this.stage = attackTarget ? 'forecast' : 'actions';
    this.target = attackTarget;
    this.weapon = 0;
    this.focusPending = true;
  }

  close(restoreFocus = false): void {
    const model = this.model;
    this.id = undefined;
    this.model = undefined;
    this.hide();
    if (restoreFocus && model) this.onFocusTile(model.position);
  }

  update(model?: UnitMenuModel, scene = false): void {
    if (!this.id) return;
    if (!model || model.id !== this.id) {
      this.close();
      return;
    }
    this.model = model;
    if (scene) {
      this.hide();
      return;
    }
    this.paint();
  }

  suspend(): void {
    this.hide();
  }

  private get selectedTarget(): UnitMenuTarget | undefined {
    return this.model?.targets.find((target) => this.target && samePosition(target.position, this.target));
  }

  private hide(): void {
    this.panel?.remove();
    this.panel = undefined;
    this.markup = '';
    this.listeners?.abort();
    this.listeners = undefined;
    if (this.frame !== undefined) window.cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.markTargets();
  }

  private markTargets(): void {
    this.marked.forEach((tile) => tile.classList.remove('unit-menu-target'));
    this.marked.clear();
    if (!this.visible || this.stage === 'actions') return;
    for (const { position } of this.model!.targets) {
      const tile = this.root.querySelector<HTMLButtonElement>(`${this.viewport} ${tileSelector(position)}`);
      if (!tile) continue;
      tile.classList.add('unit-menu-target');
      this.marked.add(tile);
    }
  }

  private createPanel(): HTMLElement {
    const panel = document.createElement('section');
    panel.id = 'unit-action-menu';
    panel.className = 'unit-action-menu';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'unit-action-title');
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    panel.addEventListener('click', this.click, { signal });
    panel.addEventListener('change', this.change, { signal });
    panel.addEventListener('toggle', this.schedulePosition, { signal, capture: true });
    document.addEventListener('click', this.outside, { signal, capture: true });
    document.addEventListener('keydown', this.key, { signal, capture: true });
    document.addEventListener('scroll', this.schedulePosition, { signal, passive: true, capture: true });
    window.addEventListener('resize', this.schedulePosition, { signal });
    return panel;
  }

  private paint(): void {
    const model = this.model!;
    const target = this.selectedTarget;
    if (this.stage === 'forecast' && !target) this.stage = 'target';
    if (this.stage === 'target' && !model.targets.length) this.stage = 'actions';
    const panel = (this.panel ??= this.createPanel());
    if (!panel.isConnected) this.root.append(panel);
    panel.dataset.stage = this.stage;
    const otherOpen = panel.querySelector<HTMLDetailsElement>('details')?.open ?? false;
    const caption = this.stage === 'target' ? text('攻撃対象を選択', 'Choose an attack target') : text('次の行動', 'Next action');
    const back = button('back', text('戻る', 'Back'));
    const close = button('close', text('閉じる', 'Close'));
    let contents = '';
    if (this.stage === 'actions') {
      const waitOnly = !model.targets.length && !model.capture && !model.other.length && !model.cargo?.length;
      contents = `<div class="unit-menu-primary">${model.targets.length ? button('target', text('攻撃', 'Attack')) : ''}${model.capture ? button('capture', model.capture.label) : ''}${model.cargo?.map(({ label }, index) => button(`cargo-${index}`, label)).join('') ?? ''}${button('wait', text('待機', 'Wait'))}</div>
        ${model.capture ? `<p id="unit-capture-projection">${escapeHtml(model.capture.progress)}</p>` : ''}
        <p>${waitOnly ? text('この部隊は待機できます。', 'This unit can wait.') + ' ' : ''}${text('待機でこの部隊の行動を終了します。', 'Wait ends this unit’s action.')}</p>
        ${model.other.length ? `<details ${otherOpen ? 'open' : ''}><summary>${text('その他', 'Other actions')}</summary><div class="unit-menu-other">${model.other.map(({ label }, i) => button(`other-${i}`, label)).join('')}</div></details>` : ''}`;
    } else if (this.stage === 'forecast') {
      const weapons = target!.weapons;
      this.weapon = Math.min(this.weapon, weapons.length - 1);
      const forecast = weapons[this.weapon]!;
      contents = `<p class="unit-menu-defender">${escapeHtml(target!.label)}</p>
        ${weapons.length > 1 ? `<label>${text('攻撃武器', 'Attack weapon')}<select id="unit-menu-weapon">${weapons.map((item, i) => `<option value="${i}" ${i === this.weapon ? 'selected' : ''}>${escapeHtml(item.weapon)}</option>`).join('')}</select></label>` : `<p>${escapeHtml(forecast.weapon)}</p>`}
        <dl class="unit-menu-forecast"><div><dt>${text('予測ダメージ', 'Predicted damage')}</dt><dd>${range(forecast.damage)}</dd></div><div><dt>${text('反撃ダメージ', 'Counter damage')}</dt><dd>${forecast.counter ? range(forecast.counter) : text('なし', 'None')}</dd></div></dl>
        ${button('confirm', text('攻撃する', 'Confirm attack'), 'unit-menu-confirm')}`;
    }
    const html = `<header><div><h2 id="unit-action-title">${caption}</h2>${this.stage === 'actions' ? `<p>${escapeHtml(model.name)}</p>` : ''}</div>${this.stage === 'actions' ? close : back}</header>${contents}`;
    if (this.markup !== html) {
      const focused = panel.contains(document.activeElement) ? (document.activeElement as HTMLElement) : undefined;
      const focusAction = focused?.dataset.unitOrder;
      panel.innerHTML = html;
      this.markup = html;
      if (focused?.id === 'unit-menu-weapon') panel.querySelector<HTMLSelectElement>('#unit-menu-weapon')?.focus({ preventScroll: true });
      else if (focusAction) panel.querySelector<HTMLElement>(`[data-unit-order="${focusAction}"]`)?.focus({ preventScroll: true });
    }
    this.markTargets();
    this.position();
    if (!this.focusPending) return;
    this.focusPending = false;
    if (this.stage === 'target') {
      const first = model.targets[0]?.position;
      const tile = first && this.root.querySelector<HTMLButtonElement>(`${this.viewport} ${tileSelector(first)}`);
      tile?.focus({ preventScroll: true });
      tile?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    } else panel.querySelector<HTMLElement>('.unit-menu-primary button, #unit-menu-weapon, .unit-menu-confirm')?.focus({ preventScroll: true });
  }

  private position(): void {
    const panel = this.panel,
      model = this.model;
    if (!panel?.isConnected || !model) return;
    const viewport = this.root.querySelector<HTMLElement>(this.viewport);
    const tile = viewport?.querySelector<HTMLElement>(tileSelector(model.position));
    if (!tile || !viewport) return;
    const { innerWidth: width, innerHeight: height } = window;
    const mobile = width <= 900 || height <= 500;
    panel.dataset.placement = mobile ? 'bottom' : 'tile';
    const bar = this.root.querySelector<HTMLElement>('.mobile-action-bar')?.getBoundingClientRect();
    if (mobile) {
      const gap = bar?.height ? height - bar.top + margin : margin;
      panel.style.bottom = `${gap}px`;
      panel.style.left = '';
      panel.style.top = '';
      return;
    }
    panel.style.bottom = '';
    const at = tile.getBoundingClientRect(),
      board = viewport.getBoundingClientRect();
    const visibleTile = {
      top: clamp(at.top, Math.max(board.top, margin), Math.min(board.bottom, height - margin)),
      bottom: clamp(at.bottom, Math.max(board.top, margin), Math.min(board.bottom, height - margin)),
      left: clamp(at.left, Math.max(board.left, margin), Math.min(board.right, width - margin)),
      right: clamp(at.right, Math.max(board.left, margin), Math.min(board.right, width - margin)),
    };
    const placed = placeUnitMenu(visibleTile, board, { width: panel.offsetWidth, height: panel.offsetHeight }, width, height);
    panel.style.left = `${placed.x}px`;
    panel.style.top = `${placed.y}px`;
  }

  private schedulePosition = (): void => {
    if (this.frame !== undefined) return;
    this.frame = window.requestAnimationFrame(() => {
      this.frame = undefined;
      this.position();
    });
  };

  private chooseTile(tile: HTMLElement, touch = false): void {
    if ((this.stage === 'actions' && !touch) || this.stage === 'forecast') {
      this.close(true);
      return;
    }
    const chosen = this.model!.targets.find(({ position }) => positionKey(position) === `${tile.dataset.x},${tile.dataset.y}`);
    if (!chosen) {
      if (this.stage === 'actions') this.close(true);
      return;
    }
    this.target = chosen.position;
    this.weapon = 0;
    this.show('forecast');
  }

  private show(stage: Stage): void {
    this.stage = stage;
    this.focusPending = true;
    this.paint();
  }

  private back(): void {
    if (this.stage === 'forecast') this.show('target');
    else if (this.stage === 'target') this.show('actions');
    else this.close(true);
  }

  private run(action?: () => void): void {
    if (!action) return;
    this.close(true);
    action();
  }

  private click = (event: MouseEvent): void => {
    const action = (event.target as Element).closest<HTMLButtonElement>('[data-unit-order]')?.dataset.unitOrder;
    const model = this.model!;
    if (action === 'close') this.close(true);
    else if (action === 'back') this.back();
    else if (action === 'target') this.show('target');
    else if (action === 'wait') this.run(model.wait);
    else if (action === 'capture') this.run(model.capture?.run);
    else if (action === 'confirm') this.run(this.selectedTarget?.weapons[this.weapon]?.run);
    else if (action?.startsWith('cargo-')) this.run(model.cargo?.[Number(action.slice(6))]?.run);
    else if (action?.startsWith('other-')) this.run(model.other[Number(action.slice(6))]?.run);
  };

  private change = (event: Event): void => {
    const select = event.target as HTMLSelectElement;
    if (select.id !== 'unit-menu-weapon') return;
    this.weapon = select.selectedIndex;
    this.paint();
  };

  private boardTile(target: EventTarget | null): HTMLElement | undefined {
    const tile = target instanceof Element ? target.closest<HTMLButtonElement>('button.tile') : null;
    return tile && this.root.querySelector(this.viewport)?.contains(tile) ? tile : undefined;
  }

  private outside = (event: MouseEvent): void => {
    if (!this.visible) {
      this.close();
      return;
    }
    if (!(event.target instanceof Element) || this.panel?.contains(event.target)) return;
    const tile = this.boardTile(event.target);
    if (tile) {
      if (this.stage === 'actions' && tile.classList.contains('embark-target')) {
        this.close();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.chooseTile(tile, isTouchBoardClick(event));
    } else {
      // Explicit buttons and inputs in the existing HUD still perform their own actions.
      this.close(!event.target.closest('button, input, select, textarea, label, summary, a, [tabindex]'));
    }
  };

  private key = (event: KeyboardEvent): void => {
    if (!this.visible) {
      this.close();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.back();
      return;
    }
    const tile = this.boardTile(event.target);
    if (tile && (event.key === 'Enter' || event.key === ' ')) {
      if (this.stage === 'actions' && tile.classList.contains('embark-target')) {
        this.close();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.chooseTile(tile);
    }
  };
}
