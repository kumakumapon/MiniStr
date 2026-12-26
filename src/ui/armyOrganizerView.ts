import { unitCost } from '../game/units';
import { ArmyNotes, deployedPosition, pendingReason, type OrganizerSource, type RosterUnit } from './armyOrganizer';
import { terrainNames, unitNames, unitTokens } from './labels';
import { escapeHtml } from './escapeHtml';
import type { Position, UnitKind } from '../game/types';

const coords = ({ x, y }: Position) => `(${x + 1}, ${y + 1})`;
const option = (i: number, label: string, selected = false) => `<option value="${i}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
const control = (action: string, label: string, disabled = false) => `<button type="button" data-organize="${action}" ${disabled ? 'disabled' : ''}>${escapeHtml(label)}</button>`;

export class ArmyOrganizer {
  private readonly matches = new WeakMap<object, Map<string, ArmyNotes>>();
  private source?: OrganizerSource;
  private notes?: ArmyNotes;
  private site = 0;
  private kind = 0;
  private delay = 1;
  private duplicate = false;
  private en = false;
  private t(ja: string, en: string) {
    return this.en ? en : ja;
  }

  bind(source: OrganizerSource | undefined, en: boolean) {
    this.en = en;
    // Keep unfinished picks across a resize or zoom, never across armies or turns.
    if (!source || this.source?.match !== source.match || this.source.army !== source.army || this.source.count !== source.count || this.source.round !== source.round) {
      this.site = this.kind = 0;
      this.delay = 1;
      this.duplicate = false;
    }
    this.source = source;
    this.notes = undefined;
    if (!source) return;
    const armies = this.matches.get(source.match) ?? new Map<string, ArmyNotes>();
    this.matches.set(source.match, armies);
    this.notes = armies.get(source.army) ?? new ArmyNotes();
    armies.set(source.army, this.notes);
    this.notes.sync(source);
  }
  produced(match: object, army: string, round: number, count: number, factory: Position, kind: UnitKind) {
    this.matches.get(match)?.get(army)?.produced(round, count, factory, kind);
  }
  tab() {
    if (!this.source || !this.notes) return '';
    const round = this.source.round;
    const due = this.notes.queue.filter((r) => r.due <= round).length;
    const name = this.t('生産予約・★お気に入り', 'Build queue · ★ Favorites');
    return due ? name + this.t(`  期日${due}件`, ` Due ${due}`) : name + (this.notes.queue.length ? ' ' + this.notes.queue.length : '');
  }
  private label(source: OrganizerSource, u: RosterUnit) {
    const at = deployedPosition(source.units, u)?.position;
    return [unitNames[u.kind], at && coords(at), u.embarkedIn && this.t('搭載中', 'Aboard'), `HP ${u.hp}`, u.hasActed && this.t('行動済み', 'Spent')].filter(Boolean).join(' ');
  }
  shortcuts() {
    const n = this.notes,
      s = this.source;
    if (!n?.favorites.size || !s) return '';
    return `<div class="army-stars" aria-label="${this.t('お気に入り部隊', 'Favorite units')}">${s.units
      .map((u, i) => {
        if (!n.favorites.has(u.id)) return '';
        const at = deployedPosition(s.units, u)?.position;
        return at
          ? `<button type="button" data-organize="visit-${i}" aria-label="★ ${escapeHtml(this.label(s, u))}">★ ${escapeHtml(unitTokens[u.kind])} ${coords(at)}</button>`
          : '';
      })
      .join('')}</div>`;
  }
  render(selected?: string) {
    const n = this.notes,
      s = this.source;
    if (!n || !s) return '';
    const sites = s.sites(),
      site = sites[this.site] ?? sites[0];
    const cost = (kind: UnitKind) => unitCost(kind, s.version).toLocaleString() + ' G';
    const reasons = {
      later: this.t('予約中', 'Scheduled'),
      lost: this.t('自軍の施設ではありません', 'Site unavailable'),
      limit: this.t('部隊上限', 'Unit limit'),
      funds: this.t('資金不足', 'Insufficient funds'),
      waiting: this.t('先の予約が優先です', 'Earlier order first'),
      occupied: this.t('施設に部隊がいます', 'Occupied'),
    };
    const orders = n.queue
      .map((r, i) => {
        const why = pendingReason(s, sites, r, n.queue);
        return `<div class="army-row"><span>R${r.due} · ${coords(r.factory)} ${escapeHtml(unitNames[r.kind])} · ${cost(r.kind)}</span>
        ${why ? `<small>${reasons[why]}</small>` : control('build-' + i, this.t('生産する', 'Build'))}${control('drop-' + i, this.t('予約取消', 'Cancel'))}</div>`;
      })
      .join('');
    const book = site
      ? `<div class="army-inputs">
      <select data-roster="site" aria-label="${this.t('予約先', 'Build site')}">${sites.map((p, i) => option(i, `${terrainNames[p.terrain]} ${coords(p)}`, p === site)).join('')}</select>
      <select data-roster="kind" aria-label="${this.t('予約兵種', 'Build unit')}">${site.kinds.map((kind, i) => option(i, unitNames[kind] + ' · ' + cost(kind), i === this.kind)).join('')}</select>
      <select data-roster="delay" aria-label="${this.t('予約ラウンド', 'Due round')}">${[1, 2, 3, 4, 5].map((i) => option(i, `R${s.round + i} · ${this.t(i === 1 ? '次の手番' : i + '手番後', i === 1 ? 'Next turn' : 'In ' + i + ' turns')}`, i === this.delay)).join('')}</select>
      ${control('book', this.t('予約する', 'Schedule'))}</div>`
      : this.t('自軍の生産施設がありません。', 'No production sites owned.');
    const fav = s.units
      .map((u, i) => (n.favorites.has(u.id) ? `<div class="army-row">${control('visit-' + i, this.label(s, u))}${control('remove-' + i, this.t('解除', 'Remove'))}</div>` : ''))
      .join('');
    const options = s.units.map((u, i) => (!n.favorites.has(u.id) ? option(i, this.label(s, u), selected === u.id) : '')).join('');
    return `<strong>${this.t('生産予約', 'Production queue')} · R${s.round} · ${s.funds.toLocaleString()} G</strong>
      <small>${this.t('指定手番以降に「生産する」で確定。資金は実行時に消費します。', 'Confirm each build when due. Gold is spent only on production.')}</small>
      ${orders}${book}${this.duplicate ? `<small role="status">${this.t('この施設・手番には予約があります。', 'This site is already booked for that round.')}</small>` : ''}
      <strong>★ ${this.t('お気に入り部隊', 'Favorite units')}</strong>
      ${options ? `<div class="army-inputs"><select data-roster="unit" aria-label="${this.t('登録部隊', 'Choose unit')}">${options}</select>${control('add', this.t('★ 登録', '★ Add'))}</div>` : ''}
      ${fav}
      <small>${this.t('予約と★はこの対局の自軍専用です。再読込や再戦で消えます。', 'Queue and favorites are private to this army. Reloading or restarting clears both.')}</small>`;
  }
  change(input: HTMLSelectElement) {
    if (input.dataset.roster === 'site') {
      this.site = Number(input.value);
      this.kind = 0;
    } else if (input.dataset.roster === 'kind') this.kind = Number(input.value);
    else if (input.dataset.roster === 'delay') this.delay = Number(input.value);
    this.duplicate = false;
  }
  act(action: string, host: HTMLElement) {
    const n = this.notes,
      s = this.source;
    if (!n || !s) return;
    const [type, index] = action.split('-'),
      i = Number(index);
    const field = (name: string) => Number(host.querySelector<HTMLSelectElement>(`[data-roster="${name}"]`)?.value);
    this.duplicate = false;
    if (type === 'book') {
      const site = s.sites()[field('site')],
        kind = site?.kinds[field('kind')];
      if (site && kind) this.duplicate = !n.book(site, kind, s.round, field('delay'));
    } else if (type === 'add') {
      const u = s.units[field('unit')];
      if (u) n.favorites.add(u.id);
    } else if (type === 'remove' && s.units[i]) n.favorites.delete(s.units[i].id);
    else if (type === 'drop' && n.queue[i]) n.queue.splice(i, 1);
    else if (type === 'visit' && s.units[i] && n.favorites.has(s.units[i].id)) {
      const target = deployedPosition(s.units, s.units[i]);
      if (target?.position) return () => s.visit(target);
    } else if (type === 'build') {
      const r = n.queue[i];
      if (r && !pendingReason(s, s.sites(), r, n.queue)) {
        const detail = `${unitNames[r.kind]} ${coords(r.factory)} · ${unitCost(r.kind, s.version).toLocaleString()} G`;
        if (window.confirm(this.t(detail + ' を生産しますか？', 'Produce ' + detail + '?'))) return () => s.produce(r);
      }
    }
  }
}
