import { simulateAttack } from './moveForecast';
import { OperationGoals } from './operationGoals';
import { MarchPlan } from './marchPlan';
import { MarchView } from './marchView';
import type { RequestEditor } from './allyRequests';
import type { Position } from '../game/types';
import { escapeHtml } from './escapeHtml';
import { FieldNotes, VirtualMoves, type Pin, type PlanningSource, type PlanTool } from './fieldPlan';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';

export class ArmyPlans extends FieldNotes {
  readonly march = new MarchPlan();
  readonly goals = new OperationGoals();
}
const coord = (p: Position) => `(${p.x + 1}, ${p.y + 1})`;
const tools = ['attack', 'defend', 'rally', 'route', 'edit', 'erase', 'virtual'] as const;
const icons: Record<Pin, string> = {
  attack: '<circle r="17" fill="none"/><path d="M-22 0h11M11 0h11M0-22v11M0 11v11"/><circle r="3"/>',
  defend: '<path d="M0-20L17-13V-1Q16 13 0 21Q-16 13-17-1V-13Z"/>',
  rally: '<path d="M-13 18V-18L16-9-12 2" fill="none"/>',
};
const labels = (en: boolean) =>
  en
    ? { attack: 'Attack', defend: 'Defend', rally: 'Rally', route: 'Route', edit: 'Move point', erase: 'Erase', virtual: 'Try moves' }
    : { attack: '攻撃', defend: '防衛', rally: '集合', route: '経路', edit: '位置変更', erase: '消しゴム', virtual: '仮想移動' };

function symbol(kind: Pin) {
  return `<g class="plan-symbol plan-${kind}"><circle r="29"/><g>${icons[kind]}</g></g>`;
}

function line(points: readonly Position[]) {
  const path = points.map((p) => `${p.x * 100 + 50},${p.y * 100 + 50}`).join(' ');
  return `<g class="plan-route"><polyline points="${path}"/><polyline points="${path}"/>${points
    .map((p, i) => {
      const x = p.x * 100 + 50,
        y = p.y * 100 + 50,
        before = points[i - 1];
      const arrow = before
        ? `<path transform="translate(${x + (before.x - p.x) * 50} ${y + (before.y - p.y) * 50}) rotate(${(Math.atan2(p.y - before.y, p.x - before.x) * 180) / Math.PI})" d="M-10-12L10 0-10 12Z"/>`
        : '';
      return arrow + `<g transform="translate(${x} ${y})"><circle r="20"/><text y="9">${i + 1}</text></g>`;
    })
    .join('')}</g>`;
}

/** Notes outlive the current panel and hotseat handoff, but not the match.
 * Hypothetical moves belong only to the open panel and one immutable state. */
export class PlanEditor {
  readonly matches = new WeakMap<object, Map<string, ArmyPlans>>();
  private source?: PlanningSource;
  private notes?: ArmyPlans;
  private march?: MarchView;
  private panel?: 'march' | 'goals';
  private selection?: string;
  nickname?: (id: string) => string | undefined;
  get reservations() {
    return this.notes?.march.destinations.size ?? 0;
  }
  get guide() {
    return this.reservations ? this.march?.guide(this.selection) : undefined;
  }
  get progress() {
    return this.notes?.goals.progress;
  }
  inputGoal(text: string) {
    if (this.panel === 'goals') this.notes?.goals.input(text);
  }
  get planTarget() {
    return this.panel === 'goals' ? this.notes?.goals.target : this.march?.target;
  }
  private layer?: HTMLElement;
  private tool: PlanTool = 'attack';
  private startLine = true;
  private editing?: Position;
  private request?: RequestEditor;
  private trial?: VirtualMoves;
  private salvo?: number;
  private message = '';
  private last?: Position;
  leave() {
    this.tool = 'attack';
    this.startLine = true;
    this.request = undefined;
    this.panel = undefined;
    this.salvo = undefined;
    this.editing = this.trial = this.last = undefined;
    this.message = '';
  }
  detach() {
    this.leave();
    this.march = undefined;
    this.source = this.notes = undefined;
    this.layer?.remove();
    this.layer = undefined;
  }
  bind(source?: PlanningSource, selected?: string) {
    if (!source) {
      this.detach();
      return;
    }
    if (source.match !== this.source?.match || source.army !== this.source?.army) {
      this.detach();
      const armies = this.matches.get(source.match) ?? new Map<string, ArmyPlans>();
      this.notes = armies.get(source.army) ?? new ArmyPlans();
      armies.set(source.army, this.notes);
      this.matches.set(source.match, armies);
    }
    if (!source.allies) this.request = undefined;
    this.source = source;
    this.selection = selected;
    if (this.panel !== 'march') this.march = this.reservations ? new MarchView(this.notes!.march, source.snapshot(), selected, this.nickname) : undefined;
  }
  choose(action: string) {
    const notes = this.notes;
    if (!notes || !this.source) return;
    this.message = '';
    this.editing = this.last = undefined;
    const target = /^salvo-(\d+)$/.exec(action);
    if (this.trial && target) {
      const index = Number(target[1]);
      this.salvo = this.salvo === index ? undefined : index;
      return;
    }
    this.salvo = undefined;
    if (action === 'allies' && !this.trial) this.request = this.source.allies?.edit(notes.goals.goals.flatMap((g) => (g.at && !g.done ? [{ at: g.at, title: g.title }] : [])));
    else if (action === 'back') {
      this.request = undefined;
      this.panel = undefined;
    } else if (action === 'march' && !this.trial) {
      this.panel = 'march';
      this.march = new MarchView(notes.march, this.source.snapshot(), this.selection, this.nickname);
    } else if (action === 'goals' && !this.trial) {
      this.panel = 'goals';
      notes.goals.open();
    } else if (this.panel === 'goals') notes.goals.choose(action);
    else if (this.panel === 'march') this.march?.choose(action);
    else if (this.request) this.request.choose(action);
    else if (action === 'compare') this.trial?.compare();
    else if (action === 'swap') this.trial?.swap();
    else if (action === 'undo' || action === 'clear') {
      const target = this.trial ?? notes;
      if (action === 'undo') target.undo();
      else target.clear();
      if (!this.trial) this.startLine = true;
    } else if (action === 'hide') notes.hidden = !notes.hidden;
    else if (action === 'new') {
      this.startLine = true;
    } else if (tools.some((t) => t === action)) {
      this.tool = action as PlanTool;
      this.startLine = true;
      if (action === 'virtual') this.trial ??= new VirtualMoves(this.source.snapshot());
      else {
        this.trial = undefined;
        notes.hidden = false;
      }
    }
  }
  tap(at: Position, en: boolean) {
    const notes = this.notes;
    if (!notes) return;
    this.message = '';
    if (this.panel === 'goals') return notes.goals.tap(at);
    if (this.panel === 'march') return this.march?.tap(at);
    if (this.request) {
      this.request.target = at;
      return;
    }
    this.salvo = undefined;
    this.last = at;
    if (this.trial) {
      const result = this.trial.tap(at, en);
      if (result === 'spent') this.message = en ? 'That unit has already moved or acted.' : 'この部隊は移動済みか行動済みです。';
      if (result === 'blocked') this.message = en ? 'Choose an empty highlighted tile.' : '移動できる空きマスを選んでください。';
      return;
    }
    if (notes.hidden) {
      this.message = en ? 'Show your notes to edit them.' : '表示に戻すと編集できます。';
      return;
    }
    if (this.tool === 'route') {
      notes.append(at, this.startLine);
      this.startLine = false;
    } else if (this.tool === 'edit' || this.tool === 'erase') {
      const point = notes.find(this.editing ?? at);
      if (!point) {
        this.message = en ? 'Choose a marker or numbered waypoint.' : '印か経路の番号を選んでください。';
        return;
      }
      if (this.tool === 'erase') notes.change(point);
      else if (this.editing) {
        notes.change(point, at);
        this.editing = undefined;
      } else this.editing = at;
    } else if (this.tool !== 'virtual') notes.pin(at, this.tool);
  }
  private status(en: boolean) {
    const t = (ja: string, eng: string) => (en ? eng : ja);
    if (this.message) return this.message;
    if (this.trial) {
      const { steps, selected, choices } = this.trial;
      const names = en ? englishUnitNames : japaneseUnitNames;
      if (selected) return `${names[selected.kind]} ${coord(selected.position)} · ${choices.length} ${t('候補から移動先を選択', 'destinations · choose a tile')}`;
      const step = steps.at(-1);
      if (!step) return t('自軍の部隊→空きマスの順に選択。複数の部隊を試せます。', 'Choose one of your units, then an empty tile. Repeat for other units.');
      const { forecast: f } = step;
      const threats = f.enemies.length;
      const summary = en ? `Visible threats ${f.current} → ${threats}` : `視認中の脅威 ${f.current} → ${threats}部隊`;
      return `${names[step.unit.kind]} ${coord(step.unit.position)} → ${coord(step.target)} · ${summary} · ${f.actions.join(en ? ', ' : '・')}`;
    }
    if (this.notes?.hidden) return t('印と経路を非表示にしています。', 'Your markers and routes are hidden.');
    if (this.tool === 'edit') return this.editing ? t('移動先を選択', 'Choose the new position') : t('移す印か経路の番号を選択', 'Pick a marker or waypoint to move');
    if (this.tool === 'erase') return t('削除する印か経路の番号を選択', 'Pick a marker or waypoint to erase');
    if (this.tool === 'route')
      return this.startLine ? t('経路の出発点を選択', 'Pick the first waypoint') : t('次の地点を選択。別の経路は「新規」から。', 'Add a waypoint or choose New route.');
    return t('マスに印を配置。同じ印を押すと削除します。', 'Mark a tile. Repeat on the same marker to remove it.');
  }
  render(en: boolean) {
    const t = (ja: string, eng: string) => (en ? eng : ja);
    const allies = this.source?.allies;
    if (this.panel === 'goals') return this.notes!.goals.render(en);
    if (this.panel === 'march' && this.march) return this.march.render(en);
    if (this.request) return this.request.render(en, allies?.sent());
    const notes = this.notes!;
    const trial = this.trial;
    const names = labels(en);
    const button = (action: string, text: string, disabled = false) => `<button type="button" data-plan="${action}"${disabled ? ' disabled' : ''}>${text}</button>`;
    const toolsMarkup = trial
      ? ''
      : tools
          .map((tool) => {
            const icon = tool === 'attack' || tool === 'defend' || tool === 'rally' ? `<svg viewBox="-32 -32 64 64" aria-hidden="true">${symbol(tool)}</svg>` : '';
            return `<button type="button" data-plan="${tool}" aria-pressed="${tool === this.tool}">${icon}${names[tool]}</button>`;
          })
          .join('');
    const progress = trial ? `${trial.steps.length}${t('部隊', ' moves')}` : `${notes.ink.pins.length}${t('印', ' markers')} · ${notes.ink.routes.length}${t('経路', ' routes')}`;
    const history = trial
      ? trial.steps.map((s) => `${coord(s.unit.position)} → ${coord(s.target)}`)
      : [...notes.ink.pins.map((p) => names[p.kind] + ' ' + coord(p.at)), ...notes.ink.routes.map((r) => r.map(coord).join(' → '))];
    const current = trial?.summary(),
      other = trial?.summary(true);
    const report = (title: string, v: NonNullable<typeof current>) =>
      '<div><b>' +
      title +
      '</b> ' +
      v.moves +
      t('部隊', ' units') +
      ' · ' +
      t('脅威あり ', 'Exposed ') +
      v.exposed +
      ' · ' +
      t('最大被害計 ', 'Total max loss ') +
      v.damage +
      ' HP · ' +
      t('占領可 ', 'Can capture ') +
      v.captures +
      '</div>';
    const comparison = current && (current.moves || other) ? report(t('現在案', 'Current'), current) + (other ? report(t('比較案', 'Alternate'), other) : '') : '';
    const forecast = trial?.steps.at(-1)?.forecast;
    const salvos =
      forecast?.enemies
        .map((enemy, i) => {
          const show = this.salvo === i;
          const order = show ? simulateAttack(forecast, i)?.[0] : undefined;
          const result = order
            ? t('撃破率 ', 'KO ') +
              Math.round(order.chance * 100) +
              '% · ' +
              t('反撃最大 ', 'Max counter ') +
              order.counter +
              ' HP · ' +
              t('射点順 ', 'Firing order ') +
              order.order.map((at, j) => coord(order.origins[j]!) + '→' + coord(at)).join(' / ')
            : t('攻撃候補なし', 'No shot available');
          return button('salvo-' + i, t('連携を試算 ', 'Simulate ') + escapeHtml(enemy.text)) + (show ? '<div>' + result + '</div>' : '');
        })
        .join('') ?? '';
    const instructions = trial
      ? t(
          '各移動直後の試算を合計。同じ敵を重複して数える場合があります。視界は変わりません。閉じると両案を破棄します。',
          'Estimates after each move can count the same enemy twice. Fixed vision. Closing discards both plans.',
        )
      : t('印と経路は自軍だけに表示。対局と一緒に保存します。', 'Only your army sees these notes. They are saved with the match.');
    return `<section class="assist-detail plan-panel">
     <div class="plan-head"><strong>${trial ? t('仮想移動', 'Trial moves') : t('作戦計画', 'Plan')} · ${t('命令なし', 'No orders')}</strong><button data-assist="close" type="button">${t('閉じる', 'Close')}</button></div>
     ${trial ? '' : `<div class="plan-tools">${toolsMarkup}${button('goals', t('作戦目標', 'Objectives') + (this.progress ? ' ' + this.progress : ''))}${button('march', t('目的地予約', 'Destinations') + (this.reservations ? ' ' + this.reservations : ''))}${allies ? button('allies', allies.sent() ? t('同盟CPUに要請中', 'Request sent') : t('同盟CPUに要請', 'Request ally')) : ''}</div>`}
     <div class="plan-status" role="status">${!trial && this.last ? coord(this.last) + ' ' : ''}${escapeHtml(this.status(en))}</div>
     <div class="plan-tools">
       ${trial ? (other ? button('swap', t('案を入替', 'Swap plans')) : button('compare', t('残して別案を試す', 'Keep & try another'), !trial.steps.length)) : ''}
       ${this.tool === 'route' ? button('new', t('新規', 'New route'), this.startLine) : ''}
       ${button('undo', t('元に戻す', 'Undo'), trial ? !trial.steps.length : !notes.undoable)}
       ${button('clear', trial ? t('リセット', 'Reset') : t('全消去', 'Clear'), trial ? !trial.steps.length && !trial.selected : !notes.count)}
       ${trial ? '' : button('hide', notes.hidden ? t('表示', 'Show') : t('非表示', 'Hide'), !notes.count)}
     </div>
     ${comparison}
     ${salvos ? '<div class="plan-tools">' + salvos + '</div>' : ''}
     ${history.length ? `<details><summary>${t('一覧', 'List')} · ${progress}</summary><ol>${history.map((item) => '<li>' + escapeHtml(item) + '</li>').join('')}</ol></details>` : ''}
     <small>${instructions}</small>
   </section>`;
  }
  paint(board: HTMLElement) {
    this.layer?.remove();
    // A parked hotseat board can have been cloned before the handoff.
    board.querySelector(':scope > .plan-layer')?.remove();
    const notes = this.notes,
      source = this.source;
    if (!notes || !source) return;
    const marker = this.panel === 'goals' ? notes.goals.target : this.request?.target;
    const objectives = this.request?.objectives ?? [];
    if (!objectives.length && this.panel !== 'march' && !marker && !this.trial && (!notes.count || notes.hidden || this.panel === 'goals' || this.request)) return;
    const { width, height } = source;
    const layer = document.createElement('div');
    layer.className = 'plan-layer presentation-effect';
    layer.setAttribute('aria-hidden', 'true');
    const rect = (p: Position, kind: string) => `<rect class="plan-${kind}" x="${p.x * 100 + 4}" y="${p.y * 100 + 4}" width="92" height="92" rx="7"/>`;
    const pins = notes.ink.pins.map((pin) => `<g class="plan-pin" transform="translate(${pin.at.x * 100 + 30} ${pin.at.y * 100 + 30})">${symbol(pin.kind)}</g>`).join('');
    const trial = this.trial;
    const march = this.panel === 'march' && this.march;
    const art = march
      ? (march.origin ? rect(march.origin, 'vacated') : '') + (march.target ? rect(march.target, 'source') : '') + (march.next ? rect(march.next, 'choice') : '')
      : marker
        ? rect(marker, 'source')
        : trial
          ? [
              ...trial.steps.map((s) => rect(s.unit.position, 'vacated') + line([s.unit.position, s.target])),
              ...trial.choices.map((p) => rect(p, 'choice')),
              trial.selected ? rect(trial.selected.position, 'source') : '',
            ].join('')
          : this.request
            ? ''
            : notes.ink.routes.map(line).join('') + pins + (this.editing ? rect(this.editing, 'source') : '');
    const flags = objectives
      .map(
        ({ target: p, army }) =>
          `<g class="ally-flag" transform="translate(${p.x * 100 + 12 + (army - 1) * 25} ${p.y * 100 + 16})"><circle r="14" fill="#153246"/><text fill="#fff" font-size="24" y="8" text-anchor="middle">${army}</text></g>`,
      )
      .join('');
    layer.innerHTML = `<svg viewBox="0 0 ${width * 100} ${height * 100}" preserveAspectRatio="none" class="plan-drawing">${art}${flags}</svg>`;
    trial?.steps.forEach(({ unit, target }, i) => {
      const origin = board.querySelector(`[data-x="${unit.position.x}"][data-y="${unit.position.y}"] .unit`);
      const ghost = document.createElement('span');
      ghost.className = 'plan-ghost';
      ghost.style.cssText = `left:${(target.x / width) * 100}%;top:${(target.y / height) * 100}%;width:${100 / width}%;height:${100 / height}%`;
      if (origin) ghost.append(origin.cloneNode(true));
      ghost.dataset.step = String(i + 1);
      layer.append(ghost);
    });
    board.append(layer);
    this.layer = layer;
  }
}
