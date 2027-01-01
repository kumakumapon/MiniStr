import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { ASYNC_KEY, advanceAsyncMatch, createAsyncMatch, exportTurn, serializeAsyncMatch } from '../../src/game/asyncTurns';
import { valueOf } from '../../src/game/operations.fixture';
import { test } from './helpers/engineTest';
import { openTitlePanel } from './helpers/titleNavigation';

const id = 'b862427e-92cb-4ee7-891d-2e57bd800c2e';
const red = valueOf(createAsyncMatch(id, 'red'));
const passed = valueOf(advanceAsyncMatch(red, [{ type: 'endTurn' }]));
const slot = (page: Page) => page.evaluate((key) => localStorage.getItem(key), ASYNC_KEY);

async function open(page: Page, raw: string) {
  await page.addInitScript(([key, content]) => localStorage.setItem(key!, content!), [ASYNC_KEY, raw]);
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await page.locator('#open-async').click();
}

async function failNextSave(page: Page) {
  await page.evaluate((key) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (key !== k) return write.call(this, k, v);
      Storage.prototype.setItem = write;
      throw new DOMException('Quota exhausted', 'QuotaExceededError');
    };
  }, ASYNC_KEY);
}

test('quota errors preserve the pending handoff and the board until retry', async ({ page }) => {
  const joined = serializeAsyncMatch(valueOf(createAsyncMatch(id, 'blue')));
  await open(page, joined);
  await page.locator('#async-file').setInputFiles({ name: 'turn.json', mimeType: 'application/json', buffer: Buffer.from(valueOf(exportTurn(passed))) });
  await failNextSave(page);
  await page.locator('#async-accept').click();
  await expect(page.locator('#async-status')).toHaveAttribute('data-error', 'save');
  expect(await slot(page)).toBe(joined);
  await page.locator('#async-accept').click();
  await expect(page.locator('#async-leave')).toBeVisible();
  await expect(page.locator('#save, #open-title, #undo, #import-replay, #map')).toHaveCount(0);
  const before = await slot(page);
  await failNextSave(page);
  page.on('dialog', (d) => d.accept());
  await page.locator('#end').click();
  await expect(page.locator('.status-message')).toContainText('保存できず');
  await expect(page.locator('#end')).toBeEnabled();
  expect(await slot(page)).toBe(before);
  await page.locator('#end').click();
  await expect(page.locator('#async-export')).toBeVisible();
  expect(JSON.parse((await slot(page))!).turns).toHaveLength(2);
});

test('a second tab cannot commit and a changed slot stops the old board', async ({ page, context }) => {
  const original = serializeAsyncMatch(red);
  await open(page, original);
  await page.locator('#async-resume').click();
  await expect(page.locator('#end')).toBeEnabled();
  const other = await context.newPage();
  await other.goto('/');
  await openTitlePanel(other, 'records');
  await other.locator('#open-async').click();
  await other.locator('#async-resume').click();
  await expect(other.locator('#async-status')).toHaveAttribute('data-error', 'unavailable');
  expect(await slot(other)).toBe(original);
  const changed = serializeAsyncMatch(passed);
  await other.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: ASYNC_KEY, value: changed });
  await expect(page.locator('#end')).toBeDisabled();
  await expect(page.locator('#storage-session-export')).toBeVisible();
  await page.locator('#async-leave').click();
  await expect(page.locator('#async-status')).toHaveAttribute('data-error', 'conflict');
  expect(await slot(page)).toBe(changed);
});

test('restore a damaged slot only after the overwrite warning and backup confirmation', async ({ page }) => {
  const broken = '{missing-history';
  await open(page, broken);
  const [raw] = await Promise.all([page.waitForEvent('download'), page.locator('#async-raw').click()]);
  expect(await readFile(await raw.path(), 'utf8')).toBe(broken);
  await page.locator('#async-close').click();
  const draft = serializeAsyncMatch(valueOf(advanceAsyncMatch(red, [{ type: 'move', unitId: 'r1', destination: { x: 0, y: 4 } }])));
  const backup = { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, entries: [[ASYNC_KEY, draft]] })) };
  const messages: string[] = [];
  page.on('dialog', (d) => {
    messages.push(d.message());
    return messages.length === 1 ? d.dismiss() : d.accept();
  });
  await page.locator('#backup-import').setInputFiles(backup);
  await expect.poll(() => messages.length).toBe(1);
  expect(messages[0]).toContain('非同期対戦');
  expect(await slot(page)).toBe(broken);
  await page.locator('#backup-import').setInputFiles(backup);
  await expect.poll(() => slot(page)).toBe(draft);
  expect(messages).toHaveLength(3);
  await openTitlePanel(page, 'records');
  await page.locator('#open-async').click();
  await page.locator('#async-resume').click();
  await expect(page.locator('.tile[data-x="0"][data-y="4"] .unit.red')).toBeVisible();
});

test('restores a private slot into an empty slot and validates pasted turns without overwriting on preview', async ({ page }) => {
  const blue = valueOf(createAsyncMatch(id, 'blue'));
  const raw = serializeAsyncMatch(blue);
  await page.goto('/');
  await page.locator('#open-async').click();
  await page.getByText('この枠のバックアップ・復旧').click();
  const picker = page.getByLabel('空き枠に復元');
  await picker.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.locator('#async-status')).not.toBeEmpty();
  expect(await slot(page)).toBeNull();
  page.once('dialog', (dialog) => dialog.accept());
  await picker.setInputFiles({ name: 'private.json', mimeType: 'application/json', buffer: Buffer.from(raw) });
  await page.getByText('手番JSONを貼り付け').click();
  await page.getByLabel('手番JSONを貼り付け').fill(valueOf(exportTurn(passed)));
  await page.getByText('貼り付けた手番を検証').click();
  await expect(page.locator('#async-accept')).toBeVisible();
  expect(await slot(page)).toBe(raw);
});

test('copy uses only the public turn, with file export still available', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    });
  });
  await open(page, serializeAsyncMatch(passed));
  await page.getByText('手番JSONをコピー', { exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', valueOf(exportTurn(passed)));
  await expect(page.locator('#async-export')).toBeVisible();
});

test('restores a confirmed receipt to the selected slot only for the sealed turn', async ({ page }) => {
  await page.goto('/');
  await page.locator('#open-async').click();
  await page.getByText('この枠のバックアップ・復旧').click();
  const picker = page.getByLabel('空き枠に復元');
  const receipt = { id, slot: ASYNC_KEY + '.2', seq: 1, to: 'blue', status: 'confirmed', time: Date.now() };
  const file = (seq: number) => ({
    name: 'private.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'ministr-private-slot-1', record: JSON.parse(serializeAsyncMatch(passed)), receipt: { ...receipt, seq } })),
  });
  await picker.setInputFiles(file(2));
  await expect(page.locator('#async-status')).not.toBeEmpty();
  expect(await slot(page)).toBeNull();
  page.once('dialog', (d) => d.accept());
  await picker.setInputFiles(file(1));
  await expect(page.locator('#async-export')).toBeVisible();
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('ministr.turnReceipts')))!)).toEqual([{ ...receipt, slot: ASYNC_KEY }]);
});

test('undo a slot deletion in this lobby with the same full restore checks', async ({ page }) => {
  const raw = serializeAsyncMatch(passed);
  await open(page, raw);
  page.once('dialog', (d) => d.accept());
  await page.locator('#async-delete').click();
  const undo = page.getByRole('button', { name: /直前の削除/ });
  await expect(undo).toBeVisible();
  expect(await slot(page)).toBeNull();
  page.once('dialog', (d) => d.accept());
  await undo.click();
  await expect(page.locator('#async-export')).toBeVisible();
  expect(await slot(page)).toBe(raw);
});
