import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';
import { openTitlePanel } from './helpers/titleNavigation';

test('a live multi-army loss is timed once, including after replay', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.locator('[data-map-id="multiplayer:canal-crossroads"]').click();
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-manage-arrival').check();
  await page.locator('#four-arrival-army3').selectOption('reserve');
  await page.locator('#four-arrival-army4').selectOption('out');
  await page.locator('#four-start').click();
  await page.locator('.four-playback-options summary').click();
  await page.locator('#four-speed').selectOption('4');
  await page.locator('#four-surrender').click();
  await expect(page.locator('.four-reservation-status')).toContainText('降伏を予約済み');
  const stats = () => page.evaluate(() => JSON.parse(localStorage.getItem('ministr.player.stats') ?? 'null'));
  expect(await stats()).toBeNull();
  await page.locator('.hud-status [data-human-action="endTurn"]').click();
  await expect(page.locator('#four-rematch')).toBeVisible({ timeout: 15000 });
  const stored = await stats();
  expect(stored.formats[3]).toMatchObject({ wins: 0, losses: 1, draws: 0, timed: 1 });
  if (!(await page.locator('#four-replay').isVisible())) await page.locator('.four-playback-options summary').click();
  await page.locator('#four-replay').click();
  await page.locator('#four-replay-end').click();
  await expect(page.locator('.four-reservation-status')).toContainText('第2ラウンドの境界で降伏');
  await page.locator('#four-replay-close').click();
  expect(await stats()).toEqual(stored);
});

test('personal results fit a phone and remain readable in both languages', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const empty = { wins: 0, losses: 0, draws: 0, timed: 0, seconds: 0 };
    const formats = { classic: empty, 2: empty, 3: { ...empty, wins: 2, losses: 1, timed: 2, seconds: 1660 }, 4: empty };
    const kinds = { infantry: { wins: 2, games: 3 } };
    localStorage.setItem('ministr.player.stats', JSON.stringify({ schemaVersion: 1, formats, kinds }));
  });
  await page.goto('/');
  await openTitlePanel(page, 'records');
  const panel = page.locator('#player-stats');
  await panel.locator(':scope > summary').click();
  await expect(panel.locator('dl')).toContainText('2勝 · 1敗 · 0分');
  await expect(panel.locator('dl')).toContainText('計測 · 2戦');
  await expect(panel.locator('dl')).toContainText('13分50秒');
  await panel.locator('details summary').filter({ hasText: '兵種別成績' }).click();
  await expect(panel.locator('ol')).toContainText('66.7%');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await panel.screenshot({ path: info.outputPath('systems-player-stats-mobile.png') });
  await page.evaluate(() => localStorage.setItem('ministr.locale', 'en'));
  await page.reload();
  await openTitlePanel(page, 'records');
  await expect(panel.locator(':scope > summary')).toHaveText('Player statistics · 3 matches');
});
test('compare dated battlefield results and recover undated history', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const empty = { wins: 0, losses: 0, draws: 0, timed: 0, seconds: 0 };
    const formats = { classic: empty, 2: empty, 3: { ...empty, wins: 1, losses: 1 }, 4: { ...empty, wins: 1 } };
    const recent = [
      ['compact', 3, 'wins', 11, 2, 'normal', new Date(2026, 0, 5, 12).getTime(), [1, 3, { tank: 2 }]],
      ['compact', 3, 'losses', 15],
      ['compact', 4, 'wins', 9, 1, 'easy', new Date(2026, 0, 1, 12).getTime()],
    ];
    localStorage.setItem('ministr.player.stats', JSON.stringify({ schemaVersion: 1, formats, kinds: {}, recent }));
  });
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await page.locator('#battlefield-records > summary').click();
  const box = page.locator('#field-comparison');
  await box.locator(':scope > summary').click();
  const views = box.locator('[data-comparison]');
  await expect(views.first()).toContainText('50%');
  await box.locator('input').first().fill('2026-01-05');
  await expect(views.first()).toContainText('100%');
  await expect(views.last()).toContainText('該当対局なし');
  await box.locator('button').first().click();
  await box.getByLabel('比較指標').selectOption({ label: '平均占領数' });
  await expect(views.first()).toContainText('平均占領数 1.0 (1戦計測)');
  await expect(views.first()).toContainText('平均生産数 3.0 (1戦計測)');
  await expect(views.first()).toContainText('兵種別損失 (1戦計測) · 戦車 2');
  const download = page.waitForEvent('download');
  await box.getByText('CSV出力').click();
  expect((await download).suggestedFilename()).toBe('MiniStr-results.csv');
  await expect(views.first()).toContainText('50%');
  await box.screenshot({ path: info.outputPath('systems-field-comparison.png') });
  await box
    .locator('label select')
    .first()
    .evaluate((field: HTMLSelectElement) => {
      field.options[0]!.value = 'broken';
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
  await expect(views.first()).toContainText('該当対局なし');
});
