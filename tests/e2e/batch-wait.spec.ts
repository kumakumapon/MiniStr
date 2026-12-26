import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('preview a single tile, filter, cancel or commit a batch and undo together', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('[data-map-id=skirmish]').click();
  await page.locator('#begin-operation').click();
  const assist = page.locator('#classic-assist');
  const action = (name: string) => assist.locator('[data-assist="' + name + '"]');
  const before = await action('units').innerText();
  await action('units').click();
  await action('batch').click();
  const tile = page.locator('.board .tile[data-x="0"][data-y="1"]');
  await tile.click();
  await expect(action('batch-apply')).toBeDisabled();
  await tile.click();
  await expect(action('batch-apply')).toHaveText('1部隊を待機させる');
  await action('batch-all').click();
  await assist.locator('select[data-batch-kind]').selectOption({ index: 1 });
  const selected = await assist.locator('.assist-list > div').count();
  expect(selected).toBeGreaterThan(0);
  await expect(page.locator('.board .assist-choice')).toHaveCount(selected);
  await assist.screenshot({ path: info.outputPath('systems-batch-wait.png') });
  page.once('dialog', (d) => d.dismiss());
  await action('batch-apply').click();
  await expect(action('batch-apply')).toBeEnabled();
  page.once('dialog', (d) => d.accept());
  await action('batch-apply').click();
  await expect(action('units')).not.toHaveText(before);
  await page.locator('#undo').click();
  await expect(action('units')).toHaveText(before);
});

test('mobile multiple armies record one command per unit and allow a single undo', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await page.locator('[data-map-id=skirmish]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-start').click();
  const assist = page.locator('#four-assist');
  const ready = assist.locator('[data-assist=units]');
  const initial = await ready.innerText();
  await ready.click();
  await assist.locator('[data-assist=batch]').click();
  await expect
    .poll(() =>
      assist.locator('[data-assist=close]').evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }),
    )
    .toBe(true);
  const n = await assist.locator('.assist-list > div').count();
  expect(n).toBeGreaterThan(1);
  await assist.screenshot({ path: info.outputPath('systems-batch-wait-mobile.png') });
  page.once('dialog', (d) => d.accept());
  await assist.locator('[data-assist=batch-apply]').click();
  await expect(ready).toBeDisabled();
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', String(n));
  await page.locator('#four-undo').click();
  await expect(ready).toHaveText(initial);
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
});
