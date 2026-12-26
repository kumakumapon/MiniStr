import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('group membership, cycling and handoff are private and issue no orders', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('input[name="match-mode"][value="hotseat"]').check();
  await page.locator('#begin-operation').click();
  const assist = page.locator('#classic-assist');
  const tab = assist.locator('[data-assist=groups]');
  const member = assist.locator('[data-group-member]');
  const save = assist.locator('[data-organize=savegroup]');
  const shortcut = assist.locator('[data-organize=cycle-0]');
  const original = await page.evaluate(() => localStorage.getItem('ministr.save.auto'));
  await tab.click();
  await assist.locator('[data-organize=newgroup]').click();
  await expect(save).toBeDisabled();
  await assist.locator('[data-group-name]').fill('<前線>');
  await member.nth(0).check();
  await member.nth(1).check();
  await save.click();
  await expect(shortcut).toContainText('<前線> · 未行動 2/2');
  expect(await page.evaluate(() => localStorage.getItem('ministr.turnAssist'))).toBeNull();
  await assist.screenshot({ path: info.outputPath('systems-groups-desktop.png') });
  await shortcut.click();
  const selected = page.locator('.tile.selected');
  await expect(selected).toHaveCount(1);
  const first = await selected.getAttribute('data-x');
  await shortcut.click();
  await expect(selected).toHaveCount(1);
  expect(await selected.getAttribute('data-x')).not.toBe(first);
  expect(await page.evaluate(() => localStorage.getItem('ministr.save.auto'))).toBe(original);
  for (let turn = 0; turn < 2; turn++) {
    page.once('dialog', (d) => d.accept());
    await page.locator('#end').click();
    await expect(page.locator('#handoff-start')).toBeVisible();
    await expect(shortcut).toHaveCount(0);
    await page.locator('#handoff-start').click();
    if (!turn) {
      await tab.click();
      await expect(assist).not.toContainText('<前線>');
    }
  }
  await expect(shortcut).toBeVisible();
  await tab.click();
  await assist.locator('[data-organize=editgroup-0]').click();
  await assist.locator('[data-group-name]').fill('西');
  await member.nth(1).uncheck();
  await save.click();
  await expect(shortcut).toContainText('西 · 未行動 1/1');
  page.once('dialog', (d) => d.accept());
  await assist.locator('[data-organize=deletegroup-0]').click();
  await expect(shortcut).toHaveCount(0);
});

test('four-army mobile group editor and direct member selection', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-start').click();
  const assist = page.locator('#four-assist');
  await assist.getByRole('button', { name: 'Unit groups' }).click();
  await assist.locator('[data-organize=newgroup]').click();
  await assist.locator('[data-group-name]').fill('Vanguard');
  await assist.locator('[data-group-member]').first().check();
  await assist.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await assist.screenshot({ path: info.outputPath('systems-groups-mobile.png') });
  expect(await assist.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await assist.locator('[data-organize=savegroup]').click();
  await expect(assist.locator('.army-groups')).toContainText('Vanguard');
  await assist.locator('[data-organize=member-0-0]').click();
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
  await expect(assist.locator('[data-assist=groups]')).toHaveAttribute('aria-expanded', 'false');
});
