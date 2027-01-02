import { unitStats } from '../game/units';
import { manhattanDistance } from '../game/terrain';
import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import { observeFourArmy } from '../game/fourArmyEngine';
import { allyAssignments, requestKinds, type AllyRequest } from '../ai/allyRequest';
import type { FourArmyControllers } from '../game/fourArmyControl';
import type { FourArmyCommand, FourArmyObservation, FourArmyState } from '../game/fourArmyEngine';
import type { FourArmyId } from '../game/fourArmyFoundation';
import { alliedArmies } from '../game/smallBattle';
import type { Position } from '../game/types';

import { escapeHtml } from './escapeHtml';
import type { Signal, History, JointRecord } from '../game/jointRecord';
interface Report {
  signal: Signal;
  units: Set<string>;
  near: boolean;
  finished: boolean;
  achieved: boolean;
  arrived: number;
}
const active = (signal: Signal, round: number) => signal.start <= round && round <= signal.deadline;

// These are private planning aids. Only the recipient's actual actions enter
// the command stream. The editor never receives other senders' preferences.
class Assignments {
  pending = new Map<FourArmyId, Signal>();
  reports = new Map<FourArmyId, Report>();
  forCpu(actor: FourArmyId, state: FourArmyState): AllyRequest[] {
    const requests = [...this.pending].flatMap(([from, signal]) =>
      signal.to === actor && active(signal, state.round.round) ? [{ from, kind: signal.kind, target: { ...signal.target } }] : [],
    );
    if (requests.some((r) => !this.reports.has(r.from) || this.reports.get(r.from)?.finished)) {
      const result = observeFourArmy(state, actor);
      if (result.ok) {
        const o = result.value;
        const view = fourArmyPlanningView(o);
        const own = view.units.filter((u) => o.units.some((v) => v.id === u.id && v.owner === actor));
        for (const r of requests) this.reports.set(r.from, { signal: this.pending.get(r.from)!, units: new Set(), near: false, finished: false, achieved: false, arrived: 0 });
        allyAssignments(view, own, requests, (from, id) => this.reports.get(from)?.units.add(id));
      }
    }
    return requests;
  }
  advance(command: FourArmyCommand, state: FourArmyState, round: number, log: (from: FourArmyId, row: History) => void) {
    for (const [from, request] of this.pending) {
      const { to } = request;
      const report = this.reports.get(from);
      const executing = command.actor === to && active(request, round);
      if (report && executing && !report.finished) {
        const observation = observeFourArmy(state, from);
        const target = report.signal.target;
        if (observation.ok) {
          const o = observation.value;
          const at = (p: Position) => Math.abs(p.x - target.x) + Math.abs(p.y - target.y);
          const unitDistances = o.units.flatMap((u) => (u.owner === to && report.units.has(u.id) && u.position ? [at(u.position)] : []));
          report.arrived = unitDistances.filter((d) => d <= 1).length;
          report.near ||= report.arrived > 0;
          const visible = o.visible.some((p) => at(p) === 0);
          const held = visible && o.board.terrain[target.y]?.[target.x]?.owner === to;
          const hostile = o.units.some((u) => u.position && at(u.position) === 0 && !alliedArmies(o.match, from, u.owner));
          const defend = report.signal.kind === 'defend' || report.signal.kind === 'cover';
          if (report.signal.kind === 'support') report.achieved = report.near;
          else if (defend) report.achieved = command.type === 'endTurn' && visible && !hostile && report.arrived > 0;
          else report.achieved = visible && (held || unitDistances.includes(0));
        }
        report.finished = command.type === 'endTurn';
      }
      if (executing && command.type === 'endTurn') {
        log(from, { to, round, kind: request.kind, target: request.target, achieved: report?.achieved ?? false, arrived: report?.arrived ?? 0, assigned: report?.units.size ?? 0 });
        request.turns--;
        if (request.next && report?.achieved && request.turns > 0 && round < request.deadline) {
          request.target = request.next;
          delete request.next;
          request.start = round + 1;
          this.reports.delete(from);
        }
      }
      if (state.outcome.type !== 'ongoing' || !state.alive.includes(from) || !state.alive.includes(to) || request.turns === 0 || state.round.round > request.deadline)
        this.pending.delete(from);
    }
  }
}
export class AllyRequests {
  private history = new Map<FourArmyId, History[]>();
  private boxes = new Map<FourArmyId, Assignments>();
  save(controls: FourArmyControllers): JointRecord[] {
    const senders = new Set([...this.history.keys(), ...[...this.boxes.values()].flatMap((b) => [...b.pending.keys()])]);
    return structuredClone(
      [...senders].flatMap((from) => {
        if (controls[from] !== 'human') return [];
        const pending = [...this.boxes.values()].flatMap((b) => b.pending.get(from) ?? []).filter((r) => controls[r.to] === 'cpu');
        const history = (this.history.get(from) ?? []).filter((r) => controls[r.to] === 'cpu');
        return pending.length || history.length ? [{ from, pending, history }] : [];
      }),
    );
  }
  restore(rows: JointRecord[] = []) {
    this.boxes.clear();
    this.history.clear();
    for (const { from, pending, history } of structuredClone(rows)) {
      this.history.set(from, history);
      for (const signal of pending) this.box(signal.to).pending.set(from, signal);
    }
  }
  private box(to: FourArmyId) {
    let b = this.boxes.get(to);
    if (!b) {
      b = new Assignments();
      this.boxes.set(to, b);
    }
    return b;
  }
  forCpu(actor: FourArmyId, state: FourArmyState) {
    return this.boxes.get(actor)?.forCpu(actor, state) ?? [];
  }
  // An endTurn can advance the round and reorder the next round's armies.
  advance(command: FourArmyCommand, state: FourArmyState, round = state.round.round) {
    for (const box of this.boxes.values())
      box.advance(command, state, round, (from, row) => {
        this.history.set(from, [row, ...(this.history.get(from) ?? [])].slice(0, 12));
      });
  }
  planning(o: FourArmyObservation, controllers: FourArmyControllers, current: () => boolean) {
    const from = o.viewer;
    const allies = o.alive.filter((a) => a !== from && controllers[a] === 'cpu' && alliedArmies(o.match, from, a));
    if (!allies.length || controllers[from] !== 'human') return;
    const sent = (to: FourArmyId) => this.box(to).pending.get(from);
    const first = () => allies.map(sent).find(Boolean);
    return {
      sent: first,
      edit: (goals: { at: Position; title: string }[] = []) =>
        new RequestEditor(
          allies,
          o.round,
          o.match?.roundLimit ?? Number.MAX_SAFE_INTEGER,
          this.history.get(from) ?? [],
          first(),
          (to, signal) => {
            if (!current() || !allies.includes(to)) return;
            const box = this.box(to);
            if (signal) {
              const { x, y } = signal.target;
              if (signal.next && !o.board.terrain[signal.next.y]?.[signal.next.x]) return;
              if (!Number.isInteger(x) || !Number.isInteger(y) || !o.board.terrain[y]?.[x]) return;
              box.pending.set(from, structuredClone(signal));
            } else box.pending.delete(from);
            box.reports.delete(from);
          },
          (to) => this.box(to).reports.get(from),
          goals,
          sent,
          (army, target) =>
            Math.min(
              ...o.units.flatMap((u) =>
                u.owner === army && u.position ? [Math.ceil(Math.max(0, manhattanDistance(u.position, target) - 1) / Math.max(1, unitStats[u.kind].movement))] : [],
              ),
            ),
        ),
    };
  }
}

export class RequestEditor {
  private timing = 0;
  private duration = 1;
  private to: FourArmyId;
  private kind: AllyRequest['kind'] = 'attack';
  target?: Position;
  constructor(
    private allies: FourArmyId[],
    private round: FourArmyObservation['round'],
    private limit: number,
    private history: History[],
    sent: Signal | undefined,
    private update: (to: FourArmyId, signal?: Signal) => void,
    private report: (to: FourArmyId) => Report | undefined = () => undefined,
    private goals: { at: Position; title: string }[] = [],
    private lookup: (to: FourArmyId) => Signal | undefined = () => undefined,
    private arrival: (army: FourArmyId, target: Position) => number = () => Infinity,
  ) {
    this.to = sent?.to ?? allies[0]!;
    this.select(sent);
  }
  private select(task?: Signal) {
    this.target = task?.target;
    this.kind = task?.kind ?? 'attack';
    this.duration = task?.turns ?? 1;
    this.timing = Math.max(0, (task?.start ?? 0) - this.round.round);
  }
  get objectives() {
    return this.allies.flatMap((a) => {
      const target = this.lookup(a)?.target;
      return target ? [{ target, army: Number(a.slice(-1)) }] : [];
    });
  }
  private schedule(to: FourArmyId) {
    const offset = this.timing || Number(this.round.order.indexOf(to) < this.round.index);
    const start = this.round.round + offset;
    const deadline = Math.min(this.limit, start + this.duration - 1);
    return { start, deadline, turns: deadline - start + 1 };
  }
  private submit(recipients: FourArmyId[]) {
    if (!this.target || recipients.some((a) => this.schedule(a).turns < 1)) return;
    for (const to of recipients) this.update(to, { to, target: this.target, kind: this.kind, ...this.schedule(to) });
  }
  private assignments() {
    const goals = this.goals.filter((g, i, all) => i === all.findIndex((x) => x.at.x === g.at.x && x.at.y === g.at.y));
    const armies = this.allies;
    if (armies.length !== 2 || goals.length < 2) return;
    const a = armies[0]!,
      b = armies[1]!,
      first = goals[0]!.at,
      second = goals[1]!.at;
    const cost = (x: Position, y: Position) => this.arrival(a, x) + this.arrival(b, y);
    const reverse = cost(second, first) < cost(first, second);
    return [
      { army: a, target: reverse ? second : first },
      { army: b, target: reverse ? first : second },
    ];
  }
  private sequence() {
    const first = this.goals[0]?.at;
    const next = this.goals.find((g) => g.at.x !== first?.x || g.at.y !== first?.y)?.at;
    if (!first || !next) return;
    return { target: first, next };
  }
  choose(action: string) {
    if (action === 'sequence') {
      const goals = this.sequence(),
        schedule = this.schedule(this.to);
      if (goals && schedule.turns >= 2) {
        this.update(this.to, { ...goals, ...schedule, kind: this.kind, to: this.to });
        this.select(this.lookup(this.to));
      }
    }
    const ally = this.allies.find((a) => action === a);
    const kind = requestKinds.find((k) => action === 'ask-' + k);
    if (ally) {
      this.to = ally;
      this.select(this.lookup(ally));
    }
    if (action === 'split-goals') {
      const split = this.assignments();
      if (split?.every((s) => this.schedule(s.army).turns > 0)) {
        for (const { army, target } of split) this.update(army, { to: army, target, kind: this.kind, ...this.schedule(army) });
        this.select(this.lookup(this.to));
      }
    }
    if (action === 'sync-all' && this.target && this.round.round + 1 <= this.limit) {
      this.timing = 1;
      this.submit(this.allies);
    }
    if (action === 'joint-all') this.submit(this.allies);
    if (kind) this.kind = kind;
    if (action === 'repeat') this.duration = 3;
    for (const n of [1, 2, 4, 5]) if (action === 'duration-' + n) this.duration = n;
    for (const n of [0, 1, 2]) if (action === 'start-' + n) this.timing = n;
    const goal = this.goals.find((_, i) => action === 'share-' + i);
    if (goal) this.target = { ...goal.at };
    if (action === 'send') this.submit([this.to]);
    if (action === 'withdraw') this.update(this.to);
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
    sent = this.lookup(this.to);
    const report = this.report(this.to);
    const interval = (s: { start: number; deadline: number }) => (s.start === s.deadline ? `R${s.start}` : `R${s.start}–${s.deadline}`);
    const sequence = this.sequence();
    const split = this.assignments();
    const eta = (a: FourArmyId, p: Position) => {
      const turns = this.arrival(a, p);
      return Number.isFinite(turns) ? t(' · 到着最短' + turns + '手番', ' · Earliest arrival ' + turns + ' turns') : t(' · 到着不明', ' · Arrival unknown');
    };
    const assignments = this.allies
      .map((a) => {
        const last = this.report(a);
        const live = this.lookup(a);
        const task = live ?? last?.signal;
        const outlook = !live
          ? ''
          : ' · ' +
            t('残り' + live.turns + '手番', live.turns + ' turns left') +
            ' · ' +
            (live.start > this.round.round
              ? t('開始待ち', 'Scheduled')
              : last?.achieved
                ? t('確保済み', 'Secured')
                : last?.arrived
                  ? t('現地展開', 'On site')
                  : live.turns === 1
                    ? t('最終手番・援護を確認', 'Last turn · check support')
                    : t('到着待ち', 'Awaiting arrival'));
        return task
          ? label(a) +
              ' · ' +
              names[task.kind] +
              ' ' +
              coord(task.target) +
              (task.next ? ' → ' + coord(task.next) : '') +
              ' · ' +
              interval(task) +
              ' · ' +
              (last
                ? (last.achieved ? t('達成', 'Achieved') : last.finished ? t('達成未確認', 'Unconfirmed') : t('対応中', 'Active')) + ' ' + last.arrived + '/' + last.units.size
                : t('返答待ち', 'Pending')) +
              outlook +
              (live ? eta(a, live.target) : '')
          : '';
      })
      .filter(Boolean);
    const completed = this.allies.filter((a) => this.report(a)?.achieved).length;
    const pending = this.allies.filter((a) => this.lookup(a) && !this.report(a)).length;
    const arrived = this.allies.reduce((sum, a) => sum + (this.report(a)?.arrived ?? 0), 0);
    const assigned = this.allies.reduce((sum, a) => sum + (this.report(a)?.units.size ?? 0), 0);
    const response = report
      ? [
          label(report.signal.to),
          names[report.signal.kind],
          coord(report.signal.target),
          report.units.size ? t('受諾・割当 ' + report.units.size + '部隊', 'Accepted · assigned ' + report.units.size) : t('割当なし', 'No assignment'),
          report.achieved ? t('目標達成', 'Objective achieved') : t('達成未確認', 'Objective unconfirmed'),
          t('目標付近 ', 'Near target ') + report.arrived + '/' + report.units.size,
          report.near ? t('目標付近で確認', 'Seen near target') : t('目標付近で未確認', 'Unconfirmed near target'),
          report.finished ? t('手番終了', 'Turn finished') : t('対応中', 'In progress'),
        ].join(' · ')
      : sent
        ? t('返答待ち', 'Pending')
        : '';
    const schedule = this.schedule(this.to);
    const timing = [0, 1, 2].map((n) => option('start-' + n, n === 0 ? t('各軍の次手番', 'Next turn') : 'R' + (this.round.round + n), this.timing === n)).join('');
    const duration = [1, 2, 3, 4, 5].map((n) => option(n === 3 ? 'repeat' : 'duration-' + n, t(n + '手番', n === 1 ? '1 turn' : n + ' turns'), this.duration === n)).join('');
    const history = this.history
      .map(
        (row) =>
          `<li>R${row.round} · ${label(row.to)} ${names[row.kind]} ${coord(row.target)} · ${row.achieved ? t('達成', 'Achieved') : t('達成未確認', 'Unconfirmed')} ${row.arrived}/${row.assigned}</li>`,
      )
      .join('');
    const status = sent ? `${t('要請中', 'Sent')} · ${label(sent.to)} ${names[sent.kind]} ${coord(sent.target)}` : t('要請なし', 'No request');
    return `<section class="assist-detail plan-panel">
      <div class="plan-head"><strong>${t('同盟CPUへの作戦要請', 'Request allied CPU')}</strong><button data-assist="close" type="button">${t('閉じる', 'Close')}</button></div>
      ${
        assignments.length
          ? `<section class="joint-progress"><strong>${t('達成 ', 'Achieved ')}${completed}/${assignments.length} · ${t('返答待ち ', 'Pending ')}${pending} · ${t('目標付近 ', 'Near target ')}${arrived}/${assigned}</strong>
      <ul>${assignments.map((line) => '<li>' + line + '</li>').join('')}</ul></section>`
          : ''
      }
      <div class="plan-tools">${this.allies.map((a) => option(a, label(a), a === this.to)).join('')}</div>
      <div class="plan-tools">${requestKinds.map((k) => option('ask-' + k, names[k], k === this.kind)).join('')}</div>
      <div class="plan-tools">${t('開始', 'Start')}${timing}</div>
      <div class="plan-tools">${t('期限', 'Duration')}${duration}</div>
      <small>${schedule.turns > 0 ? label(this.to) + ' · ' + interval(schedule) + (schedule.turns < this.duration ? t('（対局期限まで）', ' (match limit)') : '') : t('対局期限を超えています。', 'Past the match limit.')}</small>
      <div class="plan-tools">${this.goals.map((g, i) => option('share-' + i, t('目標 ', 'Objective ') + escapeHtml(g.title) + ' ' + coord(g.at), this.target?.x === g.at.x && this.target.y === g.at.y)).join('')}</div>
      ${sequence ? `<button type="button" data-plan="sequence" ${schedule.turns >= 2 ? '' : 'disabled'}>${t('達成後に次の目標へ（2手番以上・要請更新）', 'Advance after success (2+ turns, replaces request)')} ${coord(sequence.target)} → ${coord(sequence.next)}</button>` : ''}
      ${this.allies.length > 1 ? `<button type="button" data-plan="joint-all" ${this.target && this.allies.every((a) => this.schedule(a).turns > 0) ? '' : 'disabled'}>${t('全同盟CPUに同じ目標を要請（個別要請を更新）', 'Assign this objective to all allies (replace individual orders)')}</button>` : ''}
      ${this.allies.length > 1 && this.target && this.round.round < this.limit ? `<button type="button" data-plan="sync-all">${t('全軍の要請を次ラウンド開始に揃える', 'Replace allied orders · start together next round')}</button>` : ''}
      ${split ? `<small>${split.map((s) => label(s.army) + coord(s.target) + eta(s.army, s.target)).join(' / ')}</small><button type="button" data-plan="split-goals" ${split.every((s) => this.schedule(s.army).turns > 0) ? '' : 'disabled'}>${t('先頭2目標を分担（要請を更新）', 'Split first two objectives (replace orders)')}</button>` : ''}
      <small>${t('到着は視認できる部隊の移動力と直線距離による目安です。', 'Arrival estimates use visible troops and ignore terrain.')}</small>
      <div class="plan-status" role="status">${status}${sent ? ' · ' + interval(sent) + ' · ' + t('残り' + sent.turns + '手番', sent.turns === 1 ? '1 turn left' : sent.turns + ' turns left') : ''}<br>${response ? response + '<br>' : ''}${this.target ? t('指定地点', 'Target') + ' ' + coord(this.target) : t('盤面で地点を選んでください。', 'Choose a tile on the board.')}</div>
      <div class="plan-tools"><button type="button" data-plan="send" ${this.target && schedule.turns > 0 ? '' : 'disabled'}>${sent ? t('要請を変更', 'Update request') : t('要請する', 'Send request')}</button>
      ${sent ? `<button type="button" data-plan="withdraw">${t('取り消す', 'Withdraw')}</button>` : ''}
      <button type="button" data-plan="back">${t('作戦計画へ', 'Back to plan')}</button></div>
      ${history ? `<details><summary>${t('作戦履歴（直近12手番）', 'Operation history (last 12 turns)')}</summary><ol>${history}</ol></details>` : ''}
      <small>${t('協同攻撃・防衛増援は最大2部隊。他は1部隊。開始ラウンドを選ぶと各軍が同じラウンドから優先します。状況により応じられない場合があります。要請と履歴は対局記録に保存します。', 'Joint attack and reinforced defense request up to two units. Choose a round to coordinate allies. Responses depend on the situation. Requests and history are saved with the match.')}</small>
    </section>`;
  }
}
