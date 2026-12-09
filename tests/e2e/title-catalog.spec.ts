import { expect, test } from '@playwright/test';

for (const locale of ['ja', 'en'] as const) {
  test(`browse and combine battlefield filters with the keyboard in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((language) => localStorage.setItem('ministr.locale', language), locale);
    await page.goto('/');
    const catalog = page.locator('#title-catalog');
    await catalog.getByRole('tab', { selected: true }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#title-category-battle')).toBeFocused();
    await expect(page.locator('#title-category-battle')).toHaveAttribute('aria-selected', 'true');
    await catalog.locator('summary').click();
    const green = catalog.locator('[data-map-id="skirmish"]');
    await expect(green.locator('.title-map-name')).toHaveText(locale === 'ja' ? '緑の国境' : 'Green Border');
    const outposts = catalog.locator('[data-map-id="outpost-assault"], [data-map-id="outpost"]');
    await expect(outposts.locator('.title-map-name')).toHaveText(
      locale === 'ja' ? ['前哨基地強襲・改', '中央都市の争奪'] : ['Outpost Assault Revised', 'Contest for the Central Towns'],
    );
    await page.locator('#title-filter-armies').selectOption('4');
    await page.locator('#title-filter-size').selectOption('wide');
    const result = catalog.locator('.title-map-card');
    await expect(result).toHaveCount(3);
    expect(await result.evaluateAll((cards) => cards.map((card) => card.getAttribute('data-map-id')))).toEqual([
      'multiplayer:frontier',
      'multiplayer:wide',
      'multiplayer:wide-homelands',
    ]);
    await expect(result.first()).toContainText('32×32');
    await expect(result.first().locator('.map-preview-property').first()).toBeVisible();
    await expect(result.first().locator('.map-preview-terrain, .map-preview-unit')).toHaveCount(0);
    await page.locator('#title-filter-terrain').selectOption('water');
    await expect(result).toHaveCount(1);
    await expect(result.first()).toHaveAttribute('data-map-id', 'multiplayer:wide-homelands');
    await expect(result.first()).toContainText(locale === 'ja' ? '広域・四つの国土' : 'Four Homelands Wide');
    await page.locator('#title-filter-armies').selectOption('3');
    await expect(result).toHaveCount(0);
    await expect(catalog.getByRole('status')).toHaveText(locale === 'ja' ? '該当する戦域がありません。' : 'No matching battlefields.');
    await page.locator('#title-filter-reset').click();
    await expect(page.locator('#title-category-battle')).toHaveAttribute('aria-selected', 'true');
    await page.locator('#title-filter-armies').selectOption('3');
    await expect(green.locator('.title-map-name')).toHaveText(locale === 'ja' ? '緑の平原' : 'Green Plains');
    await green.click();
    await expect(page.locator('#briefing-title')).toHaveText(locale === 'ja' ? '緑の平原' : 'Green Plains');
    await expect(page.locator('#four-variants input:checked')).toHaveValue('3');
    await page.locator('#four-close').click();
    await expect(catalog.locator('[data-map-id="skirmish"]')).toBeFocused();
    await expect(page.locator('#title-filter-armies')).toHaveValue('3');
    await page.locator('#title-filter-reset').click();
    await page.locator('#title-category-exercise').click();
    await expect(catalog.locator('[data-map-id="tactics-logistics"]')).toBeVisible();
    await page.locator('#title-filter-clear').selectOption('cleared');
    await expect(result).toHaveCount(0);
    await page.locator('#title-filter-clear').selectOption('uncleared');
    await expect(catalog.locator('[data-map-id="tactics-logistics"]')).toBeVisible();
  });
}
