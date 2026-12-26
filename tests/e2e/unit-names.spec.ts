import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('unit names follow favorites across turns but stay hidden at a handoff and out of the save', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('input[name="match-mode"][value="hotseat"]').check();
  await page.locator('#begin-operation').click();
  const assist = page.locator('#classic-assist');
  const tab = (name: string) => assist.locator(`[data-assist="${name}"]`);
  const save = assist.locator('[data-organize=rename]');
  const input = assist.locator('[data-unit-name]');
  const original = await page.evaluate(() => localStorage.getItem('ministr.save.auto'));
  await tab('groups').click();
  await input.fill('<先遣隊>');
  await save.click();
  await expect(assist.locator('[data-roster=naming] option:checked')).toContainText('<先遣隊>');
  await tab('organizer').click();
  await assist.locator('[data-roster=unit]').selectOption('0');
  await assist.locator('[data-organize=add]').click();
  const star = assist.locator('.army-stars button').first();
  await expect(star).toContainText('<先遣隊>');
  await star.click();
  await expect(assist.locator('[data-nameplate]')).toHaveText('<先遣隊>');
  await tab('units').click();
  await expect(assist.locator('.assist-list')).toContainText('<先遣隊>');
  await assist.screenshot({ path: info.outputPath('systems-unit-names.png') });
  expect(await page.evaluate(() => localStorage.getItem('ministr.save.auto'))).toBe(original);
  expect(await page.evaluate(() => localStorage.getItem('ministr.turnAssist'))).toBeNull();
  for (let i = 0; i < 2; i++) {
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#end').click();
    await expect(page.locator('#handoff-start')).toBeVisible();
    await expect(star).toHaveCount(0);
    await page.locator('#handoff-start').click();
    if (!i) {
      await tab('groups').click();
      await expect(assist).not.toContainText('<先遣隊>');
    }
  }
  await expect(star).toContainText('<先遣隊>');
});

test('change or remove a multiplayer nickname on a phone without issuing orders', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-start').click();
  const assist = page.locator('#four-assist');
  await assist.locator('[data-assist=groups]').click();
  const units = assist.locator('[data-roster=naming]');
  const input = assist.locator('[data-unit-name]');
  const save = assist.locator('[data-organize=rename]');
  await units.selectOption('1');
  await input.fill('Rook');
  await save.click();
  await expect(units.locator('option:checked')).toContainText('Rook');
  await units.selectOption('0');
  await expect(input).toHaveValue('');
  await input.fill('rook');
  await save.click();
  await expect(assist).toContainText('Name already in use');
  await units.selectOption('1');
  await input.fill('Bishop');
  await save.click();
  await expect(units.locator('option:checked')).toContainText('Bishop');
  await assist.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await assist.screenshot({ path: info.outputPath('systems-unit-names-mobile.png') });
  expect(await assist.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await assist.locator('[data-organize=unname]').click();
  await expect(input).toHaveValue('');
  await expect(units).not.toContainText('Bishop');
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
});
