import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('personal objectives and linked tiles stay private across hotseat handoffs', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('input[name="match-mode"][value="hotseat"]').check();
  await page.locator('#begin-operation').click();
  const assist = page.locator('#classic-assist');
  const action = (id: string) => assist.locator('[data-plan="' + id + '"]');
  const original = await page.evaluate(() => localStorage.getItem('ministr.save.auto'));
  await assist.locator('[data-assist=plan]').click();
  await action('goals').click();
  await action('goal-new').click();
  await assist.locator('[data-goal-title]').fill('中央工場を確保');
  await page.locator('.board .tile[data-x="3"][data-y="3"]').click();
  await expect(assist.locator('[data-goal-title]')).toHaveValue('中央工場を確保');
  await action('goal-save').click();
  await expect(action('goal-show-0')).toHaveText('(4, 4)');
  await action('goal-toggle-0').click();
  await expect(assist.getByRole('status')).toContainText('1/1');
  await assist.screenshot({ path: info.outputPath('systems-goals-desktop.png') });
  await action('back').click();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => localStorage.getItem('ministr.save.auto'))).toBe(original);
  expect(await page.evaluate(() => localStorage.getItem('ministr.turnAssist'))).toBeNull();
  for (let turn = 0; turn < 2; turn++) {
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#end').click();
    await page.locator('#handoff-start').click();
    await assist.locator('[data-assist=plan]').click();
    await action('goals').click();
    if (turn === 0) {
      await expect(assist).not.toContainText('中央工場を確保');
      await page.keyboard.press('Escape');
    }
  }
  await expect(assist).toContainText('中央工場を確保');
  await expect(assist.getByRole('status')).toContainText('1/1');
  await action('goal-show-0').click();
  await expect(page.locator('.board .plan-source')).toHaveCount(1);
});

test('four-army objectives can be edited, reopened and removed on a phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-start').click();
  const assist = page.locator('#four-assist');
  const action = (id: string) => assist.locator('[data-plan="' + id + '"]');
  await assist.locator('[data-assist=plan]').click();
  await action('goals').click();
  await action('goal-new').click();
  await assist.locator('[data-goal-title]').fill('<Watch the coast>');
  await action('goal-save').click();
  await expect(assist).toContainText('<Watch the coast>');
  await action('goal-edit-0').click();
  await assist.locator('[data-goal-title]').fill('Guard HQ');
  await page.locator('#four-board > [data-x="2"][data-y="3"]').click();
  await action('goal-save').click();
  await action('goal-toggle-0').click();
  await expect(assist).toContainText('Guard HQ');
  await expect(action('goal-show-0')).toHaveText('(3, 4)');
  await expect(action('goal-toggle-0')).toHaveText('Reopen');
  expect(await assist.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await assist.screenshot({ path: info.outputPath('systems-goals-mobile.png') });
  await action('goal-toggle-0').click();
  await action('goal-delete-0').click();
  await action('goal-confirm-0').click();
  await expect(assist).not.toContainText('Guard HQ');
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
});
