import type { Position, UnitKind } from '../game/types';
import { escapeHtml } from './escapeHtml';
import { japaneseUnitNames, englishUnitNames } from './unitNameText';

export interface ReadyUnit {
  id: string;
  label: string;
  position: Position;
  kind: UnitKind;
}

/** A short-lived selection of already visible, ready friendly units. */
export class BatchWait {
  private start?: Position;
  private end?: Position;
  private kind?: UnitKind;
  constructor(readonly units: ReadyUnit[]) {}

  tap(p: Position) {
    if (this.start && !this.end) this.end = p;
    else {
      this.start = p;
      this.end = undefined;
    }
  }
  allTiles() {
    this.start = this.end = undefined;
  }
  filter(value: string) {
    this.kind = this.units.find((u) => u.kind === value)?.kind;
  }
  get selected() {
    const { start: a, end: b } = this;
    return this.units.filter(({ kind, position: p }) => {
      if (this.kind && kind !== this.kind) return false;
      if (!a) return true;
      if (!b) return false;
      return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
    });
  }
  render(en: boolean, name: (id: string) => string | undefined, mark: (p: Position, corner: boolean) => void) {
    const t = (ja: string, eng: string) => (en ? eng : ja);
    const kinds = new Set(this.units.map((u) => u.kind));
    const names = en ? englishUnitNames : japaneseUnitNames;
    const select = [...kinds].map((k) => `<option value="${k}" ${k === this.kind ? 'selected' : ''}>${names[k]}</option>`).join('');
    const point = (p: Position) => `(${p.x + 1}, ${p.y + 1})`;
    const area = this.start ? point(this.start) + ' → ' + (this.end ? point(this.end) : t('対角のマスを選択', 'Choose opposite corner')) : t('全域', 'Entire map');
    const chosen = this.selected;
    if (this.start) mark(this.start, true);
    if (this.end) mark(this.end, true);
    const rows = chosen
      .map((u) => {
        mark(u.position, false);
        const alias = name(u.id);
        return '<div data-user-content>' + escapeHtml(alias ? alias + ' · ' + u.label : u.label) + '</div>';
      })
      .join('');
    return `<section class="assist-detail plan-panel">
      <div class="plan-head"><strong>${t('一括待機', 'Group wait')}</strong><button data-assist="close">${t('取消', 'Cancel')}</button></div>
      <div class="plan-tools"><label>${t('兵種', 'Unit type')} <select data-batch-kind><option value="">${t('全兵種', 'All types')}</option>${select}</select></label>
      <button data-assist="batch-all">${t('全域に戻す', 'Reset area')}</button></div>
      <small>${t('盤面の対角2マスで範囲を指定。待機しても手番は続きます。', 'Pick two opposite corners on the map. Waiting keeps your turn open.')}</small>
      <strong role="status">${area} · ${chosen.length} ${t('部隊', 'units')}</strong>
      <div class="assist-list">${rows || t('対象なし', 'No units selected')}</div>
      <div class="assist-actions"><button type="button" data-assist="batch-apply" ${chosen.length ? '' : 'disabled'}>${t(chosen.length + '部隊を待機させる', 'Wait with ' + chosen.length + ' units')}</button></div>
    </section>`;
  }
}
