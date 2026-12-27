import { unitCost } from '../game/units';
import { ArmyNotes, deployedPosition, pendingReason, type OrganizerSource, type RosterUnit } from './armyOrganizer';
import { terrainNames, unitNames, unitTokens } from './labels';
import { escapeHtml } from './escapeHtml';
import { groupNameLength } from './armyGroups';
import type { Position, UnitKind } from '../game/types';

const coords = ({ x, y }: Position) => `(${x + 1}, ${y + 1})`;
const option = (i: number, label: string, selected = false) => `<option value="${i}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
const control = (action: string, label: string, disabled = false) => `<button type="button" data-organize="${action}" ${disabled ? 'disabled' : ''}>${escapeHtml(label)}</button>`;

export class ArmyOrganizer {
  readonly matches = new WeakMap<object, Map<string, ArmyNotes>>();
  private source?: OrganizerSource;
  private notes?: ArmyNotes;
  private site = 0;
  private kind = 0;
  private delay = 1;
  private duplicate = false;
  private naming?: string;
  private nameError?: ReturnType<ArmyNotes['rename']>;
  private draft?: { index: number; name: string; members: Set<string> };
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
      this.cancelGroup();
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
  nickname(id?: string) {
    return id ? this.notes?.names.get(id) : undefined;
  }
  nameplate(id?: string) {
    const name = this.nickname(id);
    return name ? `<div class="army-row" data-nameplate><strong data-user-content>${escapeHtml(name)}</strong></div>` : '';
  }
  private label(source: OrganizerSource, u: RosterUnit) {
    const at = deployedPosition(source.units, u)?.position;
    return [this.nickname(u.id), unitNames[u.kind], at && coords(at), u.embarkedIn && this.t('搭載中', 'Aboard'), `HP ${u.hp}`, u.hasActed && this.t('行動済み', 'Spent')]
      .filter(Boolean)
      .join(' ');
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
          ? `<button type="button" data-organize="visit-${i}" data-user-content aria-label="★ ${escapeHtml(this.label(s, u))}">★ ${escapeHtml(this.nickname(u.id) ?? unitTokens[u.kind])} ${coords(at)}</button>`
          : '';
      })
      .join('')}</div>`;
  }
  cancelGroup() {
    this.naming = this.nameError = undefined;
    this.draft = undefined;
  }

  groupShortcuts() {
    const groups = this.notes?.groups.list,
      s = this.source;
    if (!s || !groups?.length) return '';
    const ready = new Set(s.units.filter((u) => u.position && !u.hasActed).map((u) => u.id));
    return `<div class="army-groups" aria-label="${this.t('部隊グループ', 'Unit groups')}">${groups
      .map((group, i) => {
        const count = group.members.filter((id) => ready.has(id)).length;
        return `<button type="button" data-organize="cycle-${i}" data-user-content ${group.members.length ? '' : 'disabled'}>${escapeHtml(group.name)} · ${this.t('未行動', 'Ready')} ${count}/${group.members.length}</button>`;
      })
      .join('')}</div>`;
  }

  private groupStatus() {
    const d = this.draft!;
    const error = this.notes!.groups.validate(d.index, d.name, d.members.size);
    return {
      disabled: !!error,
      message:
        error === 'name'
          ? this.t('グループ名を入力してください。', 'Enter a group name.')
          : error === 'duplicate'
            ? this.t('同じ名前のグループがあります。', 'Name already in use.')
            : error === 'empty'
              ? this.t('部隊を選んでください。', 'Choose at least one unit.')
              : this.t(`${d.members.size}部隊を選択中`, `${d.members.size} selected`),
    };
  }
  editGroup(host: HTMLElement, input: HTMLInputElement) {
    const d = this.draft,
      s = this.source;
    if (!d || !s) return;
    if (input.hasAttribute('data-group-name')) d.name = input.value;
    else {
      const u = s.units[Number(input.value)];
      if (!u) return;
      if (input.checked) d.members.add(u.id);
      else d.members.delete(u.id);
    }
    const status = this.groupStatus();
    host.querySelector('[data-group-status]')!.textContent = status.message;
    host.querySelector<HTMLButtonElement>('[data-organize=savegroup]')!.disabled = status.disabled;
  }

  private nameEditor(s: OrganizerSource, selected?: string) {
    const unit = s.units.find((u) => u.id === (this.naming ?? selected)) ?? s.units[0];
    if (!unit) return '';
    const name = this.nickname(unit.id);
    const tip =
      this.nameError === 'duplicate'
        ? this.t('同じ名前の部隊があります。', 'Name already in use.')
        : this.nameError
          ? this.t('部隊名を1〜32文字で入力してください。', 'Enter a name of 1–32 characters.')
          : this.t('この対局の自軍だけに表示されます。', 'Visible only to your army in this match.');
    const label = this.t('部隊名', 'Unit name');
    return `<div class="army-inputs"><strong>${label}</strong>
      <select data-roster="naming" data-user-content aria-label="${this.t('命名する部隊', 'Unit to name')}">${s.units.map((u, i) => option(i, this.label(s, u), u === unit)).join('')}</select></div>
      <div class="army-inputs"><input data-unit-name data-user-content maxlength="32" autocomplete="off" aria-label="${label}" placeholder="${label}" value="${escapeHtml(name ?? '')}">
      ${control('rename', this.t('名前を保存', 'Save name'))}${control('unname', this.t('名前を解除', 'Clear name'), !name)}</div>
      <small role="status">${tip}</small>`;
  }
  groupPanel(selected?: string) {
    const groups = this.notes?.groups.list,
      s = this.source,
      d = this.draft;
    if (!groups || !s) return '';
    if (d) {
      const status = this.groupStatus();
      return `<label class="army-inputs">${this.t('グループ名', 'Group name')}<input data-group-name data-user-content maxlength="${groupNameLength}" value="${escapeHtml(d.name)}" autocomplete="off"></label>
        <div class="group-members" data-user-content>${s.units.map((u, i) => `<label><input data-group-member type="checkbox" value="${i}" ${d.members.has(u.id) ? 'checked' : ''}> ${escapeHtml(this.label(s, u))}</label>`).join('')}</div>
        <div class="army-inputs"><small data-group-status>${status.message}</small>${control('savegroup', this.t('保存', 'Save'), status.disabled)}${control('discardgroup', this.t('取消', 'Cancel'))}</div>`;
    }
    return `<div class="army-inputs">${control('newgroup', this.t('グループを作成', 'Create group'), !s.units.length)}</div>
      <small>${this.t('名前を押すと順に選択。搭載中の部隊は輸送中の車両・艦船・ヘリを表示します。部隊名とグループは自軍専用で、対局と一緒に保存します。', 'Tap a group to cycle through units. Cargo points to its transport. Names and groups are private to this army and saved with the match.')}</small>
      ${this.nameEditor(s, selected)}
      ${groups
        .map(
          (
            group,
            i,
          ) => `<section><div class="army-row"><span data-user-content>${escapeHtml(group.name)}</span>${control('editgroup-' + i, this.t('編集', 'Edit'))}${control('deletegroup-' + i, this.t('削除', 'Delete'))}</div>
         <div class="army-inputs" data-user-content>${group.members.length ? s.units.map((u, j) => (group.members.includes(u.id) ? control('member-' + i + '-' + j, this.label(s, u)) : '')).join('') : this.t('所属部隊なし', 'No surviving units')}</div></section>`,
        )
        .join('')}`;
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
      .map((u, i) =>
        n.favorites.has(u.id) ? `<div class="army-row" data-user-content>${control('visit-' + i, this.label(s, u))}${control('remove-' + i, this.t('解除', 'Remove'))}</div>` : '',
      )
      .join('');
    const options = s.units.map((u, i) => (!n.favorites.has(u.id) ? option(i, this.label(s, u), selected === u.id) : '')).join('');
    return `<strong>${this.t('生産予約', 'Production queue')} · R${s.round} · ${s.funds.toLocaleString()} G</strong>
      <small>${this.t('指定手番以降に「生産する」で確定。資金は実行時に消費します。', 'Confirm each build when due. Gold is spent only on production.')}</small>
      ${orders}${book}${this.duplicate ? `<small role="status">${this.t('この施設・手番には予約があります。', 'This site is already booked for that round.')}</small>` : ''}
      <strong>★ ${this.t('お気に入り部隊', 'Favorite units')}</strong>
      ${options ? `<div class="army-inputs"><select data-roster="unit" data-user-content aria-label="${this.t('登録部隊', 'Choose unit')}">${options}</select>${control('add', this.t('★ 登録', '★ Add'))}</div>` : ''}
      ${fav}
      <small>${this.t('予約と★はこの対局の自軍専用です。再読込や再戦で消えます。', 'Queue and favorites are private to this army. Reloading or restarting clears both.')}</small>`;
  }
  change(input: HTMLSelectElement) {
    if (input.dataset.roster === 'naming') {
      this.naming = this.source?.units[Number(input.value)]?.id;
      this.nameError = undefined;
    } else if (input.dataset.roster === 'site') {
      this.site = Number(input.value);
      this.kind = 0;
    } else if (input.dataset.roster === 'kind') this.kind = Number(input.value);
    else if (input.dataset.roster === 'delay') this.delay = Number(input.value);
    this.duplicate = false;
  }
  act(action: string, host: HTMLElement, selected?: string) {
    const n = this.notes,
      s = this.source;
    if (!n || !s) return;
    const [type, index, member] = action.split('-'),
      i = Number(index);
    const field = (name: string) => Number(host.querySelector<HTMLSelectElement>(`[data-roster="${name}"]`)?.value);
    this.duplicate = false;
    const group = n.groups.list[i];
    if (type === 'rename' || type === 'unname') {
      const unit = s.units[field('naming')];
      const input = host.querySelector<HTMLInputElement>('[data-unit-name]');
      if (!unit || !input) return;
      this.naming = unit.id;
      if (type === 'rename') this.nameError = n.rename(unit.id, input.value, s.units);
      else {
        this.nameError = undefined;
        n.names.delete(unit.id);
      }
    } else if (type === 'newgroup') {
      let number = n.groups.list.length + 1;
      const name = () => this.t(`第${number}隊`, `Group ${number}`);
      while (n.groups.validate(n.groups.list.length, name(), 1) === 'duplicate') number++;
      this.draft = { index: n.groups.list.length, name: name(), members: new Set(s.units.filter((u) => u.id === selected).map((u) => u.id)) };
    } else if (type === 'editgroup' && group) this.draft = { index: i, name: group.name, members: new Set(group.members) };
    else if (type === 'deletegroup' && group) {
      if (window.confirm(this.t(`「${group.name}」を削除しますか？`, `Delete “${group.name}”?`))) n.groups.list.splice(i, 1);
    } else if (type === 'savegroup' && this.draft) {
      const d = this.draft;
      if (n.groups.save(d.index, d.name, d.members, s.units)) this.cancelGroup();
    } else if (type === 'discardgroup') this.cancelGroup();
    else if (type === 'cycle' || type === 'member') {
      const u = n.groups.visit(i, s.units, type === 'member' ? s.units[Number(member)]?.id : undefined);
      const target = u && deployedPosition(s.units, u);
      if (target?.position) return () => s.visit(target);
    } else if (type === 'book') {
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
