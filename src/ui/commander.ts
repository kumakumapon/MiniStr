import { crossingDistances } from '../ai/crossing';
import { positionKey } from '../game/terrain';
import { unitStats } from '../game/units';
import { isArmyPolicy, type ArmyPolicy } from '../game/armyPolicy';

import { forecastCombat } from '../game/combat';
import { captureProperty, propertyCaptureProgress } from '../game/commands';
import { isPropertyTerrainKind } from '../game/facilities';
import type { Position } from '../game/types';
import type { PlanningSnapshot } from './fieldPlan';
import { MarchPlan } from './marchPlan';

export function advanceRoute(view: PlanningSnapshot, line: Position[], members?: ReadonlySet<string>) {
  const march = new MarchPlan();
  for (const u of view.state.units) {
    if (!view.own.has(u.id) || !u.position || u.hasActed || u.hasMoved || (members && !members.has(u.id))) continue;
    const pos = u.position;
    const distance = (p: Position) => Math.abs(p.x - pos.x) + Math.abs(p.y - pos.y);
    const nearest = line.reduce((best, p, i) => (distance(p) <= distance(line[best]!) ? i : best), 0);
    const point = line[nearest];
    if (!point) continue;
    const next = line[nearest + 1];
    const target = distance(point) === 0 || (next && distance(next) < Math.abs(point.x - next.x) + Math.abs(point.y - next.y)) ? next : point;
    if (!target) continue;
    march.restore([[u.id, target]]);
    const destination = march.suggest(view, u.id).next;
    if (destination) return { type: 'move' as const, unitId: u.id, destination };
    const end = line.at(-1)!;
    if (target !== end) {
      march.restore([[u.id, end]]);
      const detour = march.suggest(view, u.id).next;
      if (detour) return { type: 'move' as const, unitId: u.id, destination: detour };
    }
  }
}

export type Mission = 'march' | 'capture' | 'guard' | 'engage';
export function missionOrder(view: PlanningSnapshot, line: Position[], members: ReadonlySet<string> | undefined, mission: Mission) {
  const end = line.at(-1);
  if (!end || mission === 'march') return advanceRoute(view, line, members);
  const { state, own } = view;
  const distance = (p: Position) => Math.abs(p.x - end.x) + Math.abs(p.y - end.y);
  const selected = state.units.filter((u) => own.has(u.id) && u.position && !u.hasActed && (!members || members.has(u.id)));
  const tile = state.board.terrain[end.y]?.[end.x];
  if (mission === 'capture') {
    if (!tile || tile.owner === state.activePlayer || !isPropertyTerrainKind(tile.kind)) return;
    const occupier = selected.find((u) => u.position && distance(u.position) === 0 && captureProperty(state, u.id).ok);
    if (occupier) return { type: 'capture' as const, unitId: occupier.id };
  }
  const shots = [];
  for (const u of selected)
    for (const target of state.units) {
      if (!target.position || target.owner === u.owner || (mission === 'guard' && distance(target.position) > 3)) continue;
      for (const weaponSlot of [0, 1] as const) {
        const f = forecastCombat(state, u, target, weaponSlot);
        if (!f.ok) continue;
        const { incoming, outgoing } = f.value;
        if (outgoing.max === 0 || (incoming.max >= u.hp && outgoing.min < target.hp)) continue;
        const score = Math.min(outgoing.min, target.hp) - incoming.max + (distance(target.position) === 0 ? 100 : 0) + (outgoing.min >= target.hp ? 30 : 0);
        if (score > 0) shots.push({ score, order: { type: 'attack' as const, unitId: u.id, targetId: target.id, weaponSlot } });
      }
    }
  if (shots.length) return shots.sort((a, b) => b.score - a.score)[0]!.order;
  const movers = new Set(
    selected.filter((u) => (mission === 'capture' ? propertyCaptureProgress({}, u).power > 0 : mission !== 'guard' || distance(u.position!) > 1)).map((u) => u.id),
  );
  return advanceRoute(view, line, movers);
}

interface Order {
  type: string;
}
export interface CommandPost<C extends Order> {
  match: object;
  army: string;
  legacy?: boolean;
  ready: number;
  observe?(): PlanningSnapshot | undefined;
  targets?: Position[][];
  advance?(line: Position[], members: ReadonlySet<string> | undefined, mission: Mission): C | undefined;
  groups?: readonly { name: string; members: readonly string[] }[];
  current(): boolean;
  plan(policy: ArmyPolicy, members?: ReadonlySet<string>): Promise<C | undefined>;
  cancel(): void;
  apply(command: C): boolean | Promise<boolean>;
  scene?(): boolean;
}
interface Task {
  path: string;
  mission: Mission;
  group?: string;
  report: string;
}
const tasks = new WeakMap<object, Map<string, Task[]>>();
export function missionList(match: object, army: string) {
  let map = tasks.get(match);
  if (!map) {
    map = new Map();
    tasks.set(match, map);
  }
  let list = map.get(army);
  if (!list) {
    list = [];
    map.set(army, list);
  }
  return list;
}
export function taskState(view: PlanningSnapshot | undefined, line: Position[], mission: Mission, members?: ReadonlySet<string>) {
  const goal = line.at(-1);
  if (!goal || !view) return 'interrupted';
  const distance = (pos: Position) => Math.abs(pos.x - goal.x) + Math.abs(pos.y - goal.y);
  const own = view.state.units.filter((u) => view.own.has(u.id) && (!members || members.has(u.id)));
  const tile = view.state.board.terrain[goal.y]?.[goal.x];
  if (mission === 'capture') {
    if (!tile || !isPropertyTerrainKind(tile.kind)) return 'invalid';
    if (tile.owner === view.state.activePlayer) return 'complete';
    if (!own.some((u) => propertyCaptureProgress({}, u).power > 0)) return 'noInfantry';
  }
  if (!own.length) return 'missing';
  if (mission !== 'capture' && own.some((u) => u.position && distance(u.position) <= (mission === 'guard' ? 1 : 0))) {
    if (mission !== 'guard') return 'complete';
    if (!view.state.units.some((u) => u.owner !== view.state.activePlayer && u.position && distance(u.position) <= 1)) return 'holding';
  }
  return 'active';
}
const policies = new WeakMap<object, Map<string, ArmyPolicy>>();
// Never allow the planner to pass control, retire a side or edit future arrivals.
const administrative = new Set(['surrender', 'resume', 'cancelReservation', 'reserve', 'endTurn']);
type Result = 'done' | 'stopped' | 'failed' | 'limit' | 'single';
export async function delegate<C extends Order>(
  post: CommandPost<C>,
  policy: ArmyPolicy,
  single: boolean,
  signal: AbortSignal,
  progress: (count: number, command: C) => void,
  members?: ReadonlySet<string>,
): Promise<Result> {
  const current = () => !signal.aborted && post.current();
  const stop = () => post.cancel();
  const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const limit = Math.max(30, 3 * post.ready + 10);
  signal.addEventListener('abort', stop);
  try {
    for (let i = 0; i < limit; i++) {
      if (!current()) return 'stopped';
      const selected = post.legacy ? 'balanced' : policy;
      const command = await (members ? post.plan(selected, members) : post.plan(selected));
      if (!current() || !command) return 'stopped';
      if (command.type === 'endTurn') return 'done';
      // Never spend shared funds or move another group's passengers.
      if (
        members &&
        (!('unitId' in command) || typeof command.unitId !== 'string' || !members.has(command.unitId) || !['move', 'attack', 'capture', 'wait', 'ambush'].includes(command.type))
      )
        return 'done';
      if (administrative.has(command.type) || !(await post.apply(command))) return 'failed';
      if (!current()) return 'stopped';
      progress(i + 1, command);
      if (single) return 'single';
      await delay(340);
      while (current() && post.scene?.()) await delay(80);
    }
    return 'limit';
  } catch {
    return 'failed';
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

type MissionResult = ReturnType<typeof taskState> | 'reserved' | 'failed' | 'limit';
/** A batch sees only the current observation. Units committed earlier in this
 * batch cannot be redirected, including an existing garrison at its post. */
export async function runMissions<C extends Order>(
  post: CommandPost<C>,
  queue: readonly Task[],
  signal: AbortSignal,
  progress: (task: Task, index: number, count: number) => void,
  finish: (task: Task, index: number, result: MissionResult, count: number, replacement?: string) => void,
  options: { replace?: boolean; chain?: boolean } = {},
) {
  const reserved = new Set<string>();
  const advance = post.advance;
  if (!advance) return;
  for (const [index, task] of queue.entries()) {
    if (signal.aborted || !post.current()) return;
    const line = post.targets?.find((l) => JSON.stringify(l) === task.path);
    const group = post.groups?.find((g) => g.name === task.group);
    const view = post.observe?.();
    if (!line?.length || !view || (task.group !== undefined && !group && !options.replace)) {
      finish(task, index, 'interrupted', 0);
      if (options.chain) return;
      continue;
    }
    let assigned = task.group === undefined ? view.own : new Set(group?.members);
    let replacement: string | undefined;
    const current = taskState(view, line, task.mission, assigned);
    if (options.replace && task.group !== undefined && (current === 'missing' || current === 'noInfantry' || current === 'active')) {
      const ready = view.state.units.filter(
        (u) => view.own.has(u.id) && u.position && !reserved.has(u.id) && !u.hasActed && !u.hasMoved && (task.mission !== 'capture' || propertyCaptureProgress({}, u).power > 0),
      );
      if (!ready.some((u) => assigned.has(u.id))) {
        const protectedIds = new Set(post.groups?.flatMap((g) => (queue.slice(index + 1).some((next) => next.group === g.name) ? g.members : [])));
        const goal = line.at(-1)!;
        const best = ready
          .filter((u) => !protectedIds.has(u.id))
          .map((u) => ({ id: u.id, turns: Math.ceil((crossingDistances(view.state, u.kind, [goal]).get(positionKey(u.position!)) ?? Infinity) / unitStats[u.kind].movement) }))
          .filter((x) => Number.isFinite(x.turns))
          .sort((a, b) => a.turns - b.turns)[0];
        if (best) {
          replacement = best.id;
          assigned = new Set([best.id]);
        }
      }
    }
    const available = new Set([...assigned].filter((id) => view.own.has(id) && !reserved.has(id)));
    const assess = () => taskState(post.observe?.(), line, task.mission, assigned);
    const initial = assess();
    if (!available.size && initial === 'active') {
      finish(task, index, 'reserved', 0);
      if (options.chain) return;
      continue;
    }
    let count = 0;
    progress(task, index, count);
    const result = await delegate(
      { ...post, plan: async () => (assess() === 'active' ? advance(line, available, task.mission) : undefined) },
      'balanced',
      false,
      signal,
      (n, c) => {
        if ('unitId' in c && typeof c.unitId === 'string') reserved.add(c.unitId);
        count = n;
        progress(task, index, n);
      },
      available,
    );
    if (signal.aborted || !post.current()) return;
    if (result === 'failed' || result === 'limit') {
      finish(task, index, result, count, replacement);
      return;
    }
    const goal = line.at(-1)!;
    const after = post.observe?.();
    for (const u of after?.state.units ?? []) {
      if (available.has(u.id) && u.position && Math.abs(u.position.x - goal.x) + Math.abs(u.position.y - goal.y) <= (task.mission === 'guard' ? 1 : 0)) reserved.add(u.id);
    }
    const final = assess();
    finish(task, index, final, count, replacement);
    if (options.chain && final !== 'complete' && final !== 'holding') return;
  }
}

/** A native modal blocks board orders during a request. It survives a board repaint,
 * but never a handoff, navigation, or a tab going into the background. */
export function openCommander<C extends Order>(post: CommandPost<C>, en: boolean, label: string, root: HTMLElement) {
  if (!post.current() || document.getElementById('commander')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'commander';
  dialog.setAttribute('aria-labelledby', 'commander-title');
  const t = (ja: string, eng: string) => (en ? eng : ja);
  dialog.innerHTML = `<header><strong id="commander-title">${t('指揮官モード', 'Commander mode')}</strong><span></span></header>
    <div class="commander-setup">
    <label>${t('自軍の方針', 'Army policy')}
      <select id="commander-policy">
        <option value="balanced">${t('均衡', 'Balanced')}</option>
        <option value="offensive">${t('攻勢', 'Offensive')}</option>
        <option value="defensive">${t('守勢', 'Defensive')}</option>
      </select>
    </label>
    <p class="commander-hint"></p>
    <p>${t('CPUが移動・戦闘・生産などを実行します。通常の命令として記録され、資金を使うことがあります。ターン終了は手動です。', 'The CPU can move, fight and spend funds on your behalf. Orders count normally. End the turn yourself.')}</p>
    <div class="commander-actions">
      <button type="button" data-delegate="one">${t('1命令を委任', 'Delegate one order')}</button>
      <button type="button" data-delegate="rest">${t('残りを委任', 'Delegate remaining orders')}</button>
    </div></div>
    <footer><output role="status"></output><button type="button" data-delegate="stop" autofocus></button></footer>`;
  dialog.querySelector('header span')!.textContent = label;
  const select = dialog.querySelector('select')!;
  const mission = document.createElement('select');
  mission.id = 'commander-mission';
  for (const [value, name] of [
    ['march', t('移動のみ', 'Move only')],
    ['capture', t('目標を占領', 'Capture target')],
    ['guard', t('目標を防衛', 'Guard target')],
    ['engage', t('交戦しながら進軍', 'Advance and engage')],
  ] as const)
    mission.add(new Option(name, value));
  const lines = post.targets ?? [];
  const destination = document.createElement('select');
  destination.id = 'commander-destination';
  destination.add(new Option(t('自動判断', 'Automatic'), ''));
  if (post.advance) {
    const field = document.createElement('label');
    field.append(t('進軍先', 'March to'), destination);
    lines.forEach((line, i) => {
      const at = (p: Position) => '(' + (p.x + 1) + ', ' + (p.y + 1) + ')';
      const title = line.length > 1 ? t('経路', 'Route') + ' ' + at(line[0]!) + ' → ' + at(line.at(-1)!) : t('目標', 'Target') + ' ' + at(line[0]!);
      destination.add(new Option(i + 1 + ' · ' + title, String(i)));
    });
    if (lines.length) {
      const task = document.createElement('label');
      task.append(t('指定任務', 'Mission'), mission);
      task.hidden = true;
      destination.onchange = () => {
        task.hidden = destination.value === '';
        select.disabled = !!post.legacy || !task.hidden;
      };
      select.parentElement!.after(field, task);
    }
    const help = document.createElement('small');
    help.textContent = lines.length
      ? t(
          '指定任務は経路の終点が目標です。防衛は周囲1マスで停止。交戦は視認済みの敵のみです。',
          'Missions target the last waypoint. Guards hold within one tile. Only visible enemies are engaged.',
        )
      : t('作戦計画にマーカー・地点付き目標・経路を記入すると進軍先を選べます。', 'Add a pin, located objective or route in Planning to choose a destination.');
    select.parentElement!.after(help);
  }
  const groups = post.groups?.filter((g) => g.members.length) ?? [];
  const scope = document.createElement('select');
  scope.id = 'commander-scope';
  scope.add(new Option(t('全軍', 'Entire army'), ''));
  groups.forEach((g, i) => scope.add(new Option(g.name + ' (' + g.members.length + ')', String(i))));
  if (groups.length) {
    const field = document.createElement('label');
    field.append(t('委任対象', 'Delegate to'), scope);
    select.parentElement!.before(field);
  }
  const selectedGroup = () => (scope.value === '' ? undefined : groups[Number(scope.value)]);
  const preview = document.createElement('div');
  preview.className = 'mission-preview';
  function draw() {
    preview.replaceChildren();
    const path = destination.value ? lines[Number(destination.value)] : undefined;
    const goal = path?.at(-1);
    if (!path || !goal) return;
    const view = post.observe?.();
    if (!view) return;
    const group = selectedGroup();
    const { width, height } = view.state.board;
    const units = view.state.units.filter((u) => u.position && view.own.has(u.id) && (!group || group.members.includes(u.id)));
    const ready = units.filter((u) => !u.hasMoved && !u.hasActed);
    const dot = (p: Position, color: string, r: number) => `<circle cx="${p.x + 0.5}" cy="${p.y + 0.5}" r="${r}" fill="${color}"/>`;
    preview.innerHTML = `<svg aria-hidden="true" viewBox="0 0 ${width} ${height}"><polyline points="${path.map((p) => [p.x + 0.5, p.y + 0.5].join(',')).join(' ')}" stroke="#ffdd78" fill="none" stroke-width=".23"/>${units.map((u) => dot(u.position!, ready.includes(u) ? '#82efca' : '#99a4aa', 0.39)).join('')}${dot(goal, '#ffcb48', 0.48)}</svg>`;
    preview.append(t('黄＝目標 ・ 緑＝未行動', 'Gold target · green ready') + ' ' + ready.length + '/' + units.length);
  }
  destination.addEventListener('change', draw);
  scope.addEventListener('change', draw);
  const hints = [
    t('攻撃と守りの機会を比較します。', 'Balances attacks with protection.'),
    t('被弾の危険があっても前進や攻撃を優先します。', 'Favors advances and attacks even when exposed.'),
    t('危険を避けながら自軍の防衛を重視します。', 'Favors protection and avoids exposure.'),
  ];
  const hint = dialog.querySelector<HTMLElement>('.commander-hint')!;
  const armyPolicies = policies.get(post.match) ?? new Map<string, ArmyPolicy>();
  policies.set(post.match, armyPolicies);
  select.disabled = !!post.legacy;
  select.value = post.legacy ? 'balanced' : (armyPolicies.get(post.army) ?? 'balanced');
  const update = () => {
    hint.textContent = post.legacy ? t('旧規則では均衡のみ選べます。', 'Legacy rules support Balanced only.') : (hints[select.selectedIndex] ?? '');
    if (selectedGroup())
      hint.textContent +=
        ' ' +
        t(
          '指定部隊の移動・攻撃・占領・待機・待伏せのみ。生産や輸送は手動です。',
          'Group orders cover movement, attacks, capture, wait and ambush. Produce and transport manually.',
        );
  };
  const rememberKey = () => (selectedGroup() ? JSON.stringify([post.army, selectedGroup()!.name]) : post.army);
  scope.onchange = () => {
    select.value = post.legacy ? 'balanced' : (armyPolicies.get(rememberKey()) ?? 'balanced');
    update();
  };
  select.onchange = update;
  update();
  const status = dialog.querySelector('output')!;
  const stop = dialog.querySelector<HTMLButtonElement>('[data-delegate="stop"]')!;
  const list = missionList(post.match, post.army);
  const keep = document.createElement('input');
  keep.type = 'checkbox';
  keep.id = 'commander-continue';
  const remember = document.createElement('label');
  remember.append(keep, t('次の手番もこの任務を選択（実行は手動）', 'Keep mission selected next turn (manual start)'));
  const manager = document.createElement('div');
  manager.className = 'commander-missions';
  const batch = document.createElement('button');
  batch.type = 'button';
  batch.id = 'mission-run';
  const batchOptions = document.createElement('div');
  const toggle = (label: string) => {
    const check = document.createElement('input');
    check.type = 'checkbox';
    const row = document.createElement('label');
    row.append(check, label);
    batchOptions.append(row);
    return check;
  };
  const replace = toggle(t('担当が動けない場合、未行動の自軍1部隊を今回だけ自動割当', 'Temporarily assign one ready unit if the group is unavailable'));
  const chain = toggle(t('達成・防衛確保時だけ次の任務へ進む', 'Continue only after completion or securing a defense'));
  const guidance = document.createElement('small');
  guidance.textContent = t('先に動いた部隊と目標の守備隊は、後の任務に回しません。', 'Later missions leave previously used units and guards in place.');
  const same = (a: Task, b: Task) => a.path === b.path && a.group === b.group && a.mission === b.mission;
  const remove = (task: Task) => {
    const i = list.findIndex((x) => same(x, task));
    if (i >= 0) list.splice(i, 1);
  };
  function selectTask(task: Task) {
    const index = lines.findIndex((l) => JSON.stringify(l) === task.path);
    const group = groups.findIndex((g) => g.name === task.group);
    if (index < 0 || (task.group !== undefined && group < 0)) {
      status.textContent = t('任務中断：目標またはグループが変更されました。', 'Interrupted: target or group changed.');
      return;
    }
    destination.value = String(index);
    destination.dispatchEvent(new Event('change'));
    mission.value = task.mission;
    scope.value = group < 0 ? '' : String(group);
    scope.dispatchEvent(new Event('change'));
    keep.checked = true;
    status.textContent = task.report;
  }
  function rememberTask(task: Task, preserve = false) {
    if (list.length >= 8 && !list.some((item) => same(item, task))) {
      status.textContent = t('任務は8件までです。', 'Maximum eight missions.');
      return false;
    }
    const old = list.findIndex((item) => same(item, task));
    if (preserve && old >= 0) list[old] = task;
    else {
      remove(task);
      list.unshift(task);
    }
    refresh();
    return true;
  }
  function refresh() {
    draw();
    manager.replaceChildren();
    batch.textContent = t('登録任務を上から連続実行', 'Run saved missions in order') + ' (' + list.length + '/8)';
    batchOptions.hidden = batch.hidden = guidance.hidden = !list.length;
    const snapshot = post.observe?.();
    const reserved = new Map<string, number>();
    for (const [rank, task] of list.entries()) {
      const n = lines.findIndex((l) => JSON.stringify(l) === task.path);
      const row = document.createElement('div');
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.textContent =
        rank +
        1 +
        '. ' +
        (task.group ?? t('全軍', 'Entire army')) +
        ' · ' +
        Array.from(mission.options).find((o) => o.value === task.mission)?.text +
        ' · ' +
        (destination.options[n + 1] && n >= 0 ? destination.options[n + 1]!.text : t('目標なし', 'No target'));
      choose.onclick = () => selectTask(task);
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = t('削除', 'Delete');
      del.onclick = () => {
        remove(task);
        keep.checked = false;
        refresh();
      };
      const detail = document.createElement('small');
      const stale = n < 0 || (task.group !== undefined && !post.groups?.some((g) => g.name === task.group));
      detail.textContent = stale ? t('要確認：目標またはグループなし', 'Check target or group') : task.report ? t('前回 · ', 'Last · ') + task.report : t('未実行', 'Not run');
      choose.append(detail);
      row.append(choose);
      for (const delta of [-1, 1]) {
        const move = document.createElement('button');
        move.type = 'button';
        move.disabled = !list[rank + delta];
        move.textContent = delta < 0 ? '↑' : '↓';
        move.setAttribute('aria-label', (delta < 0 ? t('優先順位を上げる', 'Raise priority') : t('優先順位を下げる', 'Lower priority')) + ' ' + (rank + 1));
        move.onclick = () => {
          list.splice(rank, 1);
          list.splice(rank + delta, 0, task);
          refresh();
          manager.children[rank + delta]?.querySelector('button')?.focus();
        };
        row.append(move);
      }
      const run = document.createElement('button');
      run.type = 'button';
      run.disabled = stale || (task.group !== undefined && !groups.some((g) => g.name === task.group));
      run.textContent = t('実行', 'Run');
      run.onclick = () => {
        if (running) return;
        selectTask(task);
        dialog.querySelector<HTMLButtonElement>('[data-delegate="rest"]')!.click();
      };
      if (snapshot && !stale && lines[n]) {
        const members = groups.find((g) => g.name === task.group)?.members;
        const state = taskState(snapshot, lines[n]!, task.mission, members ? new Set(members) : undefined);
        const ready = snapshot.state.units.filter((u) => snapshot.own.has(u.id) && u.position && !u.hasMoved && !u.hasActed && (!members || members.includes(u.id)));
        const eligible = ready.filter((u) => task.mission !== 'capture' || propertyCaptureProgress({}, u).power > 0);
        const overlap = new Set(eligible.flatMap((u) => (reserved.has(u.id) ? [reserved.get(u.id)!] : [])));
        const check = document.createElement('span');
        check.className = 'mission-check';
        const labels = {
          complete: t('達成済み', 'Complete'),
          holding: t('防衛中', 'Holding'),
          invalid: t('占領対象外', 'Not capturable'),
          missing: t('担当部隊なし', 'No units'),
          noInfantry: t('占領部隊なし', 'No capturer'),
          interrupted: t('要確認', 'Check mission'),
          active: eligible.length ? t('行動候補 ', 'Ready ') + eligible.length : t('行動候補なし', 'No ready units'),
        };
        check.textContent = labels[state];
        if (state === 'active') {
          const goal = lines[n]!.at(-1)!;
          const eta = Math.min(
            ...eligible.map((u) => Math.ceil((crossingDistances(snapshot.state, u.kind, [goal]).get(positionKey(u.position!)) ?? Infinity) / unitStats[u.kind].movement)),
          );
          if (eligible.length)
            check.append(Number.isFinite(eta) ? t(' · 最短到着 ' + eta + '手番', ' · Earliest arrival ' + eta + ' turns') : t(' · 陸路等なし', ' · No direct route'));
          if (overlap.size) check.append(t(' · 部隊重複の可能性 #', ' · Possible overlap #') + [...overlap].join(', #'));
          for (const u of eligible) if (!reserved.has(u.id)) reserved.set(u.id, rank + 1);
        }
        row.append(check);
      }
      if (groups.length) {
        const assign = scope.cloneNode(true) as HTMLSelectElement;
        assign.removeAttribute('id');
        assign.setAttribute('aria-label', t('担当変更 ', 'Reassign ') + (rank + 1));
        assign.style.gridColumn = '1/-1';
        assign.style.gridRow = '3';
        assign.selectedIndex = task.group === undefined ? 0 : groups.findIndex((g) => g.name === task.group) + 1;
        if (task.group !== undefined && !assign.selectedIndex) assign.selectedIndex = -1;
        assign.onchange = () => {
          const next = { ...task, group: groups[assign.selectedIndex - 1]?.name, report: '' };
          if (list.some((other, i) => rank !== i && same(other, next))) {
            status.textContent = t('同じ任務が登録済みです。', 'Duplicate mission.');
            refresh();
            return;
          }
          list[rank] = next;
          selectTask(next);
          refresh();
        };
        row.append(assign);
      }
      row.append(run, del);
      manager.append(row);
    }
  }
  if (lines.length) {
    const add = document.createElement('button');
    add.type = 'button';
    add.id = 'mission-add';
    add.textContent = t('任務を登録', 'Save mission');
    add.onclick = () => {
      if (!destination.value) {
        status.textContent = t('進軍先を指定してください。', 'Choose a destination.');
        return;
      }
      const task = { path: JSON.stringify(lines[Number(destination.value)]), mission: mission.value as Mission, group: selectedGroup()?.name, report: '' };
      if (rememberTask(task)) {
        keep.checked = true;
        status.textContent = t('任務を登録しました。', 'Mission saved.');
      }
    };
    mission.parentElement!.after(preview, remember, add, manager, batchOptions, batch, guidance);
    if (list[0]) selectTask(list[0]);
    refresh();
  } else if (list.length) {
    status.textContent = t('任務中断：目標がありません。', 'Interrupted: target removed.');
    list.length = 0;
  }
  let activeTask: Task | undefined;
  const manual = t('手動操作に戻る', 'Return to manual control');
  stop.textContent = manual;
  const events = new AbortController();
  const { signal } = events;
  let running = false;
  function close() {
    if (signal.aborted) return;
    if (running && activeTask) activeTask.report = t('任務中断：手動停止または画面切替。', 'Interrupted by stop or screen change.');
    events.abort();
    dialog.close();
    dialog.remove();
    root.querySelector<HTMLElement>('[data-assist="commander"]')?.focus({ preventScroll: true });
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  dialog.onkeydown = (event) => event.stopPropagation();
  window.addEventListener('pagehide', close, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) close();
    },
    { signal },
  );
  stop.onclick = close;
  const setup = dialog.querySelector<HTMLElement>('.commander-setup')!;
  const reports: Record<MissionResult, string> = {
    reserved: t('上位任務で使用中', 'Reserved by higher priority mission'),
    failed: t('命令失敗・連続実行を停止', 'Order failed, batch stopped'),
    limit: t('命令上限で停止', 'Stopped at order limit'),
    active: t('継続中', 'In progress'),
    complete: t('任務達成', 'Mission complete'),
    holding: t('防衛線を確保・警戒継続', 'Holding position'),
    invalid: t('中断：占領できない地点', 'Interrupted: not a property'),
    noInfantry: t('中断：占領可能な部隊なし', 'Interrupted: no capturing unit'),
    missing: t('中断：対象部隊なし', 'Interrupted: no units'),
    interrupted: t('中断：状況が変化', 'Interrupted: situation changed'),
  };

  batch.onclick = async () => {
    if (running || !list.length) return;
    if (!post.current()) return close();
    running = setup.hidden = true;
    dialog.classList.add('delegating');
    stop.textContent = t('委任を停止', 'Stop delegation');
    stop.focus();
    const results: string[] = [];
    const progress = document.createElement('progress');
    progress.max = list.length;
    progress.value = 0;
    progress.setAttribute('aria-label', t('処理済み任務', 'Missions processed'));
    status.before(progress);
    const queue = [...list];
    await runMissions(
      post,
      queue,
      signal,
      (task, index, count) => {
        activeTask = task;
        status.textContent = t('任務', 'Mission ') + (index + 1) + '/' + queue.length + ' · ' + (task.group ?? t('全軍', 'Entire army')) + ' · ' + count + t('命令', ' orders');
      },
      (task, index, result, count, replacement) => {
        task.report = (replacement ? t('代行 ', 'Substitute ') + replacement + ' · ' : '') + reports[result] + ' · ' + count + t('命令', ' orders');
        progress.value = index + 1;
        results.push(index + 1 + '. ' + (task.group ?? t('全軍', 'Entire army')) + ' · ' + task.report);
        if (result === 'complete') remove(task);
      },
      { replace: replace.checked, chain: chain.checked },
    );
    if (signal.aborted || !post.current()) return close();
    running = setup.hidden = false;
    dialog.classList.remove('delegating');
    stop.textContent = manual;
    activeTask = undefined;
    refresh();
    if (list[0]) selectTask(list[0]);
    else {
      keep.checked = false;
      destination.value = '';
      destination.dispatchEvent(new Event('change'));
    }
    progress.remove();
    status.textContent = results.join(' / ');
  };
  for (const button of dialog.querySelectorAll<HTMLButtonElement>('.commander-actions button')) {
    button.onclick = async () => {
      if (running || !isArmyPolicy(select.value)) return;
      if (!post.current()) return close();
      const single = button.dataset.delegate === 'one';
      armyPolicies.set(rememberKey(), select.value);
      const group = selectedGroup();
      running = setup.hidden = true;
      dialog.classList.add('delegating');
      stop.textContent = t('委任を停止', 'Stop delegation');
      stop.focus();
      status.textContent = t('CPU思考中…', 'CPU planning…');
      const summary = (n: number) => t(`${n}命令を実行`, `Orders issued · ${n}`);
      let count = 0;
      const line = lines[Number(destination.value)];
      const advance = post.advance;
      const directed = destination.value !== '' && line && advance;
      const members = group ? new Set(group.members) : undefined;
      const mode = mission.value as Mission;
      const assess = () => taskState(post.observe?.(), line ?? [], mode, members);
      activeTask = directed ? { path: JSON.stringify(line), mission: mode, group: group?.name, report: '' } : undefined;
      if (activeTask) {
        if (keep.checked && !rememberTask(activeTask, true)) {
          running = setup.hidden = false;
          dialog.classList.remove('delegating');
          stop.textContent = manual;
          return;
        }
        if (!keep.checked) remove(activeTask);
        refresh();
      }
      const result = await delegate<C>(
        directed ? { ...post, plan: async (_policy, members) => (['active', 'holding'].includes(assess()) ? advance(line, members, mode) : undefined) } : post,
        select.value,
        single,
        signal,
        (n) => {
          count = n;
          status.textContent = summary(n);
        },
        group ? new Set(group.members) : undefined,
      );
      if (signal.aborted || !post.current() || (!directed && result === 'stopped')) return close();
      running = setup.hidden = false;
      dialog.classList.remove('delegating');
      stop.textContent = manual;
      const done = t('委任できる命令はありません。', 'No further orders selected.');
      status.textContent =
        result === 'done'
          ? summary(count) + ' · ' + done
          : result === 'failed'
            ? t('委任を中断しました。盤面を確認してください。', 'Delegation interrupted. Check the board.')
            : result === 'limit'
              ? t('委任上限で停止しました。', 'Stopped at the order limit.')
              : summary(count);
      if (directed && activeTask) {
        const state = assess();
        const message =
          result === 'failed' || result === 'limit'
            ? status.textContent
            : summary(count) +
              ' · ' +
              reports[state] +
              (state === 'active' && result === 'stopped' ? t('（行動済み・進路・補給を確認）', ' (check readiness, route and supply)') : '');
        status.textContent = activeTask.report = message ?? '';
        if (state !== 'active' && state !== 'holding') {
          remove(activeTask);
          keep.checked = false;
        }
        refresh();
      }
      if (result === 'single' && !directed) close();
    };
  }
  document.body.append(dialog);
  dialog.showModal();
}
