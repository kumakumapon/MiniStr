import { isArmyPolicy, type ArmyPolicy } from '../game/armyPolicy';

interface Order {
  type: string;
}
export interface CommandPost<C extends Order> {
  match: object;
  army: string;
  legacy?: boolean;
  ready: number;
  groups?: readonly { name: string; members: readonly string[] }[];
  current(): boolean;
  plan(policy: ArmyPolicy, members?: ReadonlySet<string>): Promise<C | undefined>;
  cancel(): void;
  apply(command: C): boolean | Promise<boolean>;
  scene?(): boolean;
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
  const manual = t('手動操作に戻る', 'Return to manual control');
  stop.textContent = manual;
  const events = new AbortController();
  const { signal } = events;
  let running = false;
  function close() {
    if (signal.aborted) return;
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
      const result = await delegate(
        post,
        select.value,
        single,
        signal,
        (n) => {
          count = n;
          status.textContent = summary(n);
        },
        group ? new Set(group.members) : undefined,
      );
      if (signal.aborted || !post.current() || result === 'stopped') return close();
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
      if (result === 'single') close();
    };
  }
  document.body.append(dialog);
  dialog.showModal();
}
