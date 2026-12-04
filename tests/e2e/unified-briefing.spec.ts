import { expect, type Page, type TestInfo } from '@playwright/test';
import { test } from './helpers/engineTest';
import { openTitlePanel } from './helpers/titleNavigation';

test.describe.configure({ mode: 'parallel' });

for (const width of [390, 1280]) {
  for (const locale of ['ja', 'en'] as const) {
    test(`keeps the map, setup and start action accessible at ${width}/${locale}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
      await page.addInitScript((language) => localStorage.setItem('ministr.locale', language), locale);
      await page.goto('/');
      await page.locator('.title-map-card[data-map-id="canyon"]').click();

      const dialog = page.getByRole('dialog');
      const content = dialog.locator('.briefing-content');
      const zoom = dialog.locator('[data-briefing-zoom]');
      const heading = dialog.locator('#briefing-title');
      const classicStart = dialog.locator('#begin-operation');
      const classicSettings = dialog.locator('#briefing-advanced');
      const classicName = await heading.innerText();
      await expect(heading).toBeFocused();
      await expect(heading).toBeInViewport({ ratio: 1 });
      await expect(content).toHaveJSProperty('scrollTop', 0);
      await expect(classicSettings).toHaveJSProperty('open', false);
      await expect(classicStart).toBeInViewport({ ratio: 1 });
      await expect(dialog.locator('.map-preview')).toBeInViewport();

      const preview = dialog.locator('.map-preview');
      const originalWidth = await preview.evaluate((el) => el.getBoundingClientRect().width);
      await zoom.click();
      await expect(zoom).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => preview.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(originalWidth);
      await zoom.click();
      await expect(zoom).toHaveAttribute('aria-pressed', 'false');

      await classicSettings.locator('> summary').click();
      await expect(dialog.locator('#briefing-supply-mode')).toBeVisible();
      await dialog.locator('#briefing-supply-mode').scrollIntoViewIfNeeded();
      await expect(classicStart).toBeInViewport({ ratio: 1 });
      await classicSettings.locator('> summary').click();

      await dialog.locator('#briefing-match-variants label:has(input[value="3"])').click();
      await expect(dialog).toHaveCount(1);
      await expect(heading).toContainText(classicName.split(' / ')[0]!);
      await expect(dialog.locator('#four-variants input[value="3"]')).toBeChecked();
      const marker = dialog.locator('#four-site-marker-2');
      await marker.click();
      await expect(marker).toHaveAttribute('aria-pressed', 'true');
      await expect(dialog.locator('#four-site-army1')).toHaveValue('2');
      await expect(dialog.locator('#four-site-army3')).toHaveValue('0');
      const multiSettings = dialog.locator('#four-setup-options');
      await expect(multiSettings).toHaveJSProperty('open', false);
      await multiSettings.locator('> summary').click();
      await expect(dialog.locator('#four-order-0')).toHaveValue('army1');
      await dialog.locator('#four-seed').fill('342');
      await expect(dialog.locator('#four-start')).toBeInViewport({ ratio: 1 });
      await dialog.locator('#four-setup-confirm').click();
      await expect(dialog.locator('#four-start')).toBeFocused();
      await dialog.locator('#four-variants label:has(input[value="4"])').click();
      await expect(dialog.locator('[id^="four-site-marker-"]')).toHaveCount(4);
      await dialog.locator('#four-variants label:has(input[value="standard"])').click();
      await expect(dialog.locator('#briefing-match-variants input[value="standard"]')).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await classicStart.click();
      await expect(page.locator('#board-viewport')).toBeFocused();
    });
  }
}

for (const [width, locale, count] of [
  [320, 'ja', 3],
  [320, 'en', 2],
  [390, 'ja', 2],
  [390, 'en', 4],
  [1280, 'ja', 4],
  [1280, 'en', 3],
] as const) {
  test(`starts a ${count}-army observation with reviewed settings at ${width}/${locale}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript((language) => localStorage.setItem('ministr.locale', language), locale);
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto('/');
    await openTitlePanel(page, 'settings');
    await page.locator('#title-cpu-speed').selectOption('4');
    await page.locator('#title-board-zoom').selectOption('150');
    await openTitlePanel(page, 'home');
    await page.locator('.title-map-card[data-map-id="skirmish"]').click();
    const air = page.locator('.briefing-preview [data-unit-domain="air"] dd');
    const unavailable = locale === 'en' ? 'Unavailable' : '利用なし';
    const canProduce = locale === 'en' ? 'Can produce' : '生産可';
    await expect(air).toContainText(canProduce);
    await page.locator('#briefing-mode-spectate').check();
    await expect(page.locator('#briefing-board-zoom')).toHaveValue('150');
    await expect(page.locator('#briefing-cpu-speed')).toHaveValue('4');
    await page.locator('#briefing-board-zoom').selectOption('75');
    await page.locator('#briefing-cpu-speed').selectOption('2');
    await page.locator('#briefing-match-variants label:has(input[value="3"])').click();
    await expect(air).toHaveText(unavailable);
    const ending = page.locator('#four-ending');
    await expect(ending).toHaveValue('standard');
    await expect(ending.locator('option[value="standard"]')).toContainText('30');
    await ending.selectOption('short');
    await expect(page.locator('#four-start-summary')).toContainText('21');
    const variants = page.locator('#four-variants');
    await variants.locator('label:has(input[value="4"])').click();
    await expect(air).toHaveText(unavailable);
    await expect(ending).toHaveValue('short');
    await expect(ending.locator('option[value="standard"]')).toContainText('32');
    await expect(page.locator('#four-start-summary')).toContainText('20');
    await page.locator('#four-setup-summary').click();
    await expect(page.locator('#four-start')).toBeInViewport({ ratio: 1 });
    await page.locator('#four-setup-summary').click();
    await expect(page.locator('#four-setup-board-zoom')).toHaveValue('75');
    await expect(page.locator('#four-setup-cpu-speed')).toHaveValue('2');

    if (count === 2) {
      await variants.locator('label:has(input[value="standard"])').click();
      await expect(air).toContainText(canProduce);
      await expect(page.locator('#briefing-board-zoom')).toHaveValue('75');
      await expect(page.locator('#briefing-cpu-speed')).toHaveValue('2');
      const start = page.locator('#begin-operation');
      await expect(start).toBeInViewport({ ratio: 1 });
      await checkSpectatorLayout(page, info, width, locale);
      await start.click();
      await expect(page.locator('#board-viewport .board')).toHaveAttribute('data-zoom', '75');
      await expect(page.locator('#cpu-speed')).toHaveValue('2');
      await expect(page.locator('.tile.spectate-current')).toBeAttached();
      await page.locator('#spectate-toggle').click();
    } else {
      if (count === 3) await variants.locator('label:has(input[value="3"])').click();
      await expect(page.locator('#four-start')).toBeInViewport({ ratio: 1 });
      await checkSpectatorLayout(page, info, width, locale);
      await page.locator('#four-start').click();
      await expect(page.locator('#four-zoom-label')).toHaveText('75%');
      await expect(page.locator('#four-speed')).toHaveValue('2');
      await expect(page.locator('#four-turn')).toContainText(count === 3 ? '/21' : '/20');
      await page.locator('#four-toggle').click();
      await expect(page.locator('#four-army-screen')).not.toHaveAttribute('data-record-count', '0');
      await page.locator('#four-toggle').click();
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.locator('#four-zoom-label')).toHaveText('75%');
      await page.locator('#four-title').click();
      await page.locator('.title-map-card[data-map-id="multiplayer:strait"]').click();
      await page.locator('#four-mode').selectOption('spectator');
      await expect(page.locator('#four-setup-board-zoom')).toHaveValue('150');
      await expect(page.locator('#four-setup-cpu-speed')).toHaveValue('4');
      await page.locator('#four-setup-board-zoom').selectOption('auto');
      await page.locator('#four-start').click();
      await expect(page.locator('#four-zoom-label')).toHaveText('125%');
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.locator('#four-zoom-label')).toHaveText('100%');
    }
  });
}

async function checkSpectatorLayout(page: Page, info: TestInfo, width: number, locale: string): Promise<void> {
  const section = page.locator('.briefing-spectator');
  await section.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  expect(
    await section.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const [zoom, speed] = [...element.querySelectorAll('select')].map((select) => select.getBoundingClientRect());
      return (
        !!zoom &&
        !!speed &&
        [zoom, speed].every((select) => select.left >= bounds.left && select.right <= bounds.right && select.height >= 44) &&
        (zoom.right <= speed.left || zoom.bottom <= speed.top)
      );
    }),
  ).toBe(true);
  await page.screenshot({ path: info.outputPath(`systems-briefing-spectator-${width}-${locale}.png`) });
}
