import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { test } from './helpers/engineTest';
import { operationData } from '../../src/game/operations.fixture';

test('preview, download and explicitly share the finished match as one PNG', async ({ page }, info) => {
  const scenario = operationData({ id: 'custom-card', name: 'Hidden name', victoryConditions: [{ type: 'survive', untilTurn: 1 }] });
  await page.addInitScript((map) => {
    localStorage.setItem('ministr.locale', 'en');
    localStorage.setItem('ministr.scenarios.custom', JSON.stringify({ schemaVersion: 1, scenarios: [map], history: [] }));
    Object.defineProperties(navigator, {
      canShare: { value: ({ files }: ShareData) => files?.length === 1 && files[0]?.type === 'image/png' },
      share: {
        value: async ({ files }: ShareData) => {
          document.body.dataset.shared = files?.[0]?.size.toString();
          throw new DOMException('cancel', 'AbortError');
        },
      },
    });
  }, scenario);
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.locator('[data-map-id="custom-card"]').click();
  await page.locator('#begin-operation').click();
  await expect(page.locator('.post-card')).toHaveCount(0);
  await page.locator('#end').click();
  await page.locator('.post-match > summary').click();
  await page.getByRole('button', { name: 'Create result card' }).click();
  const card = page.locator('.post-card');
  await expect(card.locator('canvas')).toHaveAccessibleName(/Two-army match.*Victory.*Round/);
  await card.screenshot({ path: info.outputPath('systems-result-card.png') });
  const download = page.waitForEvent('download');
  await card.getByText('Save PNG').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('MiniStr-result.png');
  const png = await readFile(await file.path());
  expect(png.toString('ascii', 1, 4)).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(await page.locator('body').getAttribute('data-shared')).toBeNull();
  await card.getByText('Share image').click();
  await expect(page.locator('body')).toHaveAttribute('data-shared', String(png.length));
  await expect(card.getByRole('status')).toHaveText('Sharing cancelled.');
  await card.getByText('Close result card').click();
  await expect(card.locator('canvas')).toBeHidden();
});

test('multi-army mobile report can save a PNG without Web Share', async ({ page }, info) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await page.setViewportSize({ width: 390, height: 844 });
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.locator('[data-map-id="multiplayer:canal-crossroads"]').click();
  await page.locator('#four-mode').selectOption('custom');
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-manage-arrival').check();
  await page.locator('#four-arrival-army3').selectOption('reserve');
  await page.locator('#four-arrival-army4').selectOption('out');
  await page.locator('#four-start').click();
  for (const surrender of [true, false]) {
    await page.locator('#four-handoff-start').click();
    if (surrender) await page.locator('#four-surrender').click();
    await page.locator('.hud-status [data-human-action="endTurn"]').click();
  }
  await page.locator('#four-review-open').click();
  const card = page.locator('#four-review .post-card');
  await card.getByText('結果の画像カードを作成').click();
  await expect(card.locator('canvas')).toHaveAccessibleName(/第2軍 勝利/);
  await expect(card.getByText('PNGを保存', { exact: true })).toBeVisible();
  await expect(card.getByText('画像を共有')).toHaveCount(0);
  expect(await card.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  await card.screenshot({ path: info.outputPath('systems-result-card-mobile.png') });
});
