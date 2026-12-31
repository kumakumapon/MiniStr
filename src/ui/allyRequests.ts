import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import { observeFourArmy } from '../game/fourArmyEngine';
import { allyAssignments, requestKinds, type AllyRequest } from '../ai/allyRequest';
import type { FourArmyControllers } from '../game/fourArmyControl';
import type { FourArmyCommand, FourArmyObservation, FourArmyState } from '../game/fourArmyEngine';
import type { FourArmyId } from '../game/fourArmyFoundation';
import { alliedArmies } from '../game/smallBattle';
import type { Position } from '../game/types';

import { escapeHtml } from './escapeHtml';
interface Signal {
  turns?: number;
  to: FourArmyId;
  kind: AllyRequest['kind'];
  target: Position;
}

// These are private planning aids. Only the recipient's actual actions enter
// the command stream. The editor never receives other senders' preferences.
export class AllyRequests {
  private pending = new Map<FourArmyId, Signal>();
  private reports = new Map<FourArmyId, { signal: Signal; units: Set<string>; near: boolean; finished: boolean }>();
  forCpu(actor: FourArmyId, state?: FourArmyState): AllyRequest[] {
    const requests = [...this.pending].flatMap(([from, { to, kind, target }]) => (to === actor ? [{ from, kind, target: { ...target } }] : []));
    if (state && requests.some((r) => !this.reports.has(r.from) || this.reports.get(r.from)?.finished)) {
      const result = observeFourArmy(state, actor);
      if (result.ok) {
        const o = result.value;
        const view = fourArmyPlanningView(o);
        const own = view.units.filter((u) => o.units.some((v) => v.id === u.id && v.owner === actor));
        for (const r of requests) this.reports.set(r.from, { signal: this.pending.get(r.from)!, units: new Set(), near: false, finished: false });
        allyAssignments(view, own, requests, (from, id) => this.reports.get(from)?.units.add(id));
      }
    }
    return requests;
  }
  advance(command: FourArmyCommand, state: FourArmyState) {
    for (const [from, { to }] of this.pending) {
      const report = this.reports.get(from);
      if (report && command.actor === to) {
        const observation = observeFourArmy(state, from);
        const target = report.signal.target;
        if (
          observation.ok &&
          observation.value.units.some((u) => u.owner === to && report.units.has(u.id) && u.position && Math.abs(u.position.x - target.x) + Math.abs(u.position.y - target.y) <= 1)
        )
          report.near = true;
        report.finished = command.type === 'endTurn';
      }
      const request = this.pending.get(from)!;
      if (
        command.type === 'endTurn' &&
        command.actor === to &&
        (request.turns ?? 1) > 1 &&
        state.outcome.type === 'ongoing' &&
        state.alive.includes(from) &&
        state.alive.includes(to)
      ) {
        request.turns = request.turns! - 1;
        continue;
      }
      if (state.outcome.type !== 'ongoing' || !state.alive.includes(from) || !state.alive.includes(to) || (command.type === 'endTurn' && command.actor === to))
        this.pending.delete(from);
    }
  }
  planning(o: FourArmyObservation, controllers: FourArmyControllers, current: () => boolean) {
    const from = o.viewer;
    const allies = o.alive.filter((a) => a !== from && controllers[a] === 'cpu' && alliedArmies(o.match, from, a));
    if (!allies.length || controllers[from] !== 'human') return;
    return {
      sent: () => this.pending.get(from),
      edit: (goals: { at: Position; title: string }[] = []) =>
        new RequestEditor(
          allies,
          this.pending.get(from),
          (signal) => {
            if (!current()) return;
            if (signal) {
              const { x, y } = signal.target;
              if (!Number.isInteger(x) || !Number.isInteger(y) || !o.board.terrain[y]?.[x]) return;
              this.pending.set(from, structuredClone(signal));
            } else this.pending.delete(from);
            this.reports.delete(from);
          },
          () => this.reports.get(from),
          goals,
        ),
    };
  }
}

export class RequestEditor {
  private repeat = false;
  private to: FourArmyId;
  private kind: AllyRequest['kind'];
  target?: Position;
  constructor(
    private allies: FourArmyId[],
    sent: Signal | undefined,
    private update: (signal?: Signal) => void,
    private report: () => { signal: Signal; units: Set<string>; near: boolean; finished: boolean } | undefined = () => undefined,
    private goals: { at: Position; title: string }[] = [],
  ) {
    this.repeat = (sent?.turns ?? 1) > 1;
    this.to = sent?.to ?? allies[0]!;
    this.kind = sent?.kind ?? 'attack';
    this.target = sent?.target;
  }
  choose(action: string) {
    const ally = this.allies.find((a) => action === a);
    const kind = requestKinds.find((k) => action === 'ask-' + k);
    if (ally) this.to = ally;
    if (kind) this.kind = kind;
    if (action === 'repeat') this.repeat = !this.repeat;
    const goal = this.goals.find((_, i) => action === 'share-' + i);
    if (goal) this.target = { ...goal.at };
    if (action === 'send' && this.target) this.update({ to: this.to, kind: this.kind, target: this.target, turns: this.repeat ? 3 : 1 });
    if (action === 'withdraw') this.update();
  }
  render(en: boolean, sent?: Signal) {
    const t = (ja: string, eng: string) => (en ? eng : ja);
    const label = (a: FourArmyId) => t('第' + a.slice(-1) + '軍', 'Army ' + a.slice(-1));
    const names = {
      joint: t('協同攻撃', 'Joint attack'),
      cover: t('防衛増援', 'Reinforce defense'),
      attack: t('攻撃', 'Attack'),
      defend: t('防衛', 'Defend'),
      support: t('支援', 'Support'),
    };
    const option = (id: string, name: string, selected: boolean) => `<button type="button" data-plan="${id}" aria-pressed="${selected}">${name}</button>`;
    const coord = (p: Position) => `(${p.x + 1}, ${p.y + 1})`;
    const report = this.report();
    const response = report
      ? [
          label(report.signal.to),
          names[report.signal.kind],
          coord(report.signal.target),
          report.units.size ? t('受諾・割当 ' + report.units.size + '部隊', 'Accepted · assigned ' + report.units.size) : t('割当なし', 'No assignment'),
          report.near ? t('目標付近で確認', 'Seen near target') : t('目標付近で未確認', 'Unconfirmed near target'),
          report.finished ? t('手番終了', 'Turn finished') : t('対応中', 'In progress'),
        ].join(' · ')
      : sent
        ? t('返答待ち', 'Pending')
        : '';
    const status = sent ? `${t('要請中', 'Sent')} · ${label(sent.to)} ${names[sent.kind]} ${coord(sent.target)}` : t('要請なし', 'No request');
    return `<section class="assist-detail plan-panel">
      <div class="plan-head"><strong>${t('同盟CPUへの作戦要請', 'Request allied CPU')}</strong><button data-assist="close" type="button">${t('閉じる', 'Close')}</button></div>
      <div class="plan-tools">${this.allies.map((a) => option(a, label(a), a === this.to)).join('')}</div>
      <div class="plan-tools">${requestKinds.map((k) => option('ask-' + k, names[k], k === this.kind)).join('')}</div>
      <div class="plan-tools">${option('repeat', t('3手番継続', 'Repeat for 3 turns'), this.repeat)}${this.goals.map((g, i) => option('share-' + i, t('目標 ', 'Objective ') + escapeHtml(g.title) + ' ' + coord(g.at), this.target?.x === g.at.x && this.target.y === g.at.y)).join('')}</div>
      <div class="plan-status"  role="status">${status}${sent ? ' · ' + t('残り' + (sent.turns ?? 1) + '手番', (sent.turns ?? 1) + ' turns left') : ''}<br>${response ? response + '<br>' : ''}${this.target ? t('指定地点', 'Target') + ' ' + coord(this.target) : t('盤面で地点を選んでください。', 'Choose a tile on the board.')}</div>
      <div class="plan-tools"><button type="button" data-plan="send" ${this.target ? '' : 'disabled'}>${sent ? t('要請を変更', 'Update request') : t('要請する', 'Send request')}</button>
      ${sent ? `<button type="button" data-plan="withdraw">${t('取り消す', 'Withdraw')}</button>` : ''}
      <button type="button" data-plan="back">${t('作戦計画へ', 'Back to plan')}</button></div>
      <small>${t('協同攻撃・防衛増援は最大2部隊。他は1部隊。各軍1件。味方の次の手番で優先します。状況により応じられない場合があります。保存・再開の対象外です。', 'Joint attack and reinforced defense request up to two units. One request per sender for the ally’s next turn. A preference, not a guarantee. Not saved.')}</small>
    </section>`;
  }
}
