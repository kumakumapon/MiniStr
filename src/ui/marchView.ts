import { samePosition } from '../game/terrain';
import type { Position } from '../game/types';
import { escapeHtml } from './escapeHtml';
import type { PlanningSnapshot } from './fieldPlan';
import type { MarchPlan, MarchSuggestion } from './marchPlan';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';

const coord = (p: Position) => `(${p.x + 1}, ${p.y + 1})`;
const messages = (en: boolean) =>
  en
    ? {
        ready: 'Suggested move',
        aboard: 'Aboard',
        spent: 'Already moved or acted',
        fuel: 'Out of fuel',
        blocked: 'No move available',
        unreachable: 'No route',
        arrived: 'Arrived',
        missing: 'No destination',
      }
    : {
        ready: '移動候補',
        aboard: '搭載中',
        spent: '移動・行動済み',
        fuel: '燃料切れ',
        blocked: '進めるマスがありません',
        unreachable: '到達できません',
        arrived: '到着',
        missing: '未予約',
      };

/** Rebuilt on each new live view. Only the unit ID and destination survive the turn. */
export class MarchView {
  private units;
  private id?: string;
  private invalid = false;
  private hints = new Map<string, MarchSuggestion>();
  target?: Position;
  constructor(
    private plan: MarchPlan,
    private snapshot: PlanningSnapshot,
    selected?: string,
    private nickname?: (id: string) => string | undefined,
  ) {
    plan.sync(snapshot);
    this.units = snapshot.state.units.filter((u) => snapshot.own.has(u.id) && (u.position || plan.destinations.has(u.id)));
    this.select(this.units.some((u) => u.id === selected) ? selected : [...plan.destinations.keys()][0]);
  }
  private select(id?: string) {
    this.id = id;
    this.invalid = false;
    this.target = id ? this.plan.destinations.get(id) : undefined;
  }
  private hint(id: string) {
    let value = this.hints.get(id);
    if (!value) {
      value = this.plan.suggest(this.snapshot, id);
      this.hints.set(id, value);
    }
    return value;
  }
  get origin() {
    return this.units.find((u) => u.id === this.id)?.position;
  }
  get next() {
    const saved = this.id && this.plan.destinations.get(this.id);
    return saved && this.target && samePosition(this.target, saved) && this.id ? this.hint(this.id).next : undefined;
  }
  // The quick action can only open the normal confirmation preview for an
  // already selected unit. Selecting a different unit does not move it.
  guide(selected?: string) {
    for (const { id, position: from } of this.units) {
      if (!from || (selected && id !== selected)) continue;
      const goal = this.plan.destinations.get(id);
      if (!goal) continue;
      const { next } = this.hint(id);
      if (next) return { id, next, goal, from };
    }
  }
  tap(at: Position) {
    this.invalid = false;
    if (!this.id) {
      this.select(this.units.find((u) => u.position && samePosition(u.position, at))?.id);
      this.invalid = !this.id;
    } else this.target = at;
  }
  choose(action: string) {
    if (action.startsWith('march-unit-')) this.select(this.units[Number(action.slice('march-unit-'.length))]?.id);
    else if (action === 'march-save' && this.id && this.target) {
      this.invalid = !this.plan.reserve(this.snapshot, this.id, this.target);
      this.hints.delete(this.id);
    } else if (action === 'march-cancel' && this.id) {
      this.plan.cancel(this.id);
      this.hints.delete(this.id);
      this.select(this.id);
    }
  }
  render(en: boolean) {
    const t = (ja: string, eng: string) => (en ? eng : ja);
    const names = en ? englishUnitNames : japaneseUnitNames;
    const saved = this.id ? this.plan.destinations.get(this.id) : undefined;
    const suggestion = saved && this.id ? this.hint(this.id) : undefined;
    const options = this.units
      .map((u, i) => {
        const name = this.nickname?.(u.id);
        return `<option value="${i}" data-user-content ${this.id === u.id ? 'selected' : ''}>${this.plan.destinations.has(u.id) ? '◆ ' : ''}${names[u.kind]} ${name ? escapeHtml(name) + ' ' : ''}${u.position ? coord(u.position) : t('搭載中', 'Aboard')}</option>`;
      })
      .join('');
    const prompt = !this.id
      ? t('盤面か一覧から自軍の部隊を選択', 'Select one of your units on the board or in the list')
      : this.invalid
        ? t('その地点へは移動できません。別のマスを選択してください。', 'Cannot reach this tile. Choose another.')
        : this.target
          ? t('指定地点 ', 'Target ') + coord(this.target)
          : t('盤面で目的地を選択', 'Choose a destination on the board');
    return `<section class="assist-detail plan-panel">
      <div class="plan-head"><strong>${t('目的地予約', 'Destinations')} · ${this.plan.destinations.size}</strong><button type="button" data-assist="close">${t('閉じる', 'Close')}</button></div>
      <select data-march-unit aria-label="${t('予約する部隊', 'Choose unit')}"><option value="-1">${t('部隊を選択', 'Select unit')}</option>${options}</select>
      <div class="plan-status" role="status">${saved && suggestion ? `${t('予約中 ', 'Saved ')}${coord(saved)} · ${messages(en)[suggestion.status]} ${suggestion.next ? coord(suggestion.next) : ''}<br>` : ''}${prompt}</div>
      <div class="plan-tools"><button data-plan="march-save" type="button" ${!this.origin || !this.target ? 'disabled' : ''}>${saved ? t('予約を変更', 'Update') : t('予約する', 'Reserve')}</button>
      ${saved ? `<button data-plan="march-cancel" type="button">${t('予約解除', 'Cancel destination')}</button>` : ''}
      <button data-plan="back" type="button">${t('作戦計画へ', 'Back to plan')}</button></div>
      <small>${t('◆は予約中の部隊。毎手番、既知の地形と部隊から候補を水色で示します。移動は画面を閉じて確認してください。予約は対局と一緒に保存します。', '◆ marks a reservation. Cyan shows a suggested step based on known terrain and units each turn. Close to review and move. Reservations are saved with the match.')}</small>
    </section>`;
  }
}
