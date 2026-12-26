import { openTitlePanel } from './helpers/titleNavigation';
import { BATTLEFIELD_RECORDS_KEY } from '../../src/game/battlefieldRecords';
import { expect, test } from '@playwright/test';
import { createScenarioInitialState, replayCommands, MANUAL_SAVE_KEY, saveGame, scenarioById, type GameCommand } from '../../src/game';
import { unitLimit } from '../../src/game/facilities';

test('a blue commander sees blue forces, plays after red CPU and continues the same seat', async ({ page }) => {
  // Hold the first CPU tick while checking blue's fog and clicking Skip.
  // A normal CPU repaint replaces the button between WebKit's input checks.
  const now = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1_000));
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.locator('.title-map-card[data-map-id="highland-crossing"]').click();
  await expect(page.locator('#briefing-copy')).toContainText('北岸');
  await expect(page.locator('#briefing-copy')).toContainText('南岸');
  await page.locator('[name="human-player"][value="blue"]').check();
  const bluePreview = page.locator('.briefing-map-surface svg g circle');
  await expect(bluePreview.first()).toBeAttached();
  const dotRows = await bluePreview.evaluateAll((dots) => dots.map((dot) => Number(dot.getAttribute('cy'))));
  expect(dotRows.every((y) => y > 5)).toBe(true);
  await page.locator('#begin-operation').click();
  await expect(page.locator('.board .unit.blue').first()).toBeAttached();
  await expect(page.locator('.board .unit.red')).toHaveCount(0);
  await page.locator('#skip-cpu').click();
  await page.clock.resume();
  await expect(page.locator('#end')).toBeEnabled();
  await expect(page.locator('.turn-indicator.blue')).toContainText('プレイヤー');
  await page.locator('[data-hud-menu]').click();
  await page.locator('#save').click();
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), MANUAL_SAVE_KEY);
  expect(saved).toMatchObject({ schemaVersion: 5, humanPlayer: 'blue', gameState: { activePlayer: 'blue' } });
  expect(saved.commands.length).toBeGreaterThan(0);
  await expect(page.locator('.resource-row').filter({ hasText: '自軍資金' }).locator('strong')).toHaveText(`${saved.gameState.players.blue.gold}G`);
  await expect(page.locator('.resource-row.enemy strong')).toHaveText('不明G');
  await page.reload();
  await page.locator('#title-continue').click();
  await expect(page.locator('.turn-indicator.blue')).toContainText('プレイヤー');
  await expect(page.locator('#end')).toBeEnabled();
  await page.locator('[data-hud-page="units"]').click();
  await page.locator('.unit-queue-item').first().click();
  await expect(page.locator('.tile.selected .unit.blue')).toHaveCount(1);
});

function captureSave(finished: boolean) {
  const scenario = scenarioById('highland-crossing')!;
  const initialState = createScenarioInitialState(scenario);
  // Record a short, legal capture so loading and seeking exercise the real replay validator.
  const flank = initialState.units.find((unit) => unit.owner === 'red' && unit.kind === 'infantry' && unit.position?.x === 14)!;
  const commands: GameCommand[] = [];
  for (const destination of [
    { x: 15, y: 4 },
    { x: 15, y: 7 },
    { x: 13, y: 8 },
    { x: 11, y: 9 },
  ]) {
    commands.push({ type: 'move', unitId: flank.id, destination }, { type: 'endTurn' }, { type: 'endTurn' });
  }
  commands.push(
    { type: 'move', unitId: flank.id, destination: { x: 10, y: 10 } },
    { type: 'capture', unitId: flank.id },
    { type: 'endTurn' },
    { type: 'endTurn' },
    { type: 'capture', unitId: flank.id },
  );
  if (!finished) commands.pop();
  const replayed = replayCommands(initialState, commands);
  if (!replayed.ok) throw new Error(replayed.error);
  const gameState = replayed.value;
  expect(gameState.winner).toBe(finished ? 'red' : undefined);
  let raw = '';
  const result = saveGame(
    {
      getItem: () => null,
      setItem: (_, value) => {
        raw = value;
      },
      removeItem: () => {},
    },
    MANUAL_SAVE_KEY,
    {
      mapId: scenario.id,
      initialState,
      gameState,
      commands,
      difficulty: 'normal',
      mode: 'cpu',
      humanPlayer: finished ? 'blue' : 'red',
    },
  );
  expect(result.ok).toBe(true);
  return { raw, initialState, count: commands.length };
}

test('a completed blue match opens its replay from blue and keeps blue on rematch', async ({ page }) => {
  const { raw, initialState } = captureSave(true);
  await page.addInitScript(
    ({ key, value }) => {
      localStorage.setItem('ministr.locale', 'en');
      localStorage.setItem(key, value);
    },
    { key: MANUAL_SAVE_KEY, value: raw },
  );
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.locator('#title-continue').click();
  await page.locator('#view-replay').click();
  await expect(page.locator('#replay-viewpoint')).toHaveValue('blue');
  await expect(page.locator('.board .unit.blue').first()).toBeAttached();
  await expect(page.locator('.board .unit.red')).toHaveCount(0);
  await page.locator('#replay-exit').click();
  await page.locator('#restart').click();
  await expect(page.locator('#briefing-unit-limit')).toHaveAttribute('data-unit-limit', String(unitLimit(initialState.board, initialState.ruleVersion)));
  await expect(page.locator('[name="human-player"][value="blue"]')).toBeChecked();
  await expect(page.locator('#briefing-title')).toHaveText('Highland Crossing');
  expect(await page.evaluate(() => localStorage.getItem('ministr.player.stats'))).toBeNull();
  await expect(page.locator('#briefing-copy')).toContainText('northern highlands');
});

for (const width of [1280, 390]) {
  test(`review a live win, play a highlight and retain one battlefield record at ${width}`, async ({ page }, info) => {
    const { raw, count } = captureSave(false);
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(
      ({ key, raw }) => {
        localStorage.setItem(key, raw);
        localStorage.setItem('ministr.actionScene.settings', JSON.stringify({ twoArmy: false, multiArmy: true }));
      },
      { key: MANUAL_SAVE_KEY, raw },
    );
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto('/');
    await page.locator('#title-continue').click();
    const report = page.locator('#classic-post-match .post-match');
    await expect(report).toHaveCount(0);
    await page.locator('.tile[data-x="10"][data-y="10"]').click();
    await page.locator(width === 390 ? '#mobile-capture' : '#capture').click();
    await expect(page.locator('#classic-post-match')).toContainText('新しい勲章　初勝利');
    await report.locator(':scope > summary').click();
    await expect(report.locator('.post-score article')).toHaveCount(2);
    await expect(report.locator('.post-awards')).toContainText('最多占領');
    await report.locator('.post-trend select').selectOption('units');
    await expect(report.locator('.post-trend svg[role="img"]')).toHaveAttribute('aria-label', '部隊数');
    await report.locator('.post-trend').screenshot({ path: info.outputPath('systems-post-match-trend.png') });
    expect(await page.locator('.game-over-card').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await report.locator('button[data-highlight]').filter({ hasText: '占領' }).first().click();
    await expect(report).toHaveCount(0);
    await expect(page.locator('.replay-toolbar strong')).toContainText(`${count + 1} / ${count + 1}`, { timeout: 15000 });
    await page.locator('#return-to-report').click();
    await expect(report.locator('.post-highlights')).toBeVisible();
    await page.locator('#view-replay').click();
    await page.locator('#replay-seek').evaluate((input: HTMLInputElement) => {
      input.value = input.max;
      input.dispatchEvent(new Event('change'));
    });
    await expect(report).toHaveCount(0);
    await page.locator('#replay-viewpoint').selectOption('all');
    await expect(report).toBeVisible();
    await page.locator('#replay-back').click();
    await expect(report).toHaveCount(0);
    await page.locator('#replay-exit').click();
    await page.locator('#result-title-menu').click();
    await openTitlePanel(page, 'records');
    await page.locator('#battlefield-records > summary').click();
    await expect(page.locator('#battlefield-records')).toContainText('1勝');
    const gallery = page.locator('#personal-medals');
    await gallery.locator(':scope > summary').click();
    await expect(gallery.locator('[data-medal="first"]')).toContainText('獲得済み');
    await expect(gallery.locator('[data-medal="veteran"]')).toContainText('1 / 5');
    await gallery.locator('details summary').click();
    await expect(gallery.locator('.medal-kinds [data-earned="true"]')).toHaveCount(1);
    await expect(gallery.locator('.medal-kinds [data-earned="true"]')).toContainText('歩兵');
    expect(await gallery.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await gallery.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: info.outputPath('systems-medals-' + width + '.png') });
    const record = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), BATTLEFIELD_RECORDS_KEY);
    const stats = page.locator('#player-stats');
    await stats.locator(':scope > summary').click();
    await expect(stats.locator('dl')).toContainText('1勝 · 0敗 · 0分');
    await expect(stats.locator('dl')).toContainText('計測 · 0戦');
    await expect(stats.locator('dl')).toContainText('歩兵');
    expect(record.records).toEqual([expect.objectContaining({ format: 'classic', mapId: 'highland-crossing', wins: 1 })]);
  });
}
