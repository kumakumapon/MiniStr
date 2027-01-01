import { privateSlot, openPrivateSlot, matchesReceipt, restoreReceipt } from '../game/turnReceipts';
import { showReceipt, trackTurn, turnLabel } from './turnReceipts';
import { invitation, importSetup } from './invitation';
import { turnFileInput, copyTurn, slotBackup } from './turnFileInput';
import { relayRestoreCache, runRelayJob, type RelayJob } from './relayJob';
import { parseBoundedJson } from '../game/jsonBoundary';
import { TurnAssist } from './turnAssist';
import { multiPlanning } from './multiPlanning';
import { multiForecast } from './moveForecastMulti';
import { productionSites } from './armyOrganizer';
import { fourArmyUnitLimit } from '../game/smallBattle';
import { fourArmyRuleVersion } from '../game/fourArmyRules';
import {
  active,
  relayMapsFor,
  type RelayField,
  relayCpus,
  playRelay,
  relayBytes,
  relayCommands,
  relayEndings,
  type RelayEnding,
  relayFile,
  relayKeys,
  relaySave,
  type Relay,
} from '../game/asyncMulti';
import { observeFourArmy } from '../game/fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from '../game/fourArmyFoundation';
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
const verified = relayRestoreCache();

export function openRelay(storage: ReturnType<typeof createBrowserStorage>, writable: () => boolean, en: boolean, initialSlot?: string, onClose?: () => void) {
  if (document.querySelector('#relay')) return;
  const t = (ja: string, eng: string) => (en ? eng : ja);
  const names: Record<RelayField, string> = {
    skirmish: t('緑の国境', 'Green Border'),
    outpost: t('前哨基地強襲', 'Outpost Assault'),
    canyon: t('峡谷の関門', 'Canyon Passes'),
    marsh: t('湿地の突破', 'Marsh Causeway'),
    river: t('渡河作戦', 'River Crossing'),
    frontier: t('新・四方の前線', 'New Four Fronts'),
    wide: t('四方の前線', 'Four Fronts'),
    'four-homelands': t('四つの国土', 'Four Homelands'),
    'wide-homelands': t('広域・四つの国土', 'Four Homelands Wide'),
    encirclement: t('覇権国と包囲同盟（自由編成）', 'Hegemon and Encircling Alliance (open)'),
    strait: t('交差海峡', 'Crossing Straits'),
  };
  const duration: Record<RelayEnding, string> = {
    short: t('短期戦', 'Short'),
    extended: t('長期戦（48ラウンド）', 'Long (48 rounds)'),
    unlimited: t('期限なし', 'No round limit'),
  };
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
  node(d, 'h2', t('3・4軍 · 手番交換', '3–4 armies · Turn exchange'));
  const status = node(d, 'p');
  status.role = 'status';
  const slots = node(d, 'nav');
  let relayKey = relayKeys.find((key) => key === initialSlot) ?? relayKeys[0]!;
  const panel = node(d, 'section');
  document.body.append(d);
  const assist = new TurnAssist('four');
  let worker: Worker | undefined;
  const cancel = () => {
    worker?.terminate();
    worker = undefined;
    request++;
    panel.inert = false;
  };
  d.onclose = () => {
    cancel();
    assist.clear();
    d.remove();
    onClose?.();
  };
  d.onkeydown = (e) => e.stopPropagation();
  d.showModal();
  const deleted = new Map<string, string>();
  let raw = storage.getItem(relayKey);
  const invalid = t('条件・手番・命令を確認してください。記録は変更していません。', 'Check the setup, turn and orders. Record unchanged.');
  function processJob(job: RelayJob, done: (next?: Relay) => void, background = true) {
    const generation = ++request;
    const finish = (next?: Relay) => {
      if (!d.open || generation !== request) return;
      request++;
      panel.inert = false;
      status.textContent = '';
      done(next);
    };
    if (!background || typeof Worker === 'undefined') return finish(runRelayJob(job));
    panel.inert = true;
    status.textContent = job.kind === 'read' ? t('記録を検証中…', 'Checking record…') : t('CPU思考中…', 'CPU thinking…');
    const failed = () => {
      if (!d.open || generation !== request) return;
      worker?.terminate();
      worker = undefined;
      finish(runRelayJob(job));
    };
    try {
      worker ??= new Worker(new URL('./relayWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Relay | undefined>) => finish(data);
      worker.onerror = worker.onmessageerror = failed;
      worker.postMessage(job);
    } catch {
      failed();
    }
  }
  function restore() {
    if (raw === null) return render();
    const content = raw;
    const hit = verified.get(content);
    if (hit) return render(hit);
    render(undefined, true);
    processJob({ kind: 'read', content }, (match) => {
      if (match) verified.remember(content, match);
      render(match);
    });
  }
  function save(next?: Relay, remove = false, notes = false, incoming = false, restored?: Parameters<typeof restoreReceipt>[2]) {
    const created = raw === null;
    if (!next && !remove) {
      status.textContent = invalid;
      return;
    }
    try {
      if (!storage.persistent || storage.checkForChanges() || !writable() || storage.conflicted || storage.getItem(relayKey) !== raw) throw Error();
      if (next && raw === null && relayKeys.some((k) => k !== relayKey && sameId(storage.getItem(k), next.packet.id))) {
        status.textContent = t('同じ対局が別の枠にあります。', 'This match is in another slot.');
        return;
      }
      const value = next ? relaySave(next) : null;
      if (value && new TextEncoder().encode(value).length > relayBytes - 256) throw Error();
      if (value === null) storage.removeItem(relayKey);
      else storage.setItem(relayKey, value);

      verified.forget(raw);
      if (value !== null) deleted.delete(relayKey);
      raw = value;
      if (created && next) scroll = undefined;
    } catch {
      status.textContent = t('保存失敗。別タブと容量を確認してください。', 'Save failed. Check other tabs and free space.');
      return;
    }
    status.textContent = '';
    if (created || remove || incoming || (next && (!active(next.state) || next.packet.commands.length === 0))) {
      labels.delete(relayKey);
      if (
        restored
          ? !restoreReceipt(storage, relayKey, restored)
          : !trackTurn(
              storage,
              relayKey,
              incoming && next && active(next.state) === next.side ? { id: next.packet.id, seq: next.packet.commands.length, to: next.side, status: 'received' } : undefined,
            )
      )
        status.textContent = t('受領記録の保存に失敗しました。', 'Receipt storage failed.');
    }
    if (notes && next) displayUsage(next);
    if (!notes) {
      request++;
      render(next);
    }
  }
  function sameId(value: string | null, id: string) {
    if (!value) return false;
    const data = parseBoundedJson(value, relayBytes);
    return data.ok && (data.value as { packet?: { id?: unknown } } | null)?.packet?.id === id;
  }
  function displayUsage(m: Relay) {
    const usage = panel.querySelector('#relay-usage');
    if (!usage) return;
    const bytes = new TextEncoder().encode(raw ?? '').length;
    const commands = m.packet.commands.length;
    usage.textContent =
      duration[m.packet.ending ?? 'short'] + ' · ' + commands + '/' + relayCommands + t('命令', ' orders') + ' · ' + Math.ceil(bytes / 1000) + '/' + relayBytes / 1000 + ' kB';
    if (commands >= relayCommands * 0.9 || bytes >= relayBytes * 0.9)
      usage.textContent += t(' · 記録上限が近づいています。全体バックアップを保存してください。', ' · Near the record limit. Export a full backup.');
  }
  function setup() {
    node(
      panel,
      'p',
      t(
        '専用3枠。期限なしはCPU1軍まで。記録は16,384命令・2 MBまで。人間は2人以上。最初の人間の軍が作成し、他の人は同じ条件とIDで参加します。ファイルから盤面を復元できるため信頼できる相手と遊んでください。',
        'Three slots. No round limit supports at most one CPU. Up to 16,384 orders and 2 MB. At least two humans. First human creates. Others use the same settings and ID. Files reveal the board. Play with trusted partners.',
      ),
    );
    const size = node(panel, 'select');
    for (const n of [3, 4]) node(size, 'option', n + t('軍', ' armies')).value = String(n);
    const mode = node(panel, 'select');
    node(mode, 'option', t('全軍敵対', 'Free for all'));
    node(mode, 'option', t('固定チーム（3軍 1対23 / 4軍 13対24）', 'Teams (1 vs 23 / 13 vs 24)'));
    const field = node(panel, 'select');
    field.id = 'relay-map';

    const cpu = node(panel, 'select');
    cpu.id = 'relay-cpu';
    const ending = node(panel, 'select');
    ending.id = 'relay-ending';
    ending.setAttribute('aria-label', t('対局期限', 'Round limit'));
    for (const option of relayEndings) node(ending, 'option', duration[option]).value = option;
    const seat = node(panel, 'select');
    const lineup = () => (cpu.value.startsWith('army') ? (cpu.value.split(',') as FourArmyId[]) : Number(cpu.value));
    const seats = () => {
      const unlimited = ending.querySelector<HTMLOptionElement>('[value=unlimited]')!;
      unlimited.disabled = relayCpus(Number(size.value), lineup()).length > 1;
      if (unlimited.disabled && ending.value === 'unlimited') ending.value = 'extended';
      seat.replaceChildren();
      for (const a of FOUR_ARMY_IDS.slice(0, Number(size.value)).filter((a) => !relayCpus(Number(size.value), lineup()).includes(a)))
        node(seat, 'option', t('担当 第', 'Play as army ') + a.slice(-1) + t('軍', '')).value = a;
    };
    const roster = () => {
      const selected = field.value;
      field.replaceChildren();
      for (const key of relayMapsFor(size.value === '3' ? 3 : 4)) node(field, 'option', names[key]).value = key;
      if ([...field.options].some((o) => o.value === selected)) field.value = selected;
      cpu.replaceChildren();
      const count = Number(size.value);
      node(cpu, 'option', t('全軍人間', 'All human')).value = '0';
      for (let mask = 1; mask < 1 << count; mask++) {
        const ids = FOUR_ARMY_IDS.slice(0, count).filter((_, i) => mask & (1 << i));
        if (ids.length > count - 2) continue;
        const option = node(cpu, 'option', 'CPU · ' + ids.map((a) => t('第', 'Army ') + a.slice(-1) + t('軍', '')).join(' + '));
        option.value = relayCpus(count, ids.length).join() === ids.join() ? String(ids.length) : ids.join();
      }
      seats();
    };
    cpu.onchange = seats;
    roster();
    size.onchange = roster;
    const id = node(panel, 'input');
    id.placeholder = t('対局ID（最初の人間は空欄）', 'Match ID (blank for first human)');
    importSetup(panel, en, (items) => {
      const [count, matchId, map, teams, limit, cpus, sender] = items;
      if (
        items.length !== 7 ||
        (count !== 3 && count !== 4) ||
        typeof teams !== 'boolean' ||
        !relayMapsFor(count).some((key) => key === map) ||
        !relayEndings.some((e) => e === limit) ||
        !Array.isArray(cpus) ||
        cpus.length > count - 2 ||
        (limit === 'unlimited' && cpus.length > 1)
      )
        return false;
      const armies = FOUR_ARMY_IDS.slice(0, count);
      const computers = armies.filter((a) => cpus.includes(a));
      const people = armies.filter((a) => !cpus.includes(a));
      if (computers.length !== cpus.length || !people.some((a) => a === sender) || people[0] !== sender) return false;
      size.value = String(count);
      roster();
      field.value = String(map);
      mode.selectedIndex = teams ? 1 : 0;
      cpu.value = relayCpus(count, computers.length).join() === computers.join() ? String(computers.length) : computers.join();
      ending.value = String(limit);
      seats();
      seat.selectedIndex = 1;
      id.value = String(matchId);
      return true;
    });
    button(panel, t('作成 / 参加', 'Create / Join'), () =>
      processJob(
        {
          kind: 'create',
          args: [
            seat.selectedIndex === 0 ? crypto.randomUUID() : id.value.trim(),
            size.value === '3' ? 3 : 4,
            mode.selectedIndex === 1,
            seat.value as FourArmyId,
            field.value as RelayField,
            lineup(),
            ending.value as RelayEnding,
          ],
        },
        save,
        relayCpus(Number(size.value), lineup()).includes('army1'),
      ),
    );
  }
  const labels = new Map<string, { raw: string; label: string }>();
  function slotInfo(key: string) {
    const data = storage.getItem(key);
    if (data === null) {
      labels.delete(key);
      return t(' 空き', ' Empty');
    }
    const prior = labels.get(key);
    if (prior?.raw === data) return prior.label;
    const parsed = parseBoundedJson(data, relayBytes);
    const record = parsed.ok ? (parsed.value as Partial<Relay> | null) : null;
    const p = record?.packet;
    const field = p?.field ?? 'skirmish';
    const label =
      p && typeof field === 'string' && Object.hasOwn(names, field) && record?.side && FOUR_ARMY_IDS.includes(record.side) && typeof p.id === 'string' && Array.isArray(p.commands)
        ? ' ● ' +
          names[field] +
          ' · ' +
          t('第', 'Army ') +
          record.side.slice(-1) +
          t('軍', '') +
          ' · ' +
          p.id.slice(0, 8) +
          ' · ' +
          p.commands.length +
          t('命令', ' orders') +
          turnLabel(storage, key, p.id, en)
        : t(' 要確認', ' Check file');
    labels.set(key, { raw: data, label });
    return label;
  }
  let scroll: Position | undefined;
  function render(m?: Relay, loading = false) {
    assist.clear();
    panel.replaceChildren();
    slots.replaceChildren();
    relayKeys.forEach((key, i) => {
      const b = button(slots, t('枠', 'Slot ') + (i + 1) + slotInfo(key), () => {
        cancel();
        scroll = undefined;
        status.textContent = '';
        relayKey = key;
        raw = storage.getItem(key);
        restore();
      });
      b.disabled = relayKey === key;
    });
    if (loading) return;
    if (!m && raw === null) {
      setup();
      slotBackup(panel, t, {
        deleted: deleted.get(relayKey),
        max: relayBytes + 4096,
        restore: (content) => {
          cancel();
          const backup = openPrivateSlot(content, relayBytes);
          if (!backup) {
            status.textContent = invalid;
            return;
          }
          processJob({ kind: 'read', content: backup.record }, (next) => {
            if (!next || !matchesReceipt(backup.row, relayKey, next.packet.id, next.sealed, active(next.state), next.side)) {
              status.textContent = invalid;
              return;
            }
            if (
              raw === null &&
              confirm(
                t('空き枠', 'Empty slot ') +
                  (relayKeys.indexOf(relayKey) + 1) +
                  t('に復元しますか？', ' · Restore this private record?') +
                  ' ' +
                  next.packet.id +
                  ' · ' +
                  next.side +
                  t(' · 確定命令 ', ' · Sealed orders ') +
                  next.sealed +
                  t(' · 下書き ', ' · Draft ') +
                  (next.packet.commands.length - next.sealed) +
                  (backup.row ? t(' · 受領記録あり', ' · With receipt') : ''),
              )
            )
              save(next, false, false, false, backup.row);
          });
        },
        invalid: () => {
          status.textContent = invalid;
        },
      });
      return;
    }
    button(panel, t('専用枠を削除', 'Delete slot'), () => {
      if (raw !== null && confirm(t('この複数軍対局を削除しますか？', 'Remove this match?'))) {
        const backup = m ? privateSlot(storage, relayKey, m.packet.id, raw, m.sealed, active(m.state), m.side) : undefined;
        if (backup) deleted.set(relayKey, backup);
        else deleted.delete(relayKey);
        save(undefined, true);
        if (raw !== null) deleted.delete(relayKey);
      }
    });
    if (!m) {
      status.textContent = invalid;
      button(panel, t('原本保存', 'Download original'), () => downloadJson('relay-original.json', raw!));
      return;
    }
    slotBackup(panel, t, () => privateSlot(storage, relayKey, m.packet.id, raw!, m.sealed, active(m.state), m.side));
    const { side, state, packet } = m;
    const next = active(state);
    if (next !== side) scroll = undefined;
    const who = (a: string) => t('第', 'Army ') + a.slice(-1) + t('軍', '');
    node(
      panel,
      'p',
      names[packet.field ?? 'skirmish'] +
        ' · CPU × ' +
        relayCpus(packet.count, packet.cpu).length +
        (packet.cpu ? ' (' + relayCpus(packet.count, packet.cpu).map(who).join(', ') + ')' : '') +
        ' · ' +
        packet.count +
        t('軍', ' armies') +
        (packet.teams ? t(' 固定チーム', ' Teams') : t(' 全軍敵対', ' Free for all')) +
        ' · ' +
        t('担当 ', 'You ') +
        who(side) +
        ' · R' +
        state.round.round,
    );
    node(panel, 'p').id = 'relay-usage';
    displayUsage(m);
    const id = node(panel, 'input');
    id.readOnly = true;
    id.value = packet.id;
    id.onclick = () => id.select();
    id.setAttribute('aria-label', t('対局ID', 'Match ID'));
    button(panel, t('対局IDをコピー', 'Copy match ID'), async () => {
      try {
        await navigator.clipboard.writeText(packet.id);
        if (id.isConnected) status.textContent = t('コピーしました。', 'Copied.');
      } catch {
        if (!id.isConnected) return;
        id.focus();
        id.select();
        status.textContent = t('選択したIDをコピーしてください。', 'Copy the selected ID.');
      }
    });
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
    const machines = relayCpus(packet.count, packet.cpu);
    invitation(
      panel,
      en,
      [
        names[packet.field ?? 'skirmish'],
        packet.count + t('軍', ' armies') + ' · ' + (packet.teams ? t('固定チーム', 'Teams') : t('全軍敵対', 'Free for all')),
        duration[packet.ending ?? 'short'],
        'CPU · ' + (machines.map(who).join(', ') || t('なし', 'None')),
        t('自分の担当 ', 'My army ') + who(side),
        t('他の人間軍 ', 'Other humans ') +
          FOUR_ARMY_IDS.slice(0, packet.count)
            .filter((a) => a !== side && !machines.includes(a))
            .map(who)
            .join(', '),
        'ID ' + packet.id,
      ],
      [packet.count, packet.id, packet.field ?? 'skirmish', packet.teams, packet.ending ?? 'short', machines, side],
    );
    const refresh = () => {
      labels.delete(relayKey);
      render(m);
    };
    showReceipt(panel, storage, relayKey, packet.id, en, refresh);
    const file = relayFile(m);
    if (file && next !== side) {
      const sent = () => {
        if (next && [...packet.commands].reverse().find((c) => !machines.includes(c.actor))?.actor === side) {
          if (trackTurn(storage, relayKey, { id: packet.id, seq: packet.commands.length, to: next, status: 'sent' })) refresh();
          else status.textContent = t('受領記録の保存に失敗しました。', 'Receipt storage failed.');
        }
      };
      const download = button(panel, next ? t('次の軍へ書き出す', 'Export for next army') : t('全員へ結果を書き出す', 'Export result for all'), () => {
        downloadJson('MiniStr-' + packet.id + '-' + packet.commands.length + '.json', file);
        sent();
      });
      copyTurn(download, t, file, () => {
        status.textContent = t('手番JSONをコピーしました。', 'Turn JSON copied.');
        sent();
      });
    }
    if (next && next !== side) {
      node(panel, 'p', t('自軍の手番または終局のファイルを受信', 'Import your next turn or final result'));
      const input = node(panel, 'input');
      input.type = 'file';
      input.accept = '.json';
      turnFileInput(input, t, async (f) => {
        input.value = '';
        if (!f) return;
        cancel();
        const generation = request;
        status.textContent = t('手番を検証中…', 'Checking orders…');
        try {
          if (f.size > relayBytes) {
            status.textContent = t('2 MBを超える手番ファイルは受信できません。', 'Turn files cannot exceed 2 MB.');
            return;
          }
          const content = await f.text();
          const current = () => d.open && input.isConnected && generation === request;
          if (!current()) return;
          processJob({ kind: 'read', content, previous: m }, (received) => save(received, false, false, true));
        } catch {
          if (generation === request) status.textContent = invalid;
        }
      });
      return;
    }
    if (!next) return;
    const result = observeFourArmy(state, side);
    if (!result.ok) return;
    const o = result.value;
    node(panel, 'p', o.player.gold + ' G · ' + t('マスを選んで命令を指定。座標は左上から横・縦。', 'Select a tile then an order. Coordinates from top left.'));
    const controls = node(panel, 'div');
    controls.className = 'relay-orders';
    const viewport = node(panel, 'div');
    viewport.className = 'relay-viewport';
    const board = node(viewport, 'div');
    const previous = scroll;
    board.className = 'relay-board board';
    node(panel, 'div').id = 'four-assist';
    board.style.gridTemplateColumns = 'repeat(' + o.board.width + ', 48px)';
    const key = (p: Position) => p.x + 1 + ',' + (p.y + 1);

    const cells = new Map<string, HTMLButtonElement>();
    assist.plans.restore(m, m.plans);
    const own = o.units.filter((u) => u.owner === side);
    const ready = own.flatMap((u) =>
      u.position && !u.hasActed ? [{ id: u.id, position: u.position, kind: u.kind, label: unitNames[u.kind] + ' ' + key(u.position) + ' · HP ' + u.hp }] : [],
    );
    const version = fourArmyRuleVersion(o.rules);
    const visit = (id: string) => {
      const u = own.find((u) => u.id === id);
      if (u?.position) {
        select(u.position);
        cells.get(key(u.position))?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }
    };
    const bind = (p?: Position) => {
      const u = own.find((u) => p && u.position && key(u.position) === key(p));
      const moves = p && u ? fourArmyHumanChoices(o, p).flatMap((c) => (c.action === 'move' && c.target ? [c.target] : [])) : [];
      assist.update({
        root: panel,
        board,
        viewport,
        storage,
        en,
        key: o,
        label: who(side),
        selection: u?.id,
        report: { items: [], partial: true, round: o.round.round },
        planning: multiPlanning(m, o),
        plansChanged: () => {
          m.plans = assist.plans.save(m, state);
          save(m, false, true);
        },
        nav: {
          units: ready,
          select: visit,
          next: () => {
            const next = ready[(ready.findIndex((v) => v.id === u?.id) + 1) % ready.length];
            if (next) visit(next.id);
          },
        },
        preview:
          u && moves.length
            ? { moves, inspect: (dest) => multiForecast(o, u.id, dest, en), commit: (destination) => save(playRelay(m, { type: 'move', actor: side, unitId: u.id, destination })) }
            : undefined,
        organizer: {
          match: m,
          army: side,
          round: o.round.round,
          count: packet.commands.length,
          units: own,
          funds: o.player.gold,
          version,
          full: own.length >= fourArmyUnitLimit(o.match, o.unitLimitPerArmy ?? 16, side, o.setupVersion),
          sites: () => productionSites(o.board.terrain, o.units, side, 'facility-v2', version, !!o.rules?.tactics),
          visit: (unit) => visit(unit.id),
          produce: ({ factory, kind }) => select(factory, kind),
        },
      });
    };
    const select = (p: Position, production?: string) => {
      bind(p);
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
        if (cmd.type === 'endTurn' || (production && (cmd.type !== 'produce' || cmd.kind !== production))) continue;
        const title = cmd.type === 'produce' ? t('生産 ', 'Build ') + unitNames[cmd.kind] : en ? c.action : (orders[c.action] ?? c.action);
        button(controls, title + (c.target ? ' ' + key(c.target) : '') + (c.damage ? ' ' + c.damage.min + '–' + c.damage.max + ' HP' : ''), () => {
          if (cmd.type === 'move' && 'unitId' in cmd) {
            const f = multiForecast(o, cmd.unitId, cmd.destination, en);
            if (f && !confirm(title + ' · ' + t('予想被害', 'HP loss') + ' ' + (f.sequence ? f.sequence.min + '–' + f.sequence.max : '—') + ' HP · ' + f.actions.join(' / ')))
              return;
          }
          const next = playRelay(m, cmd);
          if (next && cmd.type === 'produce' && next.plans)
            for (const plan of next.plans) {
              const i = plan.queue?.findIndex((q) => key(q.factory) === key(cmd.factory) && q.kind === cmd.kind && q.due <= o.round.round);
              if (i !== undefined && i >= 0) plan.queue = plan.queue?.filter((_, j) => i !== j);
            }
          save(next);
        });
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
      b.onclick = () => {
        if (!assist.intercept(p)) select(p);
      };
      cells.set(k, b);
    });
    bind();
    viewport.scrollLeft = previous?.x ?? focus.x * 48 - viewport.clientWidth / 2;
    viewport.scrollTop = previous?.y ?? focus.y * 48 - viewport.clientHeight / 2;
    viewport.onscroll = () => {
      scroll = { x: viewport.scrollLeft, y: viewport.scrollTop };
    };
    const bar = node(panel, 'div');
    bar.className = 'relay-bar';
    button(bar, t('未行動 ', 'Ready ') + ready.length, () => {
      if (ready[0]) visit(ready[0].id);
    });
    button(bar, t('選択解除', 'Clear'), () => {
      controls.replaceChildren();
      bind();
      for (const b of cells.values()) b.classList.remove('chosen', 'target');
    });
    button(bar, t('ターン終了', 'End turn'), () => {
      if (confirm(t('手番を確定しますか？', 'Seal this turn?'))) processJob({ kind: 'end', match: m }, save, !!packet.cpu);
    });
  }
  let request = 0;
  restore();
}
