import { active, createRelay, playRelay, readRelay, relayBytes, relayFile, relayKey, relaySave, type Relay } from '../game/asyncMulti';
import { observeFourArmy } from '../game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../game/fourArmyFoundation';
import type { Position } from '../game/types';
import { fourArmyHumanChoices } from './fourArmyHuman';
import { fourArmyBoardCells } from './fourArmyBattleView';
import { observedFourArmyDisplay } from './fourArmyBoard';
import { unitNames } from './labels';
import type { createBrowserStorage } from './storage';
import { downloadJson } from './download';
import './relayView.css';

const orders: Record<string, string> = {
  move: '移動',
  wait: '待機',
  capture: '占領',
  merge: '合流',
  embark: '乗車',
  disembark: '降車',
  fortify: '陣地',
  logistics: '補給',
  repairReserve: '修理費',
  recon: '偵察',
  bridge: '架橋',
  destroyBridge: '破壊',
  'attack-primary': '主武器',
  'attack-secondary': '副武器',
  'ambush-primary': '待伏せ①',
  'ambush-secondary': '待伏せ②',
};
export function openRelay(storage: ReturnType<typeof createBrowserStorage>, writable: () => boolean, en: boolean) {
  if (document.querySelector('#relay')) return;
  const t = (ja: string, eng: string) => (en ? eng : ja);
  const d = document.createElement('dialog');
  d.id = 'relay';
  const node = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, label = '') => {
    const el = document.createElement(tag);
    el.textContent = label;
    parent.append(el);
    return el;
  };
  const button = (parent: HTMLElement, label: string, click: () => void) => {
    const b = node(parent, 'button', label);
    b.onclick = click;
    return b;
  };
  button(d, t('閉じる', 'Close'), () => d.close());
  node(d, 'h2', t('緑の国境 · 手番交換', 'Green Border · Turn exchange'));
  const status = node(d, 'p');
  status.role = 'status';
  const panel = node(d, 'section');
  document.body.append(d);
  d.onclose = () => d.remove();
  d.onkeydown = (e) => e.stopPropagation();
  d.showModal();
  let raw = storage.getItem(relayKey);
  const invalid = t('条件・手番・命令を確認してください。記録は変更していません。', 'Check the setup, turn and orders. Record unchanged.');
  function save(next?: Relay, remove = false) {
    if (!next && !remove) {
      status.textContent = invalid;
      return;
    }
    try {
      if (!storage.persistent || storage.checkForChanges() || !writable() || storage.conflicted || storage.getItem(relayKey) !== raw) throw Error();
      const value = next ? relaySave(next) : null;
      if (value === null) storage.removeItem(relayKey);
      else storage.setItem(relayKey, value);
      raw = value;
    } catch {
      status.textContent = t('保存失敗。別タブと容量を確認してください。', 'Save failed. Check other tabs and free space.');
      return;
    }
    status.textContent = '';
    render(next);
  }
  function setup() {
    node(
      panel,
      'p',
      t(
        '人間専用・短期戦・専用1枠。第1軍が作成し、他の人は同じ条件とIDで参加します。ファイルから盤面を復元できるため信頼できる相手と遊んでください。',
        'Human players only. One short match slot. Army 1 creates. Others use the same settings and ID. Files reveal the board. Play with trusted partners.',
      ),
    );
    const size = node(panel, 'select');
    for (const n of [3, 4]) node(size, 'option', n + t('軍', ' armies')).value = String(n);
    const mode = node(panel, 'select');
    node(mode, 'option', t('全軍敵対', 'Free for all'));
    node(mode, 'option', t('固定チーム（3軍 1対23 / 4軍 13対24）', 'Teams (1 vs 23 / 13 vs 24)'));
    const seat = node(panel, 'select');
    const seats = () => {
      seat.replaceChildren();
      for (const a of FOUR_ARMY_IDS.slice(0, Number(size.value))) node(seat, 'option', t('担当 第', 'Play as army ') + a.slice(-1) + t('軍', '')).value = a;
    };
    seats();
    size.onchange = seats;
    const id = node(panel, 'input');
    id.placeholder = t('対局ID（第1軍は空欄）', 'Match ID (blank for army 1)');
    button(panel, t('作成 / 参加', 'Create / Join'), () =>
      save(createRelay(seat.selectedIndex === 0 ? crypto.randomUUID() : id.value.trim(), size.value === '3' ? 3 : 4, mode.selectedIndex === 1, FOUR_ARMY_IDS[seat.selectedIndex]!)),
    );
  }
  let scroll: Position | undefined;
  function render(m?: Relay) {
    panel.replaceChildren();
    if (!m && !raw) return setup();
    button(panel, t('専用枠を削除', 'Delete slot'), () => {
      if (confirm(t('この複数軍対局を削除しますか？', 'Remove this match?'))) save(undefined, true);
    });
    if (!m) {
      status.textContent = invalid;
      button(panel, t('原本保存', 'Download original'), () => downloadJson('relay-original.json', raw!));
      return;
    }
    const { side, state, packet } = m;
    const next = active(state);
    if (next !== side) scroll = undefined;
    const who = (a: string) => t('第', 'Army ') + a.slice(-1) + t('軍', '');
    node(
      panel,
      'p',
      packet.count +
        t('軍', ' armies') +
        (packet.teams ? t(' 固定チーム', ' Teams') : t(' 全軍敵対', ' Free for all')) +
        ' · ' +
        t('担当 ', 'You ') +
        who(side) +
        ' · R' +
        state.round.round,
    );
    const id = node(panel, 'input');
    id.readOnly = true;
    id.value = packet.id;
    id.onclick = () => id.select();
    node(
      panel,
      'strong',
      next
        ? next === side
          ? t('あなたの手番', 'Your turn')
          : t('次の手番 ', 'Next ') + who(next)
        : state.outcome.type === 'victory'
          ? who(state.outcome.winner) + t(' 勝利', ' wins')
          : t('引き分け', 'Draw'),
    );
    const file = relayFile(m);
    if (file && next !== side)
      button(panel, next ? t('次の軍へ書き出す', 'Export for next army') : t('全員へ結果を書き出す', 'Export result for all'), () =>
        downloadJson('MiniStr-' + packet.id + '-' + packet.commands.length + '.json', file),
      );
    if (next && next !== side) {
      node(panel, 'p', t('自軍の手番または終局のファイルを受信', 'Import your next turn or final result'));
      const input = node(panel, 'input');
      input.type = 'file';
      input.accept = '.json';
      input.onchange = async () => {
        const f = input.files?.[0];
        input.value = '';
        if (!f) return;
        const generation = ++request;
        try {
          const content = f.size <= relayBytes ? await f.text() : '';
          if (d.open && input.isConnected && generation === request) save(readRelay(content, m));
        } catch {
          if (generation === request) status.textContent = invalid;
        }
      };
      return;
    }
    if (!next) return;
    const result = observeFourArmy(state, side);
    if (!result.ok) return;
    const o = result.value;
    node(panel, 'p', o.player.gold + ' G · ' + t('マスを選んで命令を指定。座標は左上から横・縦。', 'Select a tile then an order. Coordinates from top left.'));
    const controls = node(panel, 'div');
    controls.className = 'relay-orders';
    const board = node(panel, 'div');
    const previous = scroll;
    board.className = 'relay-board';
    board.style.gridTemplateColumns = 'repeat(' + o.board.width + ', 48px)';
    const key = (p: Position) => p.x + 1 + ',' + (p.y + 1);

    const cells = new Map<string, HTMLButtonElement>();
    const select = (p: Position) => {
      controls.replaceChildren();
      const choices = fourArmyHumanChoices(o, p);
      for (const [k, b] of cells) {
        b.classList.toggle('chosen', k === key(p));
        b.classList.toggle(
          'target',
          choices.some((c) => c.target && key(c.target) === k),
        );
      }
      node(controls, 'strong', cells.get(key(p))!.title + ' ');
      for (const c of choices) {
        const cmd = c.command;
        if (cmd.type === 'endTurn') continue;
        const title = cmd.type === 'produce' ? t('生産 ', 'Build ') + unitNames[cmd.kind] : en ? c.action : (orders[c.action] ?? c.action);
        button(controls, title + (c.target ? ' ' + key(c.target) : '') + (c.damage ? ' ' + c.damage.min + '–' + c.damage.max + ' HP' : ''), () => save(playRelay(m, cmd)));
      }
    };
    const focus = o.units.find((u) => u.owner === side && u.position)?.position ?? o.capitals[side];
    board.innerHTML = fourArmyBoardCells(observedFourArmyDisplay(o), focus, undefined, []).join('');
    board.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      const p = { x: Number(b.dataset.x), y: Number(b.dataset.y) };
      const k = key(p);
      b.tabIndex = 0;
      b.title = b.getAttribute('aria-label') ?? k;
      node(b, 'span', k).className = 'relay-coordinate';
      b.onclick = () => select(p);
      cells.set(k, b);
    });
    board.scrollLeft = previous?.x ?? focus.x * 48 - board.clientWidth / 2;
    board.scrollTop = previous?.y ?? focus.y * 48 - board.clientHeight / 2;
    board.onscroll = () => {
      scroll = { x: board.scrollLeft, y: board.scrollTop };
    };
    button(panel, t('ターン終了', 'End turn'), () => {
      if (confirm(t('手番を確定しますか？', 'Seal this turn?'))) save(playRelay(m, { actor: side, type: 'endTurn' }));
    });
  }
  let request = 0;
  render(raw ? readRelay(raw) : undefined);
}
