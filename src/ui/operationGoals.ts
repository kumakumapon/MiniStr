import type { Position } from '../game/types';
import { escapeHtml } from './escapeHtml';

interface Goal {
  title: string;
  at?: Position;
  done: boolean;
}
const titleLength = 60;
const coords = (p: Position) => `(${p.x + 1}, ${p.y + 1})`;

/** One army's private checklist. Completion is the player's call. A linked
 * tile is just a coordinate, never a query about its contents or owner. */
export class OperationGoals {
  readonly goals: Goal[] = [];
  private draft?: Goal & { index: number };
  private selected?: Goal;
  private removing?: Goal;
  private invalid = false;

  get progress() {
    return this.goals.length ? `${this.goals.filter((g) => g.done).length}/${this.goals.length}` : '';
  }
  get target() {
    return this.draft ? this.draft.at : this.selected?.at;
  }
  open() {
    this.draft = this.selected = this.removing = undefined;
    this.invalid = false;
  }
  input(text: string) {
    if (this.draft) this.draft.title = text;
  }
  tap(at: Position) {
    if (!this.draft) this.choose('goal-new');
    this.draft!.at = { ...at };
  }
  choose(action: string) {
    if (action === 'goal-cancel') return this.open();
    if (this.draft) {
      if (action === 'goal-clear') this.draft.at = undefined;
      if (action !== 'goal-save') return;
      const { index, title, at, done } = this.draft;
      if (!title.trim() || title.length > titleLength) {
        this.invalid = true;
        return;
      }
      this.open();
      this.selected = { title: title.trim(), at, done };
      this.goals[index] = this.selected;
      return;
    }
    if (action === 'goal-new') {
      this.open();
      this.draft = { index: this.goals.length, title: '', done: false };
      return;
    }
    const match = /^goal-(show|toggle|edit|delete|confirm)-(\d+)$/.exec(action);
    if (!match) return;
    const index = Number(match[2]);
    const goal = this.goals[index];
    if (!goal) return;
    if (match[1] === 'confirm') {
      if (this.removing === goal) {
        this.goals.splice(index, 1);
        this.open();
      }
      return;
    }
    this.open();
    this.selected = goal;
    if (match[1] === 'toggle') goal.done = !goal.done;
    if (match[1] === 'edit') this.draft = { ...goal, index };
    if (match[1] === 'delete') this.removing = goal;
  }
  render(en: boolean) {
    const t = (ja: string, eng: string) => (en ? eng : ja);
    const button = (action: string, text: string, pressed?: boolean) =>
      `<button type="button" data-plan="goal-${action}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${text}</button>`;
    const cancel = button('cancel', t('キャンセル', 'Cancel'));
    const heading = `<div class="plan-head"><strong>${t('作戦目標', 'Objectives')}</strong><button type="button" data-assist="close">${t('閉じる', 'Close')}</button></div>`;
    const d = this.draft;
    if (d)
      return `<section class="assist-detail plan-panel">${heading}
      <label class="army-inputs">${t('目標名', 'Objective')}<input data-goal-title data-user-content maxlength="${titleLength}" autocomplete="off" placeholder="${t('中央工場を確保する', 'Secure the central factory')}" value="${escapeHtml(d.title)}"></label>
      ${this.invalid ? `<strong role="alert">${t('目標名を60文字以内で入力してください。', 'Enter an objective of up to 60 characters.')}</strong>` : ''}
      <div class="plan-head"><span class="plan-status" role="status">${d.at ? t('指定地点', 'Tile') + ' ' + coords(d.at) : t('地点なし', 'No tile')}</span>${d.at ? button('clear', t('地点を外す', 'Unlink tile')) : ''}</div>
      <small>${t('盤面を押すと地点を指定・変更できます。地点は任意です。', 'Select a tile to link or change the location (optional).')}</small>
      <div class="plan-tools">${button('save', d.index === this.goals.length ? t('登録', 'Add') : t('更新', 'Update'))}${cancel}</div>
    </section>`;
    const rows = this.goals
      .map((g, i) => {
        const commands =
          this.removing === g
            ? `<strong>${t('削除しますか？', 'Delete this objective?')}</strong>${button('confirm-' + i, t('削除する', 'Confirm deletion'))}${cancel}`
            : `${g.at ? button('show-' + i, coords(g.at), g === this.selected) : ''}${button('toggle-' + i, g.done ? t('未達成に戻す', 'Reopen') : t('達成にする', 'Complete'))}${button('edit-' + i, t('編集', 'Edit'))}${button('delete-' + i, t('削除', 'Delete'))}`;
        return `<section role="group" aria-labelledby="goal-${i}">
        <div id="goal-${i}"><strong>${g.done ? t('達成', 'Done') : t('未達成', 'Open')}</strong> · <span data-user-content>${escapeHtml(g.title)}</span></div>
        <div class="plan-tools">${commands}</div>
      </section>`;
      })
      .join('');
    return `<section class="assist-detail plan-panel">${heading}
      <div class="plan-status" role="status">${this.progress ? t('達成', 'Completed') + ' ' + this.progress : t('目標を登録するとここに表示されます。', 'Your objectives will appear here.')}</div>
      <div class="plan-tools">${button('new', t('目標を追加', 'Add objective'))}<button type="button" data-plan="back">${t('作戦計画へ', 'Back to plan')}</button></div>
      ${rows}
      <small>${t('達成は自分で記録します。自軍専用で、勝敗には影響しません。対局と一緒に保存します。', 'Mark goals complete yourself. Private to your army. Goals are saved with the match and do not affect victory.')}</small>
    </section>`;
  }
}
