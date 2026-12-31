import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { test } from './helpers/engineTest';
import { openTitlePanel } from './helpers/titleNavigation';

const name = '<先遣隊>';
const group = '西の防衛隊';

function controls(page: Page, multi: boolean) {
  const assist = page.locator(multi ? '#four-assist' : '#classic-assist');
  const board = page.locator(multi ? '#four-board' : '.board');
  const tile = (x: number, y: number) => board.locator(`.tile[data-x="${x}"][data-y="${y}"]`);
  const nav = (action: string) => assist.locator(`[data-assist="${action}"]`);
  const tool = (action: string) => assist.locator(`[data-plan="${action}"]`);
  const goal = { x: multi ? 6 : 0, y: 6 };
  return { assist, board, nav, tool, tile, goal };
}

async function annotate(page: Page, multi: boolean) {
  const { assist, board, nav, tool, tile, goal } = controls(page, multi);
  await nav('groups').click();
  await assist.locator('[data-unit-name]').fill(name);
  await assist.locator('[data-organize=rename]').click();
  await assist.locator('[data-organize=newgroup]').click();
  await assist.locator('[data-group-name]').fill(group);
  await assist.locator('[data-group-member]').first().check();
  await assist.locator('[data-organize=savegroup]').click();
  await expect(assist.locator('[data-organize=cycle-0]')).toContainText(group);

  await nav('plan').click();
  await tool('defend').click();
  await tile(3, 3).click();
  await tool('route').click();
  await tile(3, 4).click();
  await tile(4, 4).click();
  await expect(board.locator('.plan-pin')).toHaveCount(1);
  await expect(board.locator('.plan-route')).toHaveCount(1);
  await tool('march').click();
  await assist.locator('select[data-march-unit]').selectOption('0');
  await tile(goal.x, goal.y).click();
  await tool('march-save').click();
  await expect(assist.locator('.plan-status')).toContainText(`予約中 (${goal.x + 1}, 7)`);
  await nav('close').click();
}

async function expectRestored(page: Page, multi: boolean) {
  const { assist, board, nav, tool, goal } = controls(page, multi);
  await expect(assist.locator('[data-organize=cycle-0]')).toContainText(group);
  await expect(nav('march')).toContainText('1');
  await nav('groups').click();
  await expect(assist.locator('[data-roster=naming]')).toContainText(name);
  await expect(assist.locator('.army-groups')).toContainText(group);
  await nav('plan').click();
  await expect(board.locator('.plan-pin .plan-defend')).toHaveCount(1);
  await expect(assist.locator('.plan-panel ol')).toContainText('防衛 (4, 4)');
  await expect(board.locator('.plan-route')).toHaveCount(1);
  await expect(assist.locator('.plan-panel ol')).toContainText('(4, 5) → (5, 5)');
  await tool('march').click();
  await expect(assist.locator('.plan-status')).toContainText(`予約中 (${goal.x + 1}, 7)`);
  await nav('close').click();
}

async function chooseFour(page: Page) {
  await page.locator('[data-map-id=skirmish]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
}

async function fourSlot(page: Page, action: 'save' | 'load') {
  await page.locator('.four-tools').evaluate((element) => {
    (element as HTMLDetailsElement).open = true;
  });
  await page.locator(`[data-${action}-slot="0"]`).click();
}

test('a classic manual save restores plans after a full reload without issuing orders', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-map-id=skirmish]').click();
  await page.locator('#begin-operation').click();
  await annotate(page, false);
  const commander = page.locator('#classic-assist [data-assist=commander]');
  await commander.click();
  await page.locator('#commander-destination').selectOption('0');
  for (const value of ['guard', 'march']) {
    await page.locator('#commander-mission').selectOption(value);
    await page.locator('#mission-add').click();
  }
  await page.getByRole('button', { name: '優先順位を上げる 2' }).click();
  await page.locator('#commander [data-delegate=stop]').click();
  await page.locator('#save').click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
  expect(saved.commands).toEqual([]);
  expect(saved.plans).toMatchObject([{ army: 'red', pins: [{ kind: 'defend', at: { x: 3, y: 3 } }] }]);
  await page.reload();
  await openTitlePanel(page, 'records', true);
  await page.locator('.load-save-slot[data-save-slot="manual"]').click();
  expect(saved.plans[0].missions).toHaveLength(2);
  await commander.click();
  await expect(page.locator('#commander-mission')).toHaveValue('guard');
  await page.locator('#commander [data-delegate=stop]').click();
  await expectRestored(page, false);
});

test('a four-army manual slot restores planning overlays, groups and reservations after reload', async ({ page }) => {
  await page.goto('/');
  await chooseFour(page);
  await page.locator('#four-start').click();
  await annotate(page, true);
  await fourSlot(page, 'save');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ministr.fourArmy.save.1'))).not.toBeNull();
  await page.reload();
  await chooseFour(page);
  await fourSlot(page, 'load');
  await expectRestored(page, true);
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
});

test('asynchronous plans remain on this device across reload and stay out of the turn file', async ({ page }) => {
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await page.locator('#open-async').click();
  await page.locator('#async-consent').check();
  await page.locator('#async-create').click();
  await page.locator('#async-resume').click();
  await annotate(page, false);
  await page.locator('#async-leave').click();
  await expect(page.locator('#async-resume')).toBeVisible();
  await page.reload();
  await openTitlePanel(page, 'records');
  await page.locator('#open-async').click();
  await page.locator('#async-resume').click();
  await expectRestored(page, false);
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('#end').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#async-export').click()]);
  const text = await readFile(await file.path(), 'utf8');
  expect(JSON.parse(text)).not.toHaveProperty('plans');
  expect(text).not.toContain(name);
  expect(text).not.toContain(group);
  expect(JSON.parse(text).turns).toEqual([[{ type: 'endTurn' }]]);
});
