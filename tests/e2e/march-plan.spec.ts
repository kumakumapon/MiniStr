import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('a private destination survives a handoff and only moves after confirmation', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('[data-map-id=skirmish]').click();
  await page.locator('input[name=match-mode][value=hotseat]').check();
  await page.locator('#begin-operation').click();
  const assist = page.locator('#classic-assist');
  const board = page.locator('.board');
  const tile = (x: number, y: number) => board.locator(`.tile[data-x="${x}"][data-y="${y}"]`);
  const nav = (name: string) => assist.locator('[data-assist="' + name + '"]');
  const tool = (name: string) => assist.locator('[data-plan="' + name + '"]');
  const before = await page.evaluate(() => localStorage.getItem('ministr.save.auto'));
  await nav('plan').click();
  await tool('march').click();
  await tile(0, 1).click();
  await tile(0, 6).click();
  await tool('march-save').click();
  await expect(assist.locator('.plan-status')).toContainText('予約中 (1, 7)');
  await expect(board.locator('.plan-choice')).toHaveCount(1);
  await assist.screenshot({ path: info.outputPath('systems-march.png') });
  await nav('close').click();
  expect(await page.evaluate(() => localStorage.getItem('ministr.save.auto'))).toBe(before);
  for (let turn = 0; turn < 2; turn++) {
    page.once('dialog', (d) => d.accept());
    await page.locator('#end').click();
    await page.locator('#handoff-start').click();
    if (!turn) await expect(nav('march')).toHaveCount(0);
  }
  await expect(nav('march')).toContainText('1');
  const suggest = nav('march-preview');
  if ((await suggest.innerText()).includes('予約部隊')) await suggest.click();
  await expect(suggest).toContainText('移動候補を確認');
  await suggest.click();
  await expect(tile(0, 1).locator('.unit')).toHaveCount(1);
  const step = await board.locator('.assist-focus').evaluate((el) => [Number(el.getAttribute('data-x')), Number(el.getAttribute('data-y'))]);
  await nav('commit').click();
  await expect(tile(step[0]!, step[1]!).locator('.unit')).toHaveCount(1);
});
test('edit or cancel a multiplayer destination on mobile without any orders', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await page.locator('[data-map-id=skirmish]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-start').click();
  const assist = page.locator('#four-assist');
  await assist.locator('[data-assist=plan]').click();
  await assist.locator('[data-plan=march]').click();
  await assist.locator('select[data-march-unit]').selectOption('0');
  for (const x of [6, 7]) {
    await page.locator(`#four-board > [data-x="${x}"][data-y="6"]`).click();
    await assist.locator('[data-plan=march-save]').click();
    await expect(assist.locator('.plan-status')).toContainText(`Saved (${x + 1}, 7)`);
  }
  await assist.screenshot({ path: info.outputPath('systems-march-mobile.png') });
  await assist.locator('[data-plan=march-cancel]').click();
  await assist.locator('[data-assist=close]').click();
  await expect(assist.locator('[data-assist=march]')).toHaveCount(0);
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
});
