import { tools, layoutKey, layoutKeys, layouts, readLayout, type Tool } from '../game/assistLayout';
import { BatchWait, type ReadyUnit } from './batchWait';
import { featureLoadError } from './locale';
import { ArmyOrganizer } from './armyOrganizerView';
import type { OrganizerSource } from './armyOrganizer';
import type { Position } from '../game/types';
import type { StorageLike } from '../game/session';
import { simulateAttack, type MoveForecast, type Opportunities } from './moveForecast';
import type { TurnReport } from './turnReport';
import { MiniMapView } from './miniMapView';
import { multiMiniMap, type MiniMapSource } from './miniMap';
import { MatchPlans } from './matchPlans';
import { PlanEditor } from './fieldPlanView';
import type { PlanningSource } from './fieldPlan';
import { escapeHtml } from './escapeHtml';

export function opportunityText(counts: Opportunities, en: boolean): string {
  const { capture, attack, supply, produce } = counts;
  return en
    ? `Capture ${capture} · Attack ${attack} · Auto-supply ${supply} · Production sites ${produce}`
    : `占領 ${capture}・攻撃 ${attack}・自動補給 ${supply}・生産可能施設 ${produce}`;
}

interface AssistView {
  plansChanged?: () => void;
  root: HTMLElement;
  board: HTMLElement;
  viewport: HTMLElement;
  storage: StorageLike;
  en: boolean;
  label: string;
  report: TurnReport;
  key: object;
  selection?: string;
  auto?: boolean;
  locked?: boolean;
  readonly?: boolean;
  planning?: PlanningSource;
  miniMap?: MiniMapSource;
  commander?: () => void;
  organizer?: OrganizerSource;
  zoom?: { value: number; restore: (level: number) => void };
  preview?: { moves: Position[]; inspect: (p: Position) => MoveForecast | undefined; commit?: (p: Position) => void };
  batchWait?: (ids: string[]) => void;
  nav?: { units: ReadyUnit[]; select: (id: string) => void; next: () => void };
}
type Panel = 'report' | 'units' | 'settings' | 'preview' | 'plan' | 'organizer' | 'groups';
const storageKey = 'ministr.turnAssist';
const chanceText = (p: number) => (p > 0 && p < 0.001 ? '&lt;0.1' : p < 1 && p > 0.999 ? '&gt;99.9' : Math.round(p * 1000) / 10) + '%';
const coord = (p: Position) => `(${p.x + 1}, ${p.y + 1})`;
const same = (a: Position, b: Position) => a.x === b.x && a.y === b.y;
const asPosition = (target: EventTarget | null) => {
  const tile = target instanceof Element ? target.closest<HTMLElement>('[data-x][data-y]') : null;
  return tile ? { x: Number(tile.dataset.x), y: Number(tile.dataset.y) } : undefined;
};
function preferences(storage: StorageLike) {
  let value: string | null = null;
  try {
    value = storage.getItem(storageKey);
  } catch {
    /* Storage is optional. */
  }
  const [show, confirm] = value?.split('/') ?? [];
  return { show: show === 'always' || show === 'manual' ? show : 'important', confirm: confirm === 'yes' };
}

/** Both match screens keep their own command paths. Only explicit confirmation calls commit. */
export class TurnAssist {
  private view?: AssistView;
  private host?: HTMLElement;
  private events?: AbortController;
  private panel?: Panel;
  private batch?: BatchWait;
  readonly organizer = new ArmyOrganizer();
  private readonly planner = new PlanEditor();
  readonly plans = new MatchPlans(this.planner, this.organizer);
  private readonly overview = new MiniMapView();
  readonly multiMiniMap = multiMiniMap;
  private compact = false;
  private order: Tool[] = [...tools];
  private hidden = new Set<Tool>();
  private profile: keyof typeof layoutKeys = 'wide';
  private applyLayout(raw: string | null) {
    const layout = readLayout(raw) ?? readLayout(layouts.reset)!;
    this.compact = layout.compact;
    this.order = layout.order;
    this.hidden = layout.hidden;
  }
  private saveLayout() {
    try {
      this.view!.storage.setItem(layoutKeys[this.profile], [this.compact ? '1' : '0', ...this.order.map((k) => (this.hidden.has(k) ? '-' : '') + k)].join('/'));
    } catch {
      const status = this.host?.querySelector('[role="status"]');
      if (status) status.textContent = this.view?.en ? 'For this match only.' : 'この対局だけに適用します。';
    }
  }
  private expanded = false;
  private candidate?: Position;
  private range?: number;
  private salvo?: number;
  private jump?: { index: number; left: number; top: number; x: number; y: number; zoom?: number; scroll: number };
  private prefs?: ReturnType<typeof preferences>;
  private highlighted: HTMLElement[] = [];
  private forecasts = new Map<Position, MoveForecast | undefined>();
  constructor(private mode: 'classic' | 'four') {
    this.planner.nickname = (id) => this.organizer.nickname(id);
  }

  get isPreviewing(): boolean {
    return this.panel === 'preview';
  }

  get isPlanning(): boolean {
    return this.panel === 'plan' || !!this.batch;
  }

  private clearMarks() {
    for (const tile of this.highlighted) tile.classList.remove('assist-range', 'assist-focus', 'assist-choice');
    this.highlighted = [];
  }
  private tile(p: Position) {
    return this.view?.board.querySelector<HTMLElement>(`[data-x="${p.x}"][data-y="${p.y}"]`);
  }
  private mark(p: Position, name: string) {
    const tile = this.tile(p);
    if (tile) {
      tile.classList.add(name);
      this.highlighted.push(tile);
    }
  }
  private reset() {
    this.batch = undefined;
    this.organizer.cancelGroup();
    this.planner.leave();
    this.panel = undefined;
    this.candidate = undefined;
    this.range = undefined;
    this.salvo = undefined;
    this.jump = undefined;
    this.expanded = false;
    this.forecasts.clear();
    this.clearMarks();
  }
  clear() {
    this.events?.abort();
    this.reset();
    this.organizer.bind(undefined, false);
    this.planner.detach();
    this.overview.clear();
    this.host?.removeAttribute('data-minimap');
    this.host?.removeAttribute('data-planning');
    this.host?.removeAttribute('data-assisted-move');
    this.host?.replaceChildren();
    this.host = undefined;
    this.view = undefined;
  }

  update(view: AssistView) {
    const host = view.root.querySelector<HTMLElement>(`#${this.mode}-assist`);
    if (!host) {
      this.clear();
      return;
    }
    const prev = this.view;
    const changed =
      prev?.key !== view.key ||
      prev.label !== view.label ||
      prev.selection !== view.selection ||
      prev.readonly !== view.readonly ||
      prev.en !== view.en ||
      prev.locked !== view.locked ||
      prev.planning?.match !== view.planning?.match ||
      prev.planning?.army !== view.planning?.army;
    if (!view.miniMap || prev?.miniMap?.viewer !== view.miniMap.viewer) this.overview.clear();
    if (!prev) this.prefs = preferences(view.storage);
    const phone = window.matchMedia?.('(max-width: 760px)');
    const loadLayout = () => {
      this.profile = phone?.matches ? 'phone' : 'wide';
      let raw = null;
      try {
        raw = view.storage.getItem(layoutKeys[this.profile]) ?? view.storage.getItem(layoutKey);
      } catch {
        /* use defaults */
      }
      this.applyLayout(raw);
    };
    if (!prev || this.profile !== (phone?.matches ? 'phone' : 'wide')) loadLayout();
    if (changed || (this.batch && !view.batchWait)) {
      this.reset();
      if (view.auto && !view.readonly && (this.prefs?.show === 'always' || (this.prefs?.show === 'important' && view.report.items.some((i) => i.important)))) this.panel = 'report';
      else if (!view.locked && view.preview?.moves.length && (this.prefs?.confirm || view.readonly)) this.panel = 'preview';
    }
    if (this.isPreviewing && (!view.preview?.moves.length || view.locked)) this.reset();
    this.planner.bind(view.readonly || view.locked ? undefined : view.planning, view.selection);
    this.organizer.bind(view.readonly || view.locked ? undefined : view.organizer, view.en);
    this.view = view;
    this.host = host;
    host.className = 'turn-assist';
    this.events?.abort();
    this.events = new AbortController();
    const { signal } = this.events;
    const wide = window.matchMedia?.('(min-width: 1080px) and (min-height: 720px)');
    const anchor = view.viewport.closest('.battlefield-stage') ?? view.viewport;
    const place = () => {
      const tabs = wide?.matches && view.root.querySelector('.hud-panel .hud-tabs');
      if (tabs) {
        if (tabs.previousElementSibling !== host) tabs.before(host);
      } else if (anchor.nextElementSibling !== host) anchor.after(host);
    };
    place();
    phone?.addEventListener?.(
      'change',
      () => {
        loadLayout();
        this.draw();
      },
      { signal },
    );
    wide?.addEventListener?.('change', place, { signal });
    host.addEventListener('click', this.click, { signal });
    host.addEventListener('change', this.change, { signal });
    host.addEventListener(
      'input',
      (e) => {
        if (e.target instanceof HTMLInputElement && e.target.matches('[data-goal-title]')) this.planner.inputGoal(e.target.value);
        if (e.target instanceof HTMLInputElement && e.target.matches('[data-group-name],[data-group-member]')) this.organizer.editGroup(host, e.target);
      },
      { signal },
    );
    view.root.addEventListener('keydown', this.escape, { signal, capture: true });
    if (view.planning && !view.readonly && !view.locked) {
      // Document-level action menus see tile clicks before the board does.
      // Intercept orders one level earlier, leaving drag, scroll and zoom intact.
      for (const name of ['click', 'change', 'submit']) window.addEventListener(name, this.planOrder, { signal, capture: true });
      window.addEventListener('keydown', this.planKey, { signal, capture: true });
    }
    if (view.preview && !view.locked) {
      view.board.addEventListener('pointerover', this.hover, { signal });
      view.board.addEventListener('pointerleave', this.hideHint, { signal });
      view.board.addEventListener('focusin', this.hover, { signal });
      view.board.addEventListener('focusout', this.hideHint, { signal });
      if (view.readonly) view.board.addEventListener('click', this.readonlyClick, { signal, capture: true });
    }
    this.draw();
    // Keyboard navigation may retain the already-focused tile across a redraw.
    if (view.board.contains(document.activeElement)) this.hint(document.activeElement);
  }

  private move(p: Position) {
    return this.view?.preview?.moves.find((m) => same(p, m));
  }
  private inspect(p: Position) {
    const cached = [...this.forecasts.keys()].find((m) => same(p, m));
    if (cached) return this.forecasts.get(cached);
    const result = this.view?.preview?.inspect(p);
    this.forecasts.set(p, result);
    return result;
  }
  private isZoom(target: Element) {
    return target.closest('#board-zoom-in,#board-zoom-out,#four-zoom-in,#four-zoom-out,#four-fit');
  }

  private planOrder = (e: Event) => {
    const target = e.target,
      v = this.view;
    if (!this.isPlanning || !v || !(target instanceof Element) || !v.root.contains(target) || this.host?.contains(target) || this.isZoom(target)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const p = e.type === 'click' && v.board.contains(target) && asPosition(target);
    if (p) this.intercept(p);
  };

  private planKey = (e: KeyboardEvent) => {
    const v = this.view,
      target = e.target;
    if (!this.isPlanning || !v || !(target instanceof Element)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.cancel();
      return;
    }
    if (target.matches('input,select,textarea')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (this.batch) this.batch.allTiles();
      else {
        this.planner.choose('undo');
        v.plansChanged?.();
      }
      this.draw();
      return;
    }
    if (e.key.toLowerCase() === 'n') {
      e.stopImmediatePropagation();
      return;
    }
    if (!v.root.contains(target) || this.host?.contains(target) || this.isZoom(target)) return;
    const p = v.board.contains(target) && asPosition(target);
    if (p && e.key.startsWith('Arrow')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const x = p.x + Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
      const y = p.y + Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
      this.tile({ x, y })?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (p && !e.repeat) this.intercept(p);
    }
  };

  intercept(p: Position): boolean {
    if (this.isPlanning && this.view) {
      if (this.batch) this.batch.tap(p);
      else {
        this.planner.tap(p, this.view.en);
        this.view.plansChanged?.();
      }
      this.draw();
      this.showTile(p);
      return true;
    }
    if (!this.isPreviewing) return false;
    const move = this.move(p);
    if (!move) return false;
    this.candidate = move;
    this.range = undefined;
    this.salvo = undefined;
    this.draw();
    this.showTile(move);
    return true;
  }
  private showTile(p: Position) {
    const tile = this.tile(p);
    const detail = this.host?.querySelector('.assist-detail');
    if (!tile || !this.view || !detail) return;
    if (!detail.closest('.hud-panel')) detail.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    const top = this.view.root.querySelector('.hud-status')?.getBoundingClientRect().bottom ?? 0;
    const { viewport } = this.view;
    const limit = Math.max(top, viewport.getBoundingClientRect().top) + 5;
    const rect = tile.getBoundingClientRect();
    if (rect.top < limit) {
      viewport.scrollTop -= limit - rect.top;
      const gap = tile.getBoundingClientRect().top - top;
      if (gap < 0) window.scrollBy({ top: gap - 6, behavior: 'instant' });
    }
    tile.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  private readonlyClick = (e: MouseEvent) => {
    const p = asPosition(e.target);
    if (p && this.intercept(p)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  private hideHint = () => {
    this.host?.querySelector('.assist-hint')?.replaceChildren();
  };
  private hover = (e: Event) => {
    if ('pointerType' in e && e.pointerType === 'touch') return;
    this.hint(e.target);
  };
  private hint(target: EventTarget | null) {
    if (this.panel && (!this.isPreviewing || this.candidate)) return;
    const p = asPosition(target);
    const move = p && this.move(p);
    const hint = this.host?.querySelector<HTMLElement>('.assist-hint');
    if (!hint) return;
    if (!move) {
      this.hideHint();
      return;
    }
    hint.innerHTML = this.forecast(move, false);
  }
  private escape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented && !(event.target instanceof Element && event.target.closest('dialog,[role="dialog"]')) && this.cancel()) {
      event.stopPropagation();
      event.preventDefault();
    }
  };
  cancel(): boolean {
    if (!this.panel && this.overview.open) {
      this.overview.open = false;
      this.draw();
      this.focus('map');
      return true;
    }
    if (!this.panel) return false;
    if (this.jump) {
      this.back();
      return true;
    }
    const focus = this.panel;
    this.reset();
    this.draw();
    this.focus(focus);
    return true;
  }
  private focus(action: string) {
    this.host?.querySelector<HTMLElement>(`[data-assist="${action}"]`)?.focus({ preventScroll: true });
  }
  private locate(index: number) {
    const v = this.view;
    const p = v?.report.items[index]?.position;
    if (!v || !p || v.locked) return;
    this.jump ??= {
      index,
      left: v.viewport.scrollLeft,
      top: v.viewport.scrollTop,
      x: window.scrollX,
      y: window.scrollY,
      zoom: v.zoom?.value,
      scroll: this.host?.querySelector('.assist-list')?.scrollTop ?? 0,
    };
    this.jump.index = index;
    this.draw();
    this.focus('back');
    this.showTile(p);
  }
  private back() {
    const pos = this.jump;
    if (!pos || !this.view) return;
    this.jump = undefined;
    const zoom = this.view.zoom;
    if (zoom && pos.zoom !== undefined && zoom.value !== pos.zoom) zoom.restore(pos.zoom);
    this.draw();
    const list = this.host?.querySelector('.assist-list');
    if (list) list.scrollTop = pos.scroll;
    this.view.viewport.scrollLeft = pos.left;
    this.view.viewport.scrollTop = pos.top;
    this.focus('jump-' + pos.index);
    window.scrollTo({ left: pos.x, top: pos.y, behavior: 'instant' });
  }
  private change = (e: Event) => {
    if (!(e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) || !this.view || !this.prefs) return;
    const input = e.target;
    if (this.batch && input.matches('[data-batch-kind]')) {
      this.batch.filter(input.value);
      this.draw();
      this.host?.querySelector<HTMLElement>('[data-batch-kind]')?.focus({ preventScroll: true });
      return;
    }
    if (input.matches('[data-march-unit]') && this.isPlanning) {
      this.planner.choose('march-unit-' + input.value);
      this.draw();
      this.host?.querySelector<HTMLElement>('[data-march-unit]')?.focus({ preventScroll: true });
      if (this.planner.planTarget) this.showTile(this.planner.planTarget);
      return;
    }
    if (input.matches('[data-group-name],[data-group-member],[data-goal-title],[data-unit-name]')) return;
    if (input instanceof HTMLSelectElement && input.dataset.roster) {
      this.organizer.change(input);
      if (input.dataset.roster === 'site' || input.dataset.roster === 'naming') {
        this.draw();
        this.host?.querySelector<HTMLSelectElement>('[data-roster=' + input.dataset.roster + ']')?.focus({ preventScroll: true });
      }
      return;
    }
    if (input.dataset.assist === 'destination') {
      const p = this.view.preview?.moves[Number(input.value)];
      if (p) {
        this.intercept(p);
        this.focus('destination');
      }
      return;
    }
    if (input instanceof HTMLInputElement) this.prefs.confirm = input.checked;
    else this.prefs.show = input.value;
    try {
      this.view.storage.setItem(storageKey, this.prefs.show + '/' + (this.prefs.confirm ? 'yes' : 'no'));
    } catch {
      const status = this.host?.querySelector('[role="status"]');
      if (status) status.textContent = this.view.en ? 'For this match only.' : 'この対局だけに適用します。';
    }
  };
  private click = (e: MouseEvent) => {
    const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button[data-assist],button[data-plan],button[data-organize]') : null;
    if (!button || !this.host?.contains(button) || button.disabled) return;
    if (button.dataset.organize && !this.isPlanning && !this.view?.locked && !this.view?.readonly) {
      e.stopPropagation();
      const action = button.dataset.organize;
      const run = this.organizer.act(action, this.host, this.view?.selection);
      this.view?.plansChanged?.();
      if (run) this.reset();
      this.draw();
      if (run) run();
      else if (action === 'newgroup' || action.startsWith('editgroup-')) this.host.querySelector<HTMLInputElement>('[data-group-name]')?.select();
      else if (this.panel === 'groups') this.focus('groups');
      else {
        const focus = Array.from(this.host.querySelectorAll<HTMLElement>('[data-organize]')).find((el) => el.dataset.organize === action);
        if (focus) focus.focus();
        else this.focus('organizer');
      }
      return;
    }
    if (this.isPlanning && button.dataset.plan) {
      e.stopPropagation();
      const action = button.dataset.plan;
      this.planner.choose(action);
      this.view?.plansChanged?.();
      this.draw();
      if (action === 'goal-new' || action.startsWith('goal-edit-')) {
        this.host.querySelector<HTMLInputElement>('[data-goal-title]')?.focus();
        return;
      }
      if (action.startsWith('goal-show-') && this.planner.planTarget) this.showTile(this.planner.planTarget);
      const control = this.host.querySelector<HTMLElement>('[data-plan="' + button.dataset.plan + '"]:enabled') ?? this.host.querySelector<HTMLElement>('[data-assist=close]');
      control?.focus({ preventScroll: true });
      return;
    }
    const action = button?.dataset.assist;
    const v = this.view;
    if (!v || !action || button?.disabled) return;
    e.stopPropagation();
    if (action.startsWith('layout-')) {
      const [, op, id] = action.split('-');
      const k = tools.find((x) => x === id);
      if (op === 'reset' || op === 'command' || op === 'production' || op === 'minimal') {
        this.applyLayout(layouts[op]);
      } else if (k) {
        if (op === 'toggle') {
          if (!this.hidden.delete(k)) this.hidden.add(k);
        } else {
          const i = this.order.indexOf(k),
            j = i + (op === 'up' ? -1 : 1);
          if (!this.order[j]) return;
          this.order.splice(i, 1);
          this.order.splice(j, 0, k);
        }
      }
      this.draw();
      this.saveLayout();
      this.focus(k ? 'layout-toggle-' + k : action);
      return;
    }
    if (action === 'compact') {
      this.compact = !this.compact;
      this.draw();
      this.saveLayout();
      this.focus(action);
      return;
    }
    if (action.startsWith('batch') && v.batchWait && v.nav && v.planning && !v.locked && !v.readonly) {
      if (action === 'batch' && this.panel === 'units') this.batch = new BatchWait(v.nav.units);
      if (!this.batch) return;
      if (action === 'batch-all') this.batch.allTiles();
      if (action === 'batch-apply') {
        const ids = this.batch.selected.map((u) => u.id);
        if (!ids.length || !window.confirm(v.en ? 'End actions for ' + ids.length + ' units?' : ids.length + '部隊の行動を終了しますか？')) return;
        this.reset();
        this.draw();
        v.batchWait(ids);
        return;
      }
      this.draw();
      this.host.querySelector<HTMLElement>('[data-batch-kind]')?.focus({ preventScroll: true });
      this.host.scrollIntoView?.({ block: this.host.closest('.hud-panel') ? 'nearest' : 'end', behavior: 'instant' });
      return;
    }
    if (action === 'compare' && v.planning && !v.readonly && !v.locked) {
      void import('./unitComparison').then(
        ({ openUnitComparison }) => {
          if (this.view !== v || !button.isConnected || document.getElementById('unit-comparison')) return;
          const { state, own } = v.planning!.snapshot();
          openUnitComparison(state, state.units.find((u) => u.id === v.selection && own.has(u.id))?.kind);
        },
        () => {
          if (button.isConnected) button.textContent = featureLoadError();
        },
      );
      return;
    }
    if (action === 'commander' && v.commander && !v.readonly && !v.locked) {
      this.reset();
      this.draw();
      v.commander();
      return;
    }
    if (action === 'map' && v.miniMap) {
      this.overview.open = !this.overview.open;
      if (this.overview.open && !this.isPreviewing && !this.jump) this.reset();
      this.draw();
      this.focus('map');
      this.host.querySelector('.mini-map')?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (action === 'march-preview') {
      const step = this.planner.guide;
      if (!step || v.locked || v.readonly) return;
      this.reset();
      if (step.id !== v.selection) {
        this.draw();
        v.nav?.select(step.id);
      } else if (this.move(step.next)) {
        this.panel = 'preview';
        this.intercept(step.next);
        this.focus('commit');
      }
      return;
    }
    if ((action === 'plan' || action === 'march' || action === 'goals') && v.planning && !v.readonly && !v.locked) {
      this.reset();
      this.panel = 'plan';
      if (action !== 'plan') this.planner.choose(action);
      this.draw();
      this.host.querySelector<HTMLElement>('[data-plan=attack],[data-march-unit],[data-plan=goal-new]')?.focus({ preventScroll: true });
      this.host.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    const index = Number(action.split('-')[1]);
    if (action === 'close') {
      this.cancel();
      return;
    }
    if (action === 'back') {
      this.back();
      return;
    }
    if (action.startsWith('jump-')) {
      this.locate(index);
      return;
    }
    if (action === 'commit') {
      const p = this.candidate && this.move(this.candidate);
      if (!p || !this.isPreviewing || v.readonly || v.locked || !v.preview?.commit) return;
      this.reset();
      this.draw();
      v.preview.commit(p);
      return;
    }
    if (action === 'next' || action.startsWith('unit-')) {
      if (!v.nav || v.locked) return;
      this.reset();
      this.draw();
      if (action === 'next') v.nav.next();
      else {
        const unit = v.nav.units[index];
        if (unit) v.nav.select(unit.id);
      }
      return;
    }
    if (action === 'expand') this.expanded = true;
    else if (action.startsWith('salvo-')) this.salvo = this.salvo === index ? undefined : index;
    else if (action.startsWith('range-')) this.range = this.range === index ? undefined : index;
    else if (action === 'report' || action === 'settings' || action === 'units' || action === 'preview' || action === 'organizer' || action === 'groups') {
      if (this.panel === action) {
        this.cancel();
        return;
      }
      this.reset();
      this.panel = action;
      if (action === 'preview' && v.readonly && !v.preview?.moves.length) this.panel = 'units';
    }
    this.draw();
    this.focus(action === 'expand' ? 'close' : action);
    if (action.startsWith('salvo-')) {
      const list = this.host.querySelector<HTMLElement>('.assist-list');
      const toggle = list?.querySelector<HTMLElement>(`[data-assist="${action}"]`);
      if (list && toggle) list.scrollTop += toggle.getBoundingClientRect().top - list.getBoundingClientRect().top;
    }
  };

  private simulation(f: MoveForecast, index: number) {
    if (f.aboard) return '';
    const en = this.view!.en;
    const open = this.salvo === index;
    const button = `<button type="button" data-assist="salvo-${index}" aria-expanded="${open}">${en ? 'Simulate combined attack' : '連携を試算'} · ${index + 1}</button>`;
    if (!open) return button;
    const plans = simulateAttack(f, index);
    if (!plans?.length) return button + '<small>' + (en ? 'No available shot on this projection.' : 'この配置で攻撃可能な自軍部隊はありません。') + '</small>';
    const ranked = plans.map((plan, n) => ({ ...plan, n: n + 1 }));
    const strongest = [...ranked].sort((a, b) => b.chance - a.chance || a.counter - b.counter)[0]!;
    const safest = [...ranked].sort((a, b) => a.counter - b.counter || b.chance - a.chance)[0]!;
    const secure = ranked
      .flatMap((p) =>
        p.advances.flatMap((a) =>
          a.outlook?.captureTurns ? [{ n: p.n, from: a.from, turns: a.outlook.captureTurns, hp: a.outlook.turns.at(-1)!.hp, supply: a.outlook.supply }] : [],
        ),
      )
      .sort((a, b) => a.turns - b.turns || b.hp - a.hp)[0];
    const summary =
      (en ? 'Highest KO ' : '撃破率優先 ') +
      '#' +
      strongest.n +
      ' ' +
      chanceText(strongest.chance) +
      (en ? ' · Lowest counter ' : ' · 反撃軽減優先 ') +
      '#' +
      safest.n +
      ' ≤ ' +
      safest.counter +
      ' HP' +
      (secure
        ? (en ? ' · Fastest capture after KO ' : ' · 撃破後の最短確保 ') +
          '#' +
          secure.n +
          ' ' +
          coord(secure.from) +
          ' · ' +
          secure.turns +
          (en ? ' turns' : '手番') +
          ' · ' +
          secure.hp +
          ' HP' +
          (secure.supply ? (en ? ' · Supply' : ' · 補給可') : '')
        : '');
    const rows = plans.map((plan, n) => {
      const order = plan.order
        .map((to, i) => {
          const from = plan.origins[i]!;
          return same(from, to) ? coord(to) : coord(from) + '→' + coord(to);
        })
        .join(' / ');
      const advance = plan.advances
        .map((option, i) => {
          const reply = option.outlook;
          const future = reply?.nextTurn;
          const hold = reply?.noReinforcements;
          const outlook = reply
            ? (en ? ' · Threats ' : ' · 脅威') +
              reply.threats +
              (en ? ' · Max loss ' : ' · 最大被害') +
              reply.loss +
              ' HP' +
              (reply.supply ? (en ? ' · Resupply possible' : ' · 補給可') : en ? ' · No refill' : ' · 補給なし') +
              (option.remaining === undefined
                ? ''
                : reply.captureTurns
                  ? (en ? ' · Capture actions ' : ' · 占領計') + reply.captureTurns + (en ? '' : '回')
                  : reply.turns.at(-1)?.hp
                    ? en
                      ? ' · More than 3 actions'
                      : ' · 占領に4回以上'
                    : en
                      ? ' · May fall before capture'
                      : ' · 占領前に撃破の恐れ')
            : '';
          const capture = option.remaining === undefined ? '' : (en ? ' · Capture remaining ' : ' · 占領残り') + Math.ceil(option.remaining * 10) / 10 + '/20';
          return (
            (i ? '' : en ? 'Advance after KO' : '撃破後の進軍') +
            '<div>' +
            coord(option.from) +
            '→' +
            coord(plan.enemy) +
            (en ? ' · Cost ' : ' · 移動費') +
            option.cost +
            capture +
            outlook +
            (future
              ? '<div class="reinforced-reply">' +
                (en ? 'Turn 2 · enemies approaching ' : '第2手番 · 敵接近 ') +
                future.approaching +
                (en ? ' · Enemy shots ' : ' · 敵射撃 ') +
                future.shots +
                (en ? ' · Repair +' : ' · 修理 +') +
                future.repair +
                ' HP' +
                (future.refilled ? (en ? ' · Refilled' : ' · 補給あり') : '') +
                (en ? ' · Max loss ' : ' · 最大被害 ') +
                future.loss +
                (en ? ' · HP left ' : ' · 残り ') +
                future.hp +
                ' HP' +
                (future.third
                  ? (en ? ' · Turn 3 · Closing ' : ' · 3手番目 · 接近 ') +
                    future.third.approaching +
                    (en ? ' · Enemy shots ' : ' · 敵射撃 ') +
                    future.third.shots +
                    (en ? ' · Repair +' : ' · 修理 +') +
                    future.third.repair +
                    (future.third.refilled ? (en ? ' · Refilled' : ' · 補給あり') : '') +
                    (en ? ' · Max loss ' : ' · 最大被害 ') +
                    future.third.loss +
                    (en ? ' · HP left ' : ' · 残り ') +
                    future.third.hp +
                    ' HP'
                  : '') +
                (hold
                  ? '<br>' +
                    (en ? 'No reinforcements · T2 ' : '増援なし · 第2手番 ') +
                    hold.hp +
                    ' HP' +
                    (hold.third ? ' → ' + (en ? 'T3 ' : '第3手番 ') + hold.third.hp + ' HP' : '')
                  : '') +
                '</div>'
              : '') +
            (reply
              ? '<div>' +
                reply.turns
                  .map(
                    (turn, j) =>
                      (en ? 'T' : '手番') +
                      (j + 1) +
                      ' ' +
                      turn.hp +
                      ' HP' +
                      (turn.remaining === undefined ? '' : turn.remaining === 0 ? (en ? ' secured' : ' 確保') : (en ? ' left ' : ' 残り') + Math.ceil(turn.remaining * 10) / 10),
                  )
                  .join(' → ') +
                '</div>'
              : '') +
            '</div>'
          );
        })
        .join('');
      return `<div class="assist-salvo"><strong>#${n + 1} · ${en ? 'KO ' : '撃破率 '}${chanceText(plan.chance)}</strong> · ${en ? 'Counter ≤ ' : '反撃計 最大'}${plan.counter} HP<div>${order} · ${en ? 'Total move cost ' : '移動コスト計'}${plan.cost}</div>${advance ? '<small>' + advance + '</small>' : ''}</div>`;
    });
    return (
      button +
      '<div><b>' +
      (en ? 'Target ' : '目標 ') +
      coord(plans[0]!.enemy) +
      '</b><div class="plan-comparison">' +
      summary +
      '</div>' +
      '<small>' +
      (en
        ? 'Up to 3 shooters, 3 firing tiles each. Start → shot / next unit. Independent rolls. Enemy starts fully supplied. Each counter spends ammo and may raise rank. Advance assumes play continues. Enemy fire spends ammunition from the selected weapon. Compare original attackers with up to three visible reinforcements approaching per turn. Both use current funds for upkeep, no income. T1–T3 below exclude upkeep. Manual orders.'
        : '最大3部隊・各3射点まで比較。出発→射点 / 次の部隊。乱数は独立、敵は補給済みと仮定し、反撃による弾薬消費と昇進を反映。進軍は対局継続時の候補。敵の射撃ごとに使用武器の弾薬を消費。視認済みの敵が毎手番最大3部隊接近する場合と増援なしを比較。ともに現資金での修理・補給を含み収入は除外。下段は補給・増援なしで最大3手番。操作は手動。') +
      '</small>' +
      rows.join('') +
      '</div>'
    );
  }

  private forecast(p: Position, interactive: boolean) {
    const f = this.inspect(p),
      en = this.view!.en;
    if (!f) return `${coord(p)} ${en ? 'Cannot assess' : '判定不可'}`;
    const count = (n: number) =>
      en ? (n === 0 ? 'No visible threats' : n === 1 ? '1 threat' : `${n} threats`) : n === 0 ? '確認できる脅威なし' : n === 1 ? '1部隊' : `複数（${n}部隊）`;
    const target = f.aboard ? (en ? 'Transport' : '搭載先の輸送部隊') : en ? 'Destination' : '移動先';
    const loss = (value: MoveForecast['damage']) => (value ? (value.min === value.max ? String(value.max) : `${value.min}–${value.max}`) : '—');
    const threats = f.enemies
      .map((enemy, i) =>
        interactive
          ? `<button type="button" data-assist="range-${i}" aria-pressed="${this.range === i}">${escapeHtml(enemy.text)} · ${en ? 'Loss' : '被害'} ${loss(enemy.damage)} HP ${enemy.counter ? (en ? '· Counter ' : '· 反撃 ') + loss(enemy.counter) + ' HP' : ''} · ${en ? 'Range' : '射程'}</button>${this.simulation(f, i)}`
          : `<div>${escapeHtml(enemy.text)} · ${loss(enemy.damage)} HP</div>`,
      )
      .join('');
    return `<strong>${en ? 'Current' : '現在地'} ${count(f.current)} → ${target} ${coord(p)} ${count(f.enemies.length)}</strong>
      <div class="assist-loss">${en ? 'HP loss from strongest hit' : '予想被害（最大の一撃）'} <b>${loss(f.currentDamage)} → ${loss(f.damage)}${en ? '' : ' HP'}</b></div>
      ${f.current > 1 || f.enemies.length > 1 ? '<div>' + (en ? 'Consecutive hits' : '連続被弾') + ' ' + loss(f.currentSequence) + ' → ' + loss(f.sequence) + ' HP</div>' : ''}
      <div>${en ? 'On arrival' : '到着時'} ${f.actions.map(escapeHtml).join(en ? ', ' : '・') || '—'}</div>
      ${f.blocked || f.currentBlocked ? '<div>' + (en ? 'Excluded due to shared firing tiles ' : '射点重複で除外 ') + (f.currentBlocked ?? 0) + ' → ' + (f.blocked ?? 0) + '</div>' : ''}
      ${f.routeRisk ? '<div>' + (en ? 'Unseen route tiles ' : '未索敵の経路 ') + f.routeRisk.blind + (f.routeRisk.example ? (en ? ' · Hypothetical full-HP tank ambush, up to ' : ' · 無傷の戦車が待伏せした場合の例、最大') + f.routeRisk.example + ' HP' : '') + (en ? ' (separate from arrival)' : '（到着時とは別計算）') + '</div>' : ''}
      ${f.firePlans?.length ? '<div><b>' + (en ? 'Attack order · estimated KO' : '攻撃順・推定撃破率') + '</b>' + f.firePlans.map((plan) => '<div>' + plan.order.map(coord).join(' → ') + (en ? ' vs ' : ' 対 ') + coord(plan.enemy) + ' · ' + chanceText(plan.chance) + ' · ' + (en ? 'Counter ≤ ' : '反撃計 最大') + plan.counter + ' HP</div>').join('') + '<small>' + (en ? 'Up to two strongest available shots. Independent rolls. Manual orders.' : '攻撃力上位2部隊まで。乱数は独立と仮定。攻撃は手動。') + '</small></div>' : ''}
      ${f.cover?.map((c) => '<div>' + (c.ownShot ? (en ? 'Attack on arrival ' : '到着後に攻撃 ') : (en ? 'Covering attack from ' : '援護攻撃 ') + coord(c.shooter) + ' → ') + coord(c.enemy) + (en ? ' · KO, shooter counter loss ≤ ' : ' 撃破時 · 攻撃側の反撃被害 最大') + c.counter + ' HP · ' + (en ? 'Then ' : 'その後 ') + count(c.remaining) + ' ' + loss(c.loss) + ' HP</div>').join('') ?? ''}
      ${threats}<small>${en ? 'Visible enemies only, with full fuel and ammo. Separate firing tiles. Strongest first and reverse order. Counter per duel.' : '視認中の敵のみ。燃料・弾薬は補給済みと仮定。射点を分け、強い順と逆順で各1回。反撃は単独戦の予測。'}</small>`;
  }

  private draw() {
    const v = this.view,
      host = this.host;
    if (!v || !host) return;
    this.clearMarks();
    const { en, nav, report, preview } = v;
    const t = (ja: string, eng: string) => (en ? eng : ja);
    const button = (action: string, label: string, disabled = false) =>
      `<button type="button" data-assist="${action}"${action.startsWith('unit-') ? ' data-user-content' : ''}${disabled ? ' disabled' : ''}${['report', 'units', 'settings', 'preview', 'organizer', 'groups'].includes(action) ? ` aria-expanded="${this.panel === action}"` : ''}>${escapeHtml(label)}</button>`;
    this.planner.paint(v.board);
    host.toggleAttribute('data-planning', this.isPlanning);
    host.toggleAttribute('data-assisted-move', !!this.candidate || this.isPlanning);
    host.toggleAttribute('data-minimap', !!v.miniMap && this.overview.open && !this.isPlanning);
    if (this.isPlanning) {
      this.overview.detach();
      host.innerHTML = this.batch
        ? this.batch.render(
            en,
            (id) => this.organizer.nickname(id),
            (p, corner) => this.mark(p, corner ? 'assist-focus' : 'assist-choice'),
          )
        : this.planner.render(en);
      return;
    }
    const canPreview = !v.locked && !!preview?.moves.length;
    const queue = this.organizer.tab();
    const guide = this.planner.guide;
    const goals = this.planner.progress ? button('goals', t('作戦目標', 'Objectives') + ' ' + this.planner.progress) : '';
    const march = this.planner.reservations ? button('march', t('目的地予約', 'Destinations') + ' ' + this.planner.reservations) : '';
    const step =
      guide && (guide.id === v.selection ? this.move(guide.next) : v.nav?.units.some((u) => u.id === guide.id))
        ? button(
            'march-preview',
            (guide.id === v.selection ? t('移動候補を確認', 'Preview step') : t('予約部隊を選択', 'Select unit') + ' ' + coord(guide.from)) +
              ' · ' +
              coord(guide.next) +
              ' → ' +
              coord(guide.goal),
          )
        : '';

    const names = {
      plan: t('作戦計画', 'Plan'),
      commander: t('指揮官', 'Commander'),
      organizer: t('生産管理', 'Production'),
      compare: t('兵種比較', 'Compare units'),
      groups: t('部隊グループ・命名', 'Unit groups & names'),
    };
    const available = {
      plan: v.planning && !v.readonly && !v.locked,
      commander: v.commander && !v.readonly && !v.locked,
      organizer: queue,
      compare: v.planning && !v.readonly && !v.locked,
      groups: queue,
    };
    const tabs =
      `<div class="assist-section" role="group" aria-label="${t('戦況確認', 'Situation')}">` +
      button('report', t('戦況', 'Report') + (report.items.length ? ' ' + report.items.length : '')) +
      (nav ? button('units', (v.readonly ? t('部隊', 'Units') : t('未行動', 'Ready')) + ' ' + nav.units.length, v.locked || !nav.units.length) : '') +
      (canPreview ? button('preview', t('移動先を確認', 'Preview')) : '') +
      (v.miniMap ? `<button type="button" data-assist="map" aria-expanded="${this.overview.open}">${t('ミニマップ', 'Map')}</button>` : '') +
      `<button type="button" data-assist="compact" aria-expanded="${!this.compact}">${this.compact ? t('作戦・管理を表示', 'Show tools') : t('作戦・管理を隠す', 'Hide tools')}</button></div><div class="assist-section" ${this.compact ? 'hidden' : ''} role="group" aria-label="${t('作戦・管理', 'Orders and management')}">` +
      this.order.map((k) => (available[k] && !this.hidden.has(k) ? button(k, k === 'organizer' && queue ? queue : names[k]) : '')).join('') +
      button('settings', t('表示設定', 'Options')) +
      '</div>';
    let detail = '',
      controls = '';
    if (this.panel === 'organizer') detail = this.organizer.render(v.selection);
    else if (this.panel === 'groups') detail = this.organizer.groupPanel(v.selection);
    else if (this.panel === 'report') {
      const itemButtons = report.items
        .slice(0, this.expanded ? undefined : 3)
        .map((item, i) => {
          const label = (item.important ? '! ' : '') + item.text + (item.position ? ' ' + coord(item.position) : '');
          return item.position && !v.locked ? button('jump-' + i, label) : `<div>${escapeHtml(label)}</div>`;
        })
        .join('');
      const pos = this.jump && report.items[this.jump.index]?.position;
      if (pos) this.mark(pos, 'assist-focus');
      detail = `<strong>${en ? 'Round ' + report.round : '第' + report.round + 'ラウンド'} ${escapeHtml(v.label)} ${t('戦況報告', 'report')}</strong>
      ${report.partial ? t('（一部のみ）', ' (partial history)') : ''}${itemButtons || `<div>${report.partial ? t('履歴なし', 'No history') : t('新しい報告はありません', 'No new reports')}</div>`}`;
      if (this.jump) controls = button('back', t('戻る', 'Back'));
      else if (!this.expanded && report.items.length > 3) controls = button('expand', en ? `Show ${report.items.length - 3} more` : `残り${report.items.length - 3}件を表示`);
    } else if (this.panel === 'units' && nav) {
      detail = nav.units
        .map((unit, i) => {
          const name = this.organizer.nickname(unit.id);
          return button('unit-' + i, name ? name + ' · ' + unit.label : unit.label);
        })
        .join('');
      controls = button('next', t('次の部隊へ', 'Next unit')) + (v.batchWait && !v.readonly && !v.locked ? button('batch', t('一括待機', 'Group wait')) : '');
    } else if (this.panel === 'settings') {
      detail = `<label>${t('手番開始時の戦況', 'Turn reports')} <select data-assist="policy">${[
        ['important', t('重要時のみ', 'Important only')],
        ['always', t('常に表示', 'Always')],
        ['manual', t('手動', 'Manual')],
      ]
        .map(([value, label]) => `<option value="${value}" ${value === this.prefs?.show ? 'selected' : ''}>${label}</option>`)
        .join('')}</select></label>
      <label><input type="checkbox" data-assist="confirm" ${this.prefs?.confirm ? 'checked' : ''}> ${t('移動先の確認を既定にする', 'Preview moves by default')}</label><span role="status"></span>
      <div>${t('作戦・管理ボタン', 'Tool buttons')} · ${this.profile === 'phone' ? t('スマホ幅', 'Phone width') : t('広い画面', 'Wide screen')}</div>
<small>${t('画面幅ごとに自動保存。プリセットで現在の並びと表示を置き換えます。', 'Saved separately by width. Presets replace this layout.')}</small>
<div class="plan-tools">${button('layout-command', t('指揮優先', 'Command'))}${button('layout-production', t('生産優先', 'Production'))}${button('layout-minimal', t('作戦計画のみ', 'Plan only'))}</div>
      ${this.order.map((k, i) => `<div class="layout-row">${button('layout-toggle-' + k, (this.hidden.has(k) ? t('非表示', 'Hidden') : t('表示', 'Shown')) + ' · ' + names[k])}${button('layout-up-' + k, '↑', !i)}${button('layout-down-' + k, '↓', i === tools.length - 1)}</div>`).join('')}
      ${button('layout-reset', t('配置を初期化', 'Reset layout'))}`;
    } else if (this.panel === 'preview' && preview) {
      if (v.readonly) for (const p of preview.moves) this.mark(p, 'assist-choice');
      const p = this.candidate;
      if (p) {
        const enemy = this.range === undefined ? undefined : this.inspect(p)?.enemies[this.range];
        if (enemy) for (const tile of enemy.range) this.mark(tile, 'assist-range');
        this.mark(p, 'assist-focus');
      }
      detail = p ? this.forecast(p, true) : t('候補マスを選択してください。', 'Choose a destination.');
      controls = `<select data-assist="destination" aria-label="${t('移動先候補', 'Destination')}"><option disabled ${p ? '' : 'selected'}>${t('候補', 'Tile')}</option>${preview.moves.map((m, i) => `<option value="${i}" ${p && same(m, p) ? 'selected' : ''}>${coord(m)}</option>`).join('')}</select>`;
      if (!v.readonly && preview.commit) controls += button('commit', t('移動する', 'Move'), !p);
    }
    host.innerHTML = `<div class="assist-tabs">${tabs}</div>${this.organizer.nameplate(v.selection)}${march || goals ? `<div class="assist-actions march-suggestions">${goals}${march}${step}</div>` : ''}${this.organizer.shortcuts()}${this.organizer.groupShortcuts()}
      ${
        detail
          ? `<section class="assist-detail">${v.readonly ? `<small>${t('閲覧のみ・現在の盤面で試算', 'Read only · current board estimate')}</small>` : ''}<div class="assist-list" aria-live="polite">${detail}</div>
      <div class="assist-actions">${controls}${this.jump ? '' : button('close', this.isPreviewing ? t('取消', 'Cancel') : t('閉じる', 'Close'))}</div></section>`
          : ''
      }
      ${v.miniMap ? this.overview.render({ source: v.miniMap, report: v.report, viewport: v.viewport, board: v.board, root: v.root, en: v.en }) : ''}
      <div class="assist-hint" role="status"></div>`;
    this.overview.mount(host);
  }
}
