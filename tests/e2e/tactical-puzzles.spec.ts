import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('play fourteen tactical puzzles from the title without changing the suspended match', async ({ page }, info) => {
  // This uninterrupted run includes all fourteen solutions and two screenshots.
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  const launch = page.locator('#open-tactical-puzzles');
  await expect(launch).toBeVisible();
  const saves = () =>
    page.evaluate(() =>
      Object.entries(localStorage)
        .filter(([k]) => k.startsWith('ministr.save') || k.includes('campaign') || k.includes('records'))
        .sort(),
    );
  const before = await saves();
  await launch.click();
  const dialog = page.locator('#tactical-puzzles');
  const tap = async (...cells: string[]) => {
    for (const cell of cells) await dialog.locator(`[data-puzzle-cell="${cell}"]`).click();
  };
  const action = (id: string) => dialog.locator(`[data-action="${id}"]`);
  await expect(dialog).toContainText('Orders left 2 / 2');
  await tap('0,0');
  await page.screenshot({ path: info.outputPath('systems-puzzles-desktop.png') });
  await tap('3,0');
  await action('undo').click();
  await tap('0,0', '3,0', '3,1', '4,1');
  await expect(dialog.getByRole('status')).toHaveText('Objective complete!');
  await action('next').click();
  await page.setViewportSize({ width: 360, height: 720 });
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await tap('4,2');
  await page.screenshot({ path: info.outputPath('systems-puzzles-mobile.png') });
  await tap('4,1', '0,1', '4,1', '5,1');
  await expect(dialog.getByRole('status')).toHaveText('Objective complete!');
  await action('next').click();
  await tap('2,3', '3,1', '1,1', '4,1');
  await action('capture').click();
  await action('turn').click();
  await tap('4,1');
  await action('capture').click();
  await expect(dialog).toContainText('Solved 3 / 18');
  await action('next').click();
  await tap('2,2', '2,1', '1,1', '4,1');
  await action('next').click();
  await tap('0,3', '1,2');
  await action('turn').click();
  await tap('1,1', '5,1');
  await action('next').click();
  await tap('5,3', '5,1', '0,1', '1,1', '2,1');
  await action('next').click();
  await tap('0,1', '3,1');
  await action('next').click();
  await tap('0,1', '3,1', '0,3', '1,2');
  await action('turn').click();
  await tap('1,1', '5,1');
  await action('next').click();
  await tap('4,2', '4,1', '0,1', '4,1', '5,1');
  await action('turn').click();
  await tap('5,1', '5,2');
  await action('capture').click();
  await action('turn').click();
  await tap('5,2');
  await action('capture').click();
  await action('next').click();
  await tap('2,2', '2,1', '2,3', '3,1', '1,1', '4,1');
  await action('capture').click();
  await action('turn').click();
  await tap('4,1');
  await action('capture').click();
  await action('next').click();
  await tap('0,0', '3,0');
  await action('turn').click();
  await tap('3,0', '5,0');
  await action('next').click();
  await dialog.locator('.puzzle-solution summary').click();
  await expect(dialog.locator('.puzzle-solution li')).toHaveCount(3);
  await tap('0,1', '2,2', '3,3', '3,2', '1,2', '4,2');
  await action('next').click();
  await tap('2,3', '2,2', '5,1', '3,2', '4,2', '1,2');
  await action('next').click();
  await tap('0,0', '1,0', '2,0', '5,3', '4,3', '3,3');
  await expect(dialog).toContainText('Solved 14 / 18');
  await action('next').click();
  await expect(dialog.getByRole('group', { name: 'Beach assault' })).toBeVisible();
  await action('close').click();
  await expect(dialog).toHaveCount(0);
  await expect(launch).toBeFocused();
  await launch.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Solved 14 / 18');
  await expect(dialog).toContainText('Best 6');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(launch).toBeFocused();
  expect(await saves()).toEqual(before);
});

test('solution playback keeps the unfinished attempt and grants no credit', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await page.locator('#open-tactical-puzzles').click();
  const dialog = page.locator('#tactical-puzzles');
  const action = (id: string) => dialog.locator(`[data-action="${id}"]`);
  await dialog.locator('[data-puzzle-cell="0,0"]').click();
  await dialog.locator('[data-puzzle-cell="3,0"]').click();
  await action('demo').click();
  await expect(dialog.getByText('Solution · 2/2')).toBeVisible();
  await expect(dialog).toContainText('Solved 0 / 18');
  await action('return').click();

  await expect(dialog).toContainText('Orders left 1 / 2');
  await expect(dialog).toContainText('Solved 0 / 18');
});

test('launch, land and take the harbor from an existing fourteen-puzzle record', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.addInitScript(() => {
    localStorage.setItem('ministr.locale', 'en');
    localStorage.setItem(
      'ministr.puzzle.clear',
      JSON.stringify(['crossfire', 'landing', 'factory', 'relief', 'supply', 'pincer', 'range', 'convoy', 'bridgehead', 'siege', 'relay', 'breach', 'screen', 'counter']),
    );
  });
  await page.goto('/');
  const launch = page.locator('#open-tactical-puzzles');
  await launch.click();
  const dialog = page.locator('#tactical-puzzles');
  const action = (id: string) => dialog.locator(`[data-action="${id}"]`);
  const tap = async (...cells: string[]) => {
    for (const cell of cells) await dialog.locator(`[data-puzzle-cell="${cell}"]`).click();
  };
  await action('problem-14').click();
  await tap('4,2', '4,1', '1,0', '5,0', '5,1', '0,1', '4,1', '5,1');
  await action('next').click();
  await tap('0,3', '2,1', '0,1', '3,1', '4,1');
  await action('turn').click();
  await tap('4,1', '5,1');
  await action('next').click();
  await tap('2,3', '4,2', '4,1', '0,1', '3,1', '4,1');
  for (let i = 0; i < 2; i++) {
    await action('turn').click();
    await tap('4,1');
    await action('capture').click();
  }
  await action('next').click();
  await expect(dialog).toContainText('Solved 17 / 18');
  await tap('0,1', '4,1', '5,1', '0,3', '3,2');
  await expect(dialog).toContainText('Launch');
  await page.screenshot({ path: info.outputPath('systems-puzzles-carrier.png') });
  await tap('4,2');
  await action('turn').click();
  await tap('4,2', '5,2', '5,1', '5,2');
  await action('capture').click();
  await action('turn').click();
  await tap('5,2');
  await action('capture').click();
  await expect(dialog).toContainText('Solved 18 / 18');
  await expect(action('next')).toHaveText('Finish');
  await action('next').click();
  await expect(dialog).toHaveCount(0);
  await expect(launch).toBeFocused();
  await launch.click();
  await expect(action('problem-17')).toContainText('Best 10');
});
