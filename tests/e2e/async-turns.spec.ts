import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { ASYNC_KEY, ASYNC_KEYS, advanceAsyncMatch, createAsyncMatch, exportTurn, parseAsyncMatch, receiveTurn, serializeAsyncMatch } from '../../src/game/asyncTurns';
import { valueOf } from '../../src/game/operations.fixture';
import type { GameCommand } from '../../src/game/session';
import { test as base } from './helpers/engineTest';
import { normalResearchTestEntries } from './helpers/researchFixtures';
import { openTitlePanel } from './helpers/titleNavigation';

const test = base.extend<{ blue: Page }>({
  blue: async ({ browser, baseURL }, use) => {
    const phone = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
    try {
      const page = await phone.newPage();
      await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
      await use(page);
    } finally {
      await phone.close();
    }
  },
});

async function lobby(page: Page) {
  await openTitlePanel(page, 'records');
  await page.locator('#open-async').click();
  await expect(page.locator('#async-lobby')).toBeVisible();
}

async function openMatch(red: Page, blue: Page) {
  await Promise.all([red.goto('/'), blue.goto('/')]);
  await expect(red.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(blue.locator('html')).toHaveAttribute('lang', 'en');
  await Promise.all([lobby(red), lobby(blue)]);
}

const slot = (page: Page) => page.evaluate((key) => localStorage.getItem(key) ?? '', ASYNC_KEY);
const tile = (page: Page, x: number, y: number) => page.locator(`.board .tile[data-x="${x}"][data-y="${y}"]`);

async function expectWaiting(page: Page) {
  await expect(page.locator('#async-phase')).toHaveAttribute('data-phase', 'wait');
  await expect(page.locator('#async-resume, .board .tile, .board .unit')).toHaveCount(0);
}

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#async-export').click()]);
  return { name: file.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await file.path()) };
}

test('two players exchange a saved draft and a reply without exposing the other side', async ({ page: red, blue }, info) => {
  await openMatch(red, blue);
  await expect(red.locator('#async-create')).toBeDisabled();
  await red.locator('#async-consent').check();
  await red.locator('#async-create').click();
  const id = await red.locator('#async-id').inputValue();
  const setup = blue.locator('#async-panel .invite-import');
  await setup.locator('summary').click();
  await setup.locator('textarea').fill('MiniStr/1 [2,"invalid","skirmish","red"]');
  await setup.locator('button').first().click();
  await expect(blue.locator('#async-join-id')).toHaveValue('');
  await setup.locator('textarea').fill(await red.locator('#async-phase textarea').inputValue());
  await setup.locator('button').first().click();
  await expect(blue.locator('#async-join-id')).toHaveValue(id);
  await expect(blue.locator('#async-join')).toBeDisabled();
  await blue.locator('#async-consent').check();
  await blue.locator('#async-join').click();
  await expectWaiting(blue);
  const sharing = red.locator('#async-phase details');
  await sharing.locator('summary').click();
  await sharing.locator('button').filter({ hasText: /QR/ }).click();
  await expect(sharing.locator('canvas')).toBeVisible();
  await sharing.locator('.invite-receipt').fill(await blue.locator('.invite-receipt').inputValue());
  await sharing.locator('.invite-verify').click();
  await expect(sharing).toContainText('1/1');
  await sharing.locator('summary').click();
  const joined = await slot(blue);

  await red.locator('#async-resume').click();
  await expect(red.locator('.board .unit.blue')).toHaveCount(0);
  await tile(red, 0, 1).click();
  await tile(red, 0, 4).click();
  await expect(tile(red, 0, 4).locator('.unit.red')).toBeVisible();
  const move = { type: 'move', unitId: 'r1', destination: { x: 0, y: 4 } };
  expect(valueOf(parseAsyncMatch(await slot(red)))).toMatchObject({ side: 'red', turns: [], draft: [move] });
  await red.locator('#async-leave').click();
  await expect(red.locator('#async-phase')).toHaveAttribute('data-phase', 'play');
  await expect(red.locator('#async-export')).toHaveCount(0);
  await red.reload();
  await lobby(red);
  await red.locator('#async-resume').click();
  await expect(tile(red, 0, 4).locator('.unit.red')).toBeVisible();
  red.once('dialog', (dialog) => dialog.accept());
  await red.locator('#end').click();
  await expectWaiting(red);
  await red.locator('#async-lobby').screenshot({ path: info.outputPath('systems-async-waiting-desktop.png') });
  const first = await download(red);
  expect(JSON.parse(first.buffer.toString())).toMatchObject({ format: 'ministr-turn', matchId: id, sender: 'red', sequence: 1, turns: [[move, { type: 'endTurn' }]] });
  await red.reload();
  await lobby(red);
  await expectWaiting(red);
  expect(await download(red)).toEqual(first);

  await blue.locator('#async-file').setInputFiles(first);
  await expect(blue.locator('#async-preview')).toContainText('Green Border · Red · Turn 1');
  await expect(blue.locator('#async-preview')).toContainText(id);
  expect(await slot(blue)).toBe(joined);
  await blue.locator('#async-lobby').screenshot({ path: info.outputPath('systems-async-preview-phone.png') });
  await blue.locator('#async-cancel').click();
  await expect(blue.locator('#async-accept')).toHaveCount(0);
  expect(await slot(blue)).toBe(joined);
  await blue.locator('#async-file').setInputFiles(first);
  await blue.locator('#async-accept').click();
  await expect(tile(blue, 17, 12).locator('.unit.blue')).toBeVisible();
  await expect(blue.locator('.board .unit.red')).toHaveCount(0);
  await blue.locator('#mobile-end').tap();
  await blue.locator('#mobile-end-confirmation [value=end]').tap();
  await expectWaiting(blue);
  const code = await blue.locator('.turn-receipt').inputValue();
  await red.locator('summary').filter({ hasText: '手番受領確認' }).click();
  await red.locator('.turn-receipt').fill(code);
  await red.getByRole('button', { name: '受領を確認', exact: true }).click();
  await expect(red.locator('#async-slot option:checked')).toContainText('返信待ち');
  const replied = await slot(blue);
  await blue.locator('#async-file').setInputFiles(first);
  await expect(blue.locator('#async-status')).toHaveAttribute('data-error', 'duplicate');
  await expect(blue.locator('#async-accept')).toHaveCount(0);
  expect(await slot(blue)).toBe(replied);

  const reply = await download(blue);
  await red.locator('#async-file').setInputFiles(reply);
  await expect(red.locator('#async-preview')).toContainText('緑の国境 · 青軍 · 第2手番');
  await red.locator('#async-accept').click();
  await expect(tile(red, 0, 4).locator('.unit.red')).toBeVisible();
  const next = valueOf(parseAsyncMatch(await slot(red)));
  expect(next.turns).toEqual([[move, { type: 'endTurn' }], [{ type: 'endTurn' }]]);
  expect(next.state).toEqual(valueOf(parseAsyncMatch(replied)).state);
});

// Reach the second capture without playing eleven uneventful rounds through the UI.
// Both slots are built from legal orders and validated handovers, never a patched board.
function beforeCapture() {
  const id = 'b862427e-92cb-4ee7-891d-2e57bd800c2e';
  let red = valueOf(createAsyncMatch(id, 'red'));
  let blue = valueOf(createAsyncMatch(id, 'blue'));
  const route = [
    [0, 4],
    [2, 5],
    [5, 5],
    [8, 5],
    [11, 5],
    [13, 6],
    [13, 9],
    [13, 12],
    [13, 13],
    [16, 13],
    [17, 13],
  ] as const;
  for (const [x, y] of route) {
    const orders: GameCommand[] = [{ type: 'move', unitId: 'r1', destination: { x, y } }];
    if (x === 17) orders.push({ type: 'capture', unitId: 'r1' });
    red = valueOf(advanceAsyncMatch(red, [...orders, { type: 'endTurn' }]));
    blue = valueOf(receiveTurn(blue, valueOf(exportTurn(red))));
    blue = valueOf(advanceAsyncMatch(blue, [{ type: 'endTurn' }]));
    red = valueOf(receiveTurn(red, valueOf(exportTurn(blue))));
  }
  return { red, blue };
}

test('the decisive capture reaches both players without an extra turn or changing ordinary results', async ({ page: red, blue }) => {
  const initial = beforeCapture();
  const protectedEntries = normalResearchTestEntries();
  for (const [page, match] of [
    [red, initial.red],
    [blue, initial.blue],
  ] as const) {
    await page.addInitScript(
      (entries) => {
        for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
      },
      { ...protectedEntries, [ASYNC_KEY]: serializeAsyncMatch(match), 'ministr.actionScene.settings': JSON.stringify({ twoArmy: false, multiArmy: false }) },
    );
  }
  await openMatch(red, blue);
  await expectWaiting(blue);
  await red.locator('#async-resume').click();
  await tile(red, 17, 13).click();
  await red.locator('#capture').click();
  await expect(red.locator('#async-phase')).toHaveAttribute('data-winner', 'red');
  const final = await download(red);
  const result = valueOf(parseAsyncMatch(await slot(red)));
  expect(result.turns.at(-1)).toEqual([{ type: 'capture', unitId: 'r1' }]);
  expect(result.state.winner).toBe('red');
  await blue.locator('#async-file').setInputFiles(final);
  await blue.locator('#async-accept').click();
  await expect(blue.locator('#async-phase')).toHaveAttribute('data-winner', 'red');
  await expect(blue.locator('#async-export')).toHaveCount(0);
  expect(valueOf(parseAsyncMatch(await slot(blue))).state).toEqual(result.state);
  for (const page of [red, blue]) {
    await expect(page.locator('#async-phase')).toHaveAttribute('data-phase', 'finished');
    await expect(page.locator('#async-resume, #async-file, .board .tile')).toHaveCount(0);
    const expected = { ...protectedEntries, 'ministr.player.stats': null, 'ministr.battlefields.records': null };
    const actual = await page.evaluate((keys) => Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)])), Object.keys(expected));
    expect(actual).toEqual(expected);
  }
});

test('a late read cannot restore a superseded turn after the selected file is rejected', async ({ page }) => {
  const id = 'b862427e-92cb-4ee7-891d-2e57bd800c2e';
  const joined = serializeAsyncMatch(valueOf(createAsyncMatch(id, 'blue')));
  const red = valueOf(advanceAsyncMatch(valueOf(createAsyncMatch(id, 'red')), [{ type: 'endTurn' }]));
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), { key: ASYNC_KEY, raw: joined });
  await page.goto('/');
  await lobby(page);
  await expectWaiting(page);

  // Pause only the first real file read, then let the second complete before releasing it.
  const delayed = await page.evaluateHandle(() => {
    const gate: { release?: () => void } = {};
    const read = File.prototype.text;
    File.prototype.text = async function () {
      File.prototype.text = read;
      const text = await read.call(this);
      return new Promise<string>((resolve) => {
        gate.release = () => resolve(text);
      });
    };
    return gate;
  });
  const input = page.locator('#async-file');
  await input.setInputFiles({ name: 'first.json', mimeType: 'application/json', buffer: Buffer.from(valueOf(exportTurn(red))) });
  await expect.poll(() => delayed.evaluate((gate) => Boolean(gate.release))).toBe(true);
  await input.setInputFiles({ name: 'second.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.locator('#async-status')).toHaveAttribute('data-error', 'invalid');
  await delayed.evaluate((gate) => gate.release!());
  await expect(page.locator('#async-status')).toHaveAttribute('data-error', 'invalid');
  await expect(page.locator('#async-accept')).toHaveCount(0);
  expect(await slot(page)).toBe(joined);
});

test('the same canyon match can use different slots on each device', async ({ page: red, blue }, info) => {
  await openMatch(red, blue);
  await red.locator('#async-slot').selectOption(ASYNC_KEYS[1]);
  await blue.locator('#async-slot').selectOption(ASYNC_KEYS[2]);
  for (const page of [red, blue]) {
    await page.locator('#async-map').selectOption('canyon');
    await page.locator('#async-consent').check();
  }
  await red.locator('#async-create').click();
  const id = await red.locator('#async-id').inputValue();
  await blue.locator('#async-join-id').fill(id);
  await blue.locator('#async-join').click();
  await expectWaiting(blue);
  await red.locator('#async-resume').click();
  await expect(red.locator('.board .tile')).toHaveCount(320);
  red.once('dialog', (dialog) => dialog.accept());
  await red.locator('#end').click();
  await expectWaiting(red);
  await expect(red.locator('#async-slot')).toHaveValue(ASYNC_KEYS[1]);
  const first = await download(red);
  expect(JSON.parse(first.buffer.toString())).toMatchObject({ mapId: 'canyon', matchId: id });
  await blue.locator('#async-file').setInputFiles(first);
  await expect(blue.locator('#async-preview')).toContainText(id);
  await blue.locator('#async-slot').selectOption(ASYNC_KEY);
  await expect(blue.locator('#async-accept')).toHaveCount(0);
  await blue.locator('#async-slot').selectOption(ASYNC_KEYS[2]);
  await expectWaiting(blue);
  await blue.locator('#async-lobby').screenshot({ path: info.outputPath('systems-async-slots-phone.png') });
  await blue.locator('#async-file').setInputFiles(first);
  await blue.locator('#async-accept').click();
  await expect(blue.locator('.board .tile')).toHaveCount(320);
  expect(await slot(blue)).toBe('');
  expect(await slot(red)).toBe('');
});

test('three-army file reaches only the next player and the board survives reload', async ({ page, blue }, info) => {
  for (const p of [page, blue]) {
    await p.goto('/');
    await lobby(p);
    await p.locator('#async-multi').click();
  }
  const red = page.locator('#relay'),
    second = blue.locator('#relay');
  await red.getByText('作成 / 参加').click();
  const id = await red.locator('input[readonly]').inputValue();
  await expect(red.locator('details textarea[readonly]')).toHaveValue(new RegExp(id));
  const setup = second.locator('.invite-import');
  await setup.locator('summary').click();
  await setup.locator('textarea').fill(await red.locator('details textarea[readonly]').inputValue());
  await setup.locator('button').first().click();
  await expect(second.locator('select').last()).toHaveValue('army2');
  await expect(second.locator('input')).toHaveValue(id);
  await second.getByText('Create / Join').click();
  await expect(second.locator('.relay-board')).toHaveCount(0);
  page.once('dialog', (dialog) => dialog.accept());
  await red.getByText('ターン終了').click();
  const [file] = await Promise.all([page.waitForEvent('download'), red.getByText('次の軍へ書き出す').click()]);
  await expect(red.getByText('対局IDをコピー')).toBeVisible();
  await second.getByText('Drop one turn file', { exact: false }).evaluate(
    (el, content) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([content], 'turn.json', { type: 'application/json' }));
      const event = new Event('drop', { cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: transfer });
      el.dispatchEvent(event);
    },
    await readFile(await file.path(), 'utf8'),
  );
  await expect(second.locator('.relay-board')).toBeVisible();
  await blue.reload();
  await lobby(blue);
  await blue.locator('#async-inbox summary').click();
  await blue.locator('#async-inbox [data-status=received]').click();
  await expect(second.locator('.relay-board')).toBeVisible();
  await second.screenshot({ path: info.outputPath('systems-relay-phone.png') });
  const receipt = await second.locator('.turn-receipt').inputValue();
  await red.locator('summary').filter({ hasText: '手番受領確認' }).click();
  await red.locator('.turn-receipt').fill(receipt);
  await red.getByRole('button', { name: '受領を確認', exact: true }).click();
  await expect(red.locator('nav')).toContainText('返信待ち');
});

test('relay plans remain private and slots remember their own map and CPU lineup', async ({ page }) => {
  await page.goto('/');
  await lobby(page);
  await page.locator('#async-multi').click();
  const d = page.locator('#relay');
  await d.locator('nav button').nth(1).click();
  await d.locator('#relay-map').selectOption({ index: 1 });
  await d.locator('#relay-cpu').selectOption('1');
  await d.getByText('作成 / 参加').click();
  await d.locator('[data-assist=plan]').click();
  await d.locator('[data-plan=defend]').click();
  await d.locator('.relay-board .tile').first().click();
  await expect(d.locator('.plan-pin')).toHaveCount(1);
  await page.reload();
  await lobby(page);
  await page.locator('#async-multi').click();
  await expect(d.locator('#relay-map')).toBeVisible();
  await d.locator('nav button').nth(1).click();
  await expect(d.locator('.plan-pin')).toHaveCount(1);
  await expect(d).toContainText('前哨基地強襲 · CPU × 1');
  page.once('dialog', (dialog) => dialog.accept());
  await d.getByText('ターン終了').click();
  const [file] = await Promise.all([page.waitForEvent('download'), d.getByText('次の軍へ書き出す').click()]);
  expect(JSON.parse(await readFile(await file.path(), 'utf8'))).not.toHaveProperty('plans');
});

test('relay worker verifies an intervening CPU on the canyon map', async ({ page, blue }) => {
  for (const p of [page, blue]) {
    await p.goto('/');
    await lobby(p);
    await p.locator('#async-multi').click();
    await p.locator('#relay-map').selectOption('canyon');
    await p.locator('#relay-cpu').selectOption('army2');
  }
  const red = page.locator('#relay'),
    third = blue.locator('#relay');
  await red.getByText('作成 / 参加').click();
  await third.locator('select').last().selectOption('army3');
  await third.locator('input').fill(await red.locator('input[readonly]').inputValue());
  await third.getByText('Create / Join').click();
  page.once('dialog', (dialog) => dialog.accept());
  await red.getByText('ターン終了').click();
  const [file] = await Promise.all([page.waitForEvent('download'), red.getByText('次の軍へ書き出す').click()]);
  await third.locator('input[type=file]').setInputFiles({ name: 'cpu.json', mimeType: 'application/json', buffer: await readFile(await file.path()) });
  await expect(third.locator('.relay-board')).toBeVisible({ timeout: 15000 });
});

test('opening CPU and restored CPU matches run off the UI thread', async ({ page }) => {
  await page.goto('/');
  await lobby(page);
  await page.locator('#async-multi').click();
  const d = page.locator('#relay');
  await d.locator('#relay-cpu').selectOption('army1');
  const created = page.waitForEvent('worker', (w) => w.url().includes('relayWorker'));
  await d.getByText('作成 / 参加').click();
  await created;
  await expect(d.locator('.relay-board')).toBeVisible();
  await page.reload();
  await lobby(page);
  const restored = page.waitForEvent('worker', (w) => w.url().includes('relayWorker'));
  await page.locator('#async-multi').click();
  await restored;
  await expect(d.locator('.relay-board')).toBeVisible();
  await d.locator('nav button').nth(1).click();
  await expect(d.locator('#relay-map')).toBeVisible();
});

test('wide four-army exchange restores the far edge and restricts the roster', async ({ page }) => {
  await page.goto('/');
  await lobby(page);
  await page.locator('#async-multi').click();
  const d = page.locator('#relay');
  await expect(d.locator('#relay-map option')).toHaveCount(7);
  await d.locator('select').first().selectOption('4');
  await expect(d.locator('#relay-map option')).toHaveCount(11);
  await d.locator('#relay-map').selectOption('wide');
  const duration = d.locator('#relay-ending');
  await duration.selectOption('unlimited');
  await d.locator('#relay-cpu').selectOption('2');
  await expect(duration).toHaveValue('extended');
  await expect(duration.locator('[value=unlimited]')).toBeDisabled();
  await d.locator('#relay-cpu').selectOption('0');
  await duration.selectOption('unlimited');
  await d.getByText('作成 / 参加').click();
  await expect(d.locator('.relay-board .tile')).toHaveCount(1024);
  await d.locator('.relay-board .tile').last().click();
  await page.reload();
  await lobby(page);
  await page.locator('#async-multi').click();
  await expect(d.locator('.relay-board .tile')).toHaveCount(1024);
  await expect(d.locator('#relay-usage')).toContainText('期限なし · 0/16384命令');
});

test('pending turns sort by handoff date, open the right slot and share a receipt QR', async ({ page }, info) => {
  const id = 'b862427e-92cb-4ee7-891d-2e57bd800c2e';
  const entries = [0, 1].map((i) => {
    const matchId = id.slice(0, -1) + i;
    const red = valueOf(advanceAsyncMatch(valueOf(createAsyncMatch(matchId, 'red')), [{ type: 'endTurn' }]));
    const blue = valueOf(receiveTurn(valueOf(createAsyncMatch(matchId, 'blue')), valueOf(exportTurn(red))));
    return { slot: ASYNC_KEYS[i]!, raw: serializeAsyncMatch(i ? blue : red), id: matchId };
  });
  await page.addInitScript((rows) => {
    rows.forEach(({ slot, raw }) => localStorage.setItem(slot, raw));
    localStorage.setItem(
      'ministr.turnReceipts',
      JSON.stringify(rows.map(({ slot, id }, i) => ({ slot, id, to: 'blue', seq: 1, time: Date.UTC(2026, 0, 1 + i, 12), status: i ? 'received' : 'sent' }))),
    );
  }, entries);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await lobby(page);
  const inbox = page.locator('#async-inbox');
  await inbox.locator('summary').click();
  const matches = inbox.locator('[data-status]');
  await expect(matches.first()).toContainText('受領待ち');
  await inbox.getByText('古い順').click();
  await expect(matches.first()).toContainText('未返信');
  await inbox.getByText('自分の未返信のみ').click();
  await expect(matches).toHaveCount(1);
  await matches.click();
  await expect(page.locator('#async-slot')).toHaveValue(ASYNC_KEYS[1]);
  await page.locator('summary').filter({ hasText: '手番受領確認' }).click();
  await page.getByText('受領QRを表示').click();
  await expect(page.locator('canvas[aria-label="手番受領QR"]')).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator('.turn-receipt')).toHaveValue('MiniStr/TURN ' + entries[1]!.id + ' 1 blue');
  await page.locator('#async-lobby').screenshot({ path: info.outputPath('systems-receipt-qr.png') });
});

test('a private three-army slot restores on another device and cannot replace a second slot with the same ID', async ({ page, blue }) => {
  await openMatch(page, blue);
  await page.locator('#async-multi').click();
  await blue.locator('#async-multi').click();
  const from = page.locator('#relay');
  await from.getByText('作成 / 参加').click();
  const id = await from.locator('input[readonly]').inputValue();
  await from.getByText('この枠のバックアップ・復旧').click();
  const [file] = await Promise.all([page.waitForEvent('download'), from.getByText('自分用バックアップを保存').click()]);
  const to = blue.locator('#relay');
  const restore = async () => {
    await to.getByText('Slot backup & recovery').click();
    blue.once('dialog', (dialog) => dialog.accept());
    await to.getByLabel('Restore to empty slot').setInputFiles({ name: 'private.json', mimeType: 'application/json', buffer: await readFile(await file.path()) });
  };
  await restore();
  await expect(to.locator('input[readonly]')).toHaveValue(id);
  await to.locator('nav button').nth(1).click();
  await restore();
  await expect(to.getByRole('status')).toContainText('This match is in another slot.');
  page.once('dialog', (dialog) => dialog.accept());
  await from.getByText('専用枠を削除').click();
  page.once('dialog', (dialog) => dialog.accept());
  await from.getByRole('button', { name: /直前の削除/ }).click();
  await expect(from.locator('input[readonly]')).toHaveValue(id);
  await expect(to.locator('#relay-map')).toBeVisible();
});
