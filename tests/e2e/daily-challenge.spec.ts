import { openTitlePanel } from './helpers/titleNavigation';
import { expect, test, type Page } from '@playwright/test';
import { chooseCpuAction } from '../../src/ai/rules';
import { AIRLIFT_RULE_VERSION, CURRENT_RULE_VERSION, type GameState } from '../../src/game/types';
import { dailyScenario } from '../../src/game/dailyChallenge';
import { applyGameCommand, createScenarioInitialState, saveGame, type GameCommand, type StorageLike } from '../../src/game';

/** A frontline day whose battlefield is 16 wide; the red hard CPU beats the easy CPU on it (verified in the unit tests). */
const DATE = '2026-02-03';
const CODE = 'D1-20260203-v3';
const NOW = new Date(`${DATE}T12:00:00Z`);

function victorySave(legacy = false) {
  const scenario = dailyScenario(DATE);
  if (!scenario.ok) throw Error(scenario.error);
  const initialState: GameState = createScenarioInitialState(scenario.value);
  if (legacy) initialState.ruleVersion = AIRLIFT_RULE_VERSION;
  let state = initialState;
  const commands: GameCommand[] = [];
  let attack;
  while (!state.winner && state.turn <= 40) {
    const command = chooseCpuAction(state, state.activePlayer === 'red' ? 'hard' : 'easy');
    const next = applyGameCommand(state, command);
    if (!next.ok) throw Error(next.error);
    if (legacy && next.value.winner === 'red' && command.type === 'attack') {
      const position = (id: string) => state.units.find((u) => u.id === id)!.position!;
      attack = { from: position(command.unitId), to: position(command.targetId) };
      break;
    }
    commands.push(command);
    state = next.value;
  }
  const data = new Map<string, string>();
  const storage: StorageLike = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value), removeItem: (key) => void data.delete(key) };
  const saved = saveGame(storage, 'ministr.save.manual', { mapId: scenario.value.id, difficulty: 'normal', initialState, commands, gameState: state });
  if (!saved.ok) throw Error(saved.error);
  return { save: data.get('ministr.save.manual')!, attack };
}
const records = (...dates: string[]) =>
  JSON.stringify({
    schemaVersion: 1,
    records: dates.map((date, index) => ({ date, generation: 'd1', ruleVersion: 10, bestTurns: 10 + index, bestLosses: index, updatedAt: `${date}T00:00:00.000Z` })),
  });
async function open(page: Page, storage: Record<string, string> = {}) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, storage);
  await page.goto('/');
}

test('starts today from the title with one action and the keyboard alone, with fixed conditions', async ({ page }) => {
  await open(page);
  await openTitlePanel(page, 'records');
  const card = page.locator('.daily-card');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-daily-date', DATE);
  await expect(card).toContainText(CODE);
  await expect(card).toContainText('UTC基準');
  await expect(card).toContainText('日本時間では9時');
  await expect(page.locator('.daily-card .title-map-card')).toHaveCount(0);

  await page.locator('#daily-start').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#briefing-title')).toBeVisible();
  await expect(page.locator('.daily-briefing')).toContainText(CODE);
  await expect(page.locator('#briefing-title')).toBeFocused();
  await expect(page.locator('#briefing-supply-mode')).toBeDisabled();
  await expect(page.locator('input[name="match-mode"]').first()).toBeDisabled();
  await expect(page.locator('#difficulty')).toBeDisabled();
  await page.locator('#begin-operation').press('Enter');
  await expect(page.locator('.board')).toBeVisible();
  await expect(page.locator('#difficulty')).toBeDisabled();
  await expect(page.locator('#map')).toHaveValue(/generated-v3-frontline-16-coast-D20260203/);
});

test('fits a phone screen and keeps every control reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { 'ministr.daily.records': records(DATE, '2026-02-02') });
  await openTitlePanel(page, 'records');
  await expect(page.locator('.daily-card')).toBeVisible();
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    screen: document.querySelector('.title-screen')!.scrollWidth,
    box: document.querySelector('.title-screen')!.clientWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
  expect(widths.screen).toBeLessThanOrEqual(widths.box);
  await page.locator('#title-daily-records-heading').click();
  const box = await page.locator('[data-daily-delete]').first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await page.locator('#daily-start').click();
  await expect(page.locator('#briefing-title')).toBeVisible();
});

test('shows records by date, deletes one, and resets all without touching operation records', async ({ page }) => {
  await open(page, { 'ministr.daily.records': records(DATE, '2026-02-02', '2026-02-01'), 'ministr.operations.records': JSON.stringify({ schemaVersion: 1, records: [] }) });
  await openTitlePanel(page, 'records');
  await expect(page.locator('.daily-best')).toHaveText('最短10ターン・損失0');
  await page.locator('#title-daily-records-heading').click();
  await expect(page.locator('.daily-record-list li')).toHaveCount(3);
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator(`[data-daily-delete="2026-02-02"]`).click();
  await expect(page.locator('.daily-record-list li')).toHaveCount(2);
  await expect(page.locator('#title-daily-records-heading')).toBeFocused();
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('#daily-records-reset').click();
  await expect(page.locator('.daily-record-list')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ministr.daily.records'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('ministr.operations.records'))).not.toBeNull();
});

test('records a red victory, copies the ID and retries the same battlefield', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, { 'ministr.save.manual': victorySave().save });
  await page.locator('#title-continue').click();
  await expect(page.locator('.daily-result')).toContainText(CODE);
  await expect(page.locator('.daily-result')).toContainText('最良記録を更新しました');
  await page.locator('#daily-copy-id').click();
  await expect(page.locator('.daily-result')).toContainText('識別子をコピーしました');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CODE);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.daily.records')!));
  expect(stored.records).toHaveLength(1);
  expect(stored.records[0].date).toBe(DATE);

  const heading = await page.locator('.battlefield-heading h2').textContent();
  await page.locator('#restart').click();
  await expect(page.locator('#briefing-title')).toHaveText(heading!);
  await page.locator('#begin-operation').click();
  await expect(page.locator('.battlefield-heading h2')).toHaveText(heading!);
  await expect(page.locator('.game-over')).toHaveCount(0);
});

for (const width of [1280, 390]) {
  test.describe(`daily victory at ${width}px`, () => {
    const touch = width === 390;
    test.use({ viewport: { width, height: 844 }, hasTouch: touch });
    test('winning a resumed v11 daily keeps the newer best and reports no update', async ({ page }, info) => {
      const { save, attack } = victorySave(true);
      if (!attack) throw Error('Expected a winning attack');
      const best = JSON.stringify({
        schemaVersion: 1,
        records: [{ date: DATE, generation: 'd1', ruleVersion: CURRENT_RULE_VERSION, bestTurns: 8, bestLosses: 2, updatedAt: NOW.toISOString() }],
      });
      await open(page, { 'ministr.save.manual': save, 'ministr.daily.records': best, 'ministr.battleScene.settings': '{"twoArmy":false,"multiArmy":false}' });
      await page.locator('#title-continue').click();
      const tile = ({ x, y }: { x: number; y: number }) => page.locator(`.board > button.tile[data-x="${x}"][data-y="${y}"]`);
      if (touch) {
        await tile(attack.from).tap();
        await tile(attack.to).tap();
        await page.locator('#unit-action-menu [data-unit-order="confirm"]').tap();
      } else {
        await tile(attack.from).click();
        await tile(attack.to).click();
      }
      await expect(page.getByRole('dialog', { name: 'プレイヤーの勝利' })).toBeVisible();
      const result = page.locator('.daily-result');
      await expect(result).toContainText('新しいルール版の最良記録を維持しました');
      await expect(result).not.toContainText('最良記録を更新しました');
      expect(await page.evaluate(() => localStorage.getItem('ministr.daily.records'))).toBe(best);
      await page.screenshot({ path: info.outputPath('daily-legacy-win.png'), animations: 'disabled' });
      await page.locator('#result-title-menu').click();
      await openTitlePanel(page, 'records');
      await expect(page.locator('.daily-best')).toHaveText('最短8ターン・損失2');
    });
  });
}

test('restores records from a backup and reloads them in the title', async ({ page }) => {
  await open(page, { 'ministr.daily.records': records(DATE) });
  await openTitlePanel(page, 'records');
  await page.locator('#title-daily-records-heading').click();
  await expect(page.locator('.daily-record-list li')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await page.locator('#backup-export').click();
  const backup = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of backup) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  expect(text).toContain('ministr.daily.records');

  page.once('dialog', (dialog) => dialog.accept());
  await page.locator(`[data-daily-delete="${DATE}"]`).click();
  await expect(page.locator('.daily-record-list')).toHaveCount(0);

  page.on('dialog', (dialog) => {
    expect(dialog.message()).toContain('日替わりチャレンジ記録あり');
    void dialog.accept();
  });
  await page.locator('#backup-import').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.locator('.daily-best')).toHaveText('最短10ターン・損失0');
});

test('is available in English', async ({ page }) => {
  await open(page, { 'ministr.locale': 'en' });
  await openTitlePanel(page, 'records');
  await expect(page.locator('.daily-card h3')).toHaveText("Today's battlefield");
  await expect(page.locator('#daily-start')).toContainText("Start today's battlefield");
  await expect(page.locator('.daily-card')).toContainText('09:00 in Japan');
  await expect(page.locator('.daily-card')).not.toContainText(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u);
});

test('shows the d2 role and starts the same challenge with fixed settings on a phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-04T12:00:00Z'));
  await page.goto('/');
  await openTitlePanel(page, 'records');
  const card = page.locator('.daily-card');
  await expect(card).toContainText('D2-20261204-river-defense');
  await expect(card).toContainText('今日の役割');
  await expect(card).toContainText('防衛');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await card.screenshot({ path: info.outputPath('daily-d2-mobile.png') });
  await page.locator('#daily-start').press('Enter');
  await expect(page.locator('.daily-briefing')).toContainText('D2-20261204-river-defense');
  await expect(page.locator('#briefing-supply-mode')).toBeDisabled();
  await page.locator('#begin-operation').press('Enter');
  await expect(page.locator('.board')).toBeVisible();
  await expect(page.locator('#map')).toHaveValue('daily-d2-20261204-river-defense');
});

test('shows the d5 coastal engagement on the card and at match start in English on a phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2027-01-15T12:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await openTitlePanel(page, 'records');
  const card = page.locator('.daily-card');
  await expect(card).toContainText('D5-20270115-meeting');
  await expect(card).toContainText('Coastal Meeting Engagement');
  await card.screenshot({ path: info.outputPath('systems-daily-d5-mobile.png') });
  await page.locator('#daily-start').click();
  await expect(page.locator('#briefing-title')).toHaveText('Coastal Meeting Engagement');
  await expect(page.getByText('Use the coastal roads and ports to capture the enemy headquarters or eliminate the enemy army.', { exact: true })).toBeVisible();
  await expect(page.locator('.daily-briefing')).toContainText('D5-20270115-meeting');
  await page.locator('#begin-operation').click();
  await expect(page.locator('.battlefield-heading h2')).toHaveText('Coastal Meeting Engagement');
  await expect(page.locator('#map')).toHaveValue('daily-d5-20270115-meeting');
});

test('starts the revised ridge pass with both footholds and an English briefing on a phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-25T12:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await expect(page.locator('.daily-card')).toContainText('D6-20261225-ridge-pass');
  await page.locator('#daily-start').click();
  await expect(page.locator('#briefing-title')).toHaveText('Ridge Pass');
  await expect(page.getByText('Capture either town beyond the ridge and hold it with ground units for three consecutive turns.', { exact: false })).toBeVisible();
  const preview = page.locator('.briefing-preview');
  await expect(preview.locator('.briefing-objective')).toHaveCount(2);
  await preview.screenshot({ path: info.outputPath('systems-daily-d6-ridge-mobile.png') });
  await page.locator('#begin-operation').click();
  await expect(page.locator('.battlefield-heading h2')).toHaveText('Ridge Pass');
  await expect(page.locator('#map')).toHaveValue('daily-d6-20261225-ridge-pass');
});

for (const [date, armies] of [
  ['2026-12-02', 3],
  ['2026-12-03', 4],
] as const) {
  test(`opens the asymmetric daily battlefield with ${armies} armies`, async ({ page }, info) => {
    if (armies === 3) await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date(date + 'T12:00:00Z'));
    await page.goto('/');
    await openTitlePanel(page, 'records');
    const code = await page.locator('.daily-facts code').innerText();
    expect(code).toContain(`D3-${date.replaceAll('-', '')}-${armies}-`);
    await page.locator('#daily-start').press('Enter');
    await expect(page.locator('#four-board')).toHaveAccessibleName(`${armies}軍対局盤面`);
    await expect(page.locator('.four-map-heading')).toContainText(code);
    await expect(page.locator('#four-difficulty-army1')).toBeDisabled();
    await expect(page.locator('[data-live-controller]')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`daily-${armies}-army.png`) });
  });
}

test('refreshes the displayed two-army card at 09:00 JST and starts the confirmed three-army ID', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T23:59:59Z'));
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await expect(page.locator('.daily-facts code')).toContainText('D2-20261201');
  await page.clock.setFixedTime(new Date('2026-12-02T00:00:00Z'));
  await page.locator('#daily-start').press('Enter');
  await expect(page.locator('.daily-notice')).toContainText('新しい条件を確認');
  await expect(page.locator('#daily-start')).toBeFocused();
  const code = await page.locator('.daily-facts code').innerText();
  expect(code).toContain('D3-20261202-3-');
  await expect(page.locator('#four-board')).toHaveCount(0);
  await page.locator('#daily-start').press('Enter');
  await expect(page.locator('.four-map-heading')).toContainText(code);
});

test('rechecks the chosen multiplayer day after loading its screen', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-02T23:59:59Z'));
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const asset = /\/fourArmyScreen-[^/]+\.js$/;
  await page.route(asset, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  await openTitlePanel(page, 'records');
  const requested = page.waitForRequest(asset);
  try {
    await page.locator('#daily-start').click();
    await requested;
    await page.clock.setFixedTime(new Date('2026-12-03T00:00:00Z'));
  } finally {
    release();
  }
  await expect(page.locator('.daily-notice')).toBeVisible();
  await expect(page.locator('#four-board')).toHaveCount(0);
  const code = await page.locator('.daily-facts code').innerText();
  expect(code).toContain('D3-20261203-4-');
  await page.locator('#daily-start').click();
  await expect(page.locator('.four-map-heading')).toContainText(code);
});

test('cancelling replacement at the daily card preserves the ongoing match', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T23:59:59Z'));
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#begin-operation').click();
  await page.locator('.tile[data-x="0"][data-y="1"]').click();
  await page.locator('.tile[data-x="0"][data-y="2"]').click();
  await expect(page.locator('.status-message')).toContainText('移動しました');
  await page.locator('#open-title').click();
  await openTitlePanel(page, 'records');
  const unchanged = await page.evaluate(() => localStorage.getItem('ministr.save.auto'));
  const confirmation = page.waitForEvent('dialog');
  const click = page.locator('#daily-start').click();
  await (await confirmation).dismiss();
  await click;
  await expect(page.locator('.daily-card')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ministr.save.auto'))).toBe(unchanged);
  await openTitlePanel(page, 'home');
  await page.locator('#title-resume').click();
  await expect(page.locator('.tile[data-x="0"][data-y="2"] .unit.red')).toBeVisible();
});

test('a d1 match saved before the switch resumes with its original ID after 09:00 JST', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-30T23:59:59Z'));
  await page.goto('/');
  await openTitlePanel(page, 'records');
  const code = await page.locator('.daily-facts code').innerText();
  expect(code).toContain('D1-20261130');
  await page.locator('#daily-start').click();
  await expect(page.locator('.daily-briefing')).toContainText(code);
  await page.locator('#begin-operation').click();
  const map = await page.locator('#map').inputValue();
  await page.locator('#save').click();
  await page.clock.setFixedTime(new Date('2026-12-01T00:00:00Z'));
  await page.reload();
  await page.locator('#title-continue').click();
  await expect(page.locator('#map')).toHaveValue(map);
  await expect(page.locator('.board')).toBeVisible();
  expect(map).toContain('D20261130');
  page.on('dialog', (dialog) => dialog.accept());
  await page.locator('#save').click();
  expect(await page.evaluate(() => localStorage.getItem('ministr.save.manual'))).toContain(map);
});
