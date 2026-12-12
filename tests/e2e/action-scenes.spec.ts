import { openTitlePanel } from './helpers/titleNavigation';
import { expect, type Page } from '@playwright/test';
import { test } from './helpers/engineTest';
import { fourArmyActionFixture } from './helpers/fourArmyActionFixture';
import { FOUR_ARMY_IDS } from '../../src/game/fourArmyFoundation';
import { unitKinds, unitStats } from '../../src/game/units';
import { renderActionScene } from '../../src/ui/actionScene';
import { BATTLE_SCENE_TIMING, renderBattleScene } from '../../src/ui/battleScene';
import { operation, operationData, valueOf } from '../../src/game/operations.fixture';
import { applyGameCommand, createScenarioInitialState, saveGame, type GameCommand } from '../../src/game';

test.describe.configure({ mode: 'parallel' });
async function open(page: Page, text: string, locale = 'en', hotseat = false) {
  await page.addInitScript((locale) => localStorage.setItem('ministr.locale', locale), locale);
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.locator('.title-map-card[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('.four-tools').evaluate((e) => ((e as HTMLDetailsElement).open = true));
  await page.locator('#four-file').setInputFiles({ name: 'four.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  if (hotseat) await expect(page.locator('#four-handoff-start')).toBeVisible();
  else await expect(page.locator('#four-notice')).toHaveText(locale === 'ja' ? '停止状態で読み込みました。' : 'Loaded and paused.');
}
async function count(page: Page) {
  return Number((await page.locator('#four-turn').textContent())?.match(/(\d+) (?:commands|命令)/)?.[1]);
}
async function freeze(page: Page) {
  const now = new Date('2026-11-19T00:00:00Z');
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
}
for (const { width, locale } of [
  { width: 1280, locale: 'ja' },
  { width: 390, locale: 'en' },
]) {
  test(`four-army capture, independent preferences and cached replay ${width}/${locale}`, async ({ page }, info) => {
    const fixture = fourArmyActionFixture('capture');
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => localStorage.setItem('ministr.battleScene.settings', '{"twoArmy":false,"multiArmy":true}'));
    await open(page, fixture.text, locale);
    await freeze(page);
    const unit = fixture.before.units.find((u) => fixture.command.type === 'capture' && u.id === fixture.command.unitId)!;
    await page.locator(`#four-board > [data-x="${unit.position!.x}"][data-y="${unit.position!.y}"]`).click();
    await page.locator('[data-human-action="capture"]').click();
    await expect(page.locator('.four-action-scene .action-scene-capture')).toBeVisible();
    await expect(page.locator('.four-action-scene .army-emblem.army3')).toHaveText('◆');
    const armyColor = await page.locator('#four-army-info .army-emblem.army3').evaluate((el) => getComputedStyle(el).color);
    await expect(page.locator('.four-action-scene .army-emblem.army3')).toHaveCSS('color', armyColor);
    await expect(page.locator('.action-capture-progress')).toHaveAttribute('aria-valuenow', '100');
    await expect(page.locator('.action-scene')).toContainText(locale === 'ja' ? '第3軍' : 'Army 3');
    await expect(page.locator('#four-army-screen')).toHaveAttribute('inert', '');
    await page.screenshot({ path: info.outputPath(`systems-four-action-${width}.png`), animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    await page.locator('#action-scenes-multiArmy-overlay').press('Space');
    await expect(page.locator('.action-scene')).toHaveCount(0);
    await expect(page.locator('#four-army-screen')).not.toHaveAttribute('inert', '');
    expect(await count(page)).toBe(fixture.count + 1);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.battleScene.settings')!))).toEqual({ twoArmy: false, multiArmy: true });
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.actionScene.settings')!))).toEqual({ twoArmy: true, multiArmy: false });
    await page.locator('.four-playback-options').evaluate((e) => ((e as HTMLDetailsElement).open = true));
    await page.locator('#four-replay').click();
    await page.locator('.four-playback-options').evaluate((e) => ((e as HTMLDetailsElement).open = true));
    const seek = async () => {
      await page.locator('#four-position').evaluate((e, n) => {
        (e as HTMLInputElement).value = String(n);
        e.dispatchEvent(new Event('change', { bubbles: true }));
      }, fixture.count);
      await expect.poll(() => count(page)).toBe(fixture.count);
    };
    await seek();
    await page.locator('#four-step').click();
    await expect.poll(() => count(page)).toBe(fixture.count + 1);
    await expect(page.locator('.action-scene')).toHaveCount(0);
    await page.locator('#action-scenes-multiArmy').check();
    await seek();
    await page.locator('#four-step').click();
    await expect(page.locator('.action-scene-capture')).toBeVisible();
    await page.locator('#tactical-scene-skip').press('Escape');
    await expect(page.locator('.action-scene')).toHaveCount(0);
  });
}
test('four-army CPU supply blocks progress, resumes when disabled and cancels on pause/menu/background', async ({ page }) => {
  const fixture = fourArmyActionFixture('logistics', 'spectator');
  await open(page, fixture.text);
  await freeze(page);
  const show = async () => {
    await page.locator('#four-toggle').click();
    await page.clock.runFor(150);
    await expect(page.locator('.four-action-scene .action-scene-logistics')).toBeVisible();
    await expect(page.locator('.action-logistics-card')).toContainText('63 → 70');
  };
  const reload = async () => {
    await page.locator('.four-tools').evaluate((e) => ((e as HTMLDetailsElement).open = true));
    await page.locator('#four-file').setInputFiles({ name: 'four.json', mimeType: 'application/json', buffer: Buffer.from(fixture.text) });
    await expect(page.locator('#four-notice')).toHaveText('Loaded and paused.');
  };
  await show();
  const first = await count(page);
  await page.clock.runFor(1000);
  expect(await count(page)).toBe(first);
  await page.locator('#action-scenes-multiArmy-overlay').press('Space');
  await page.clock.runFor(500);
  await expect.poll(() => count(page)).toBeGreaterThan(first);
  await page.locator('#four-toggle').click();
  await page.locator('#action-scenes-multiArmy').check();
  await reload();
  await show();
  const at = await count(page);
  await page.locator('#spectate-scene-pause').press('Enter');
  await page.clock.runFor(5000);
  await expect(page.locator('.action-scene')).toHaveCount(0);
  expect(await count(page)).toBe(at);
  await reload();
  await show();
  await page.locator('#spectate-scene-menu').press('Enter');
  await page.clock.runFor(5000);
  await expect(page.locator('#four-start')).toBeVisible();
  await expect(page.locator('.action-scene')).toHaveCount(0);
  await reload();
  await show();
  const last = await count(page);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.clock.runFor(5000);
  await expect(page.locator('.action-scene')).toHaveCount(0);
  expect(await count(page)).toBe(last);
});
test('four-army hotseat supply remains concealed until the next human starts', async ({ page }, info) => {
  const fixture = fourArmyActionFixture('logistics', 'hotseat');
  await open(page, fixture.text, 'en', true);
  await freeze(page);
  await page.locator('#four-handoff-start').click();
  await page.locator('[data-human-action="endTurn"]').click();
  await expect(page.locator('#four-handoff-start')).toBeVisible();
  await expect(page.locator('#four-board')).toHaveCount(0);
  await expect(page.locator('.action-scene')).toHaveCount(0);
  await page.locator('#four-handoff-start').click();
  await expect(page.locator('.action-scene-logistics')).toBeVisible();
  await expect(page.locator('.action-scene')).toContainText('Army 3');
  await page.screenshot({ path: info.outputPath('systems-four-supply.png'), animations: 'disabled' });
  await page.locator('#tactical-scene-skip').press('Enter');
  expect(await count(page)).toBe(fixture.count + 1);
});
for (const { width, locale } of [
  { width: 1280, locale: 'en' },
  { width: 390, locale: 'ja' },
]) {
  test(`two-army capture preference preserves results and other settings ${width}/${locale}`, async ({ page }, info) => {
    const scenario = operation({ board: { width: 8, height: 4, cells: [[0, 1, 'city']] } });
    const initial = createScenarioInitialState(scenario);
    const saved = valueOf(
      saveGame({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, 'fixture', {
        mapId: scenario.id,
        difficulty: 'normal',
        initialState: initial,
        gameState: initial,
        commands: [],
      }),
    );
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(
      ({ saved, locale }) => {
        localStorage.setItem('ministr.locale', locale);
        if (!localStorage.getItem('ministr.save.manual')) localStorage.setItem('ministr.save.manual', JSON.stringify(saved));
      },
      { saved, locale },
    );
    page.on('dialog', (d) => d.accept());
    await page.goto('/');
    await page.locator('#title-continue').click();
    await page.locator('#match-options-link').click();
    await page.locator('#action-scenes-twoArmy').uncheck();
    if (width === 390) await page.locator('[data-hud-close]').click();
    else await page.locator('[data-hud-page="objectives"]').click();
    const capture = async () => {
      await page.locator('.tile[data-x="0"][data-y="1"]').click();
      await page.locator(width === 390 ? '#mobile-capture' : '#capture').click();
    };
    await capture();
    await expect(page.locator('.action-scene')).toHaveCount(0);
    await page.locator('#match-options-link').click();
    await page.locator('#save').click();
    const off = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
    expect(off.gameState).toEqual(valueOf(applyGameCommand(initial, { type: 'capture', unitId: 'r1' })));
    await page.evaluate((saved) => localStorage.setItem('ministr.save.manual', JSON.stringify(saved)), saved);
    await page.reload();
    await openTitlePanel(page, 'settings');
    await expect(page.locator('#action-scenes-twoArmy-title')).not.toBeChecked();
    await expect(page.locator('#battle-scenes-twoArmy-title')).toBeChecked();
    await page.locator('#action-scenes-twoArmy-title').check();
    await openTitlePanel(page, 'home');
    await page.locator('#title-continue').click();
    await freeze(page);
    await capture();
    await expect(page.locator('.action-scene-capture')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`systems-two-action-${width}.png`), animations: 'disabled' });
    await page.locator('#action-scenes-twoArmy-overlay').press('Space');
    await expect(page.locator('.action-scene')).toHaveCount(0);
    await page.locator('#match-options-link').click();
    await page.locator('#save').click();
    const on = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
    expect(on.gameState).toEqual(off.gameState);
    expect(on.commands).toEqual(off.commands);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.actionScene.settings')!))).toEqual({ twoArmy: false, multiArmy: true });
  });
}
test('two-army hotseat supply uses the same independent action setting', async ({ page }) => {
  const scenario = operation();
  const initial = createScenarioInitialState(scenario);
  const commands: GameCommand[] = [{ type: 'move', unitId: 'r2', destination: { x: 0, y: 3 } }, { type: 'endTurn' }];
  const state = commands.reduce((s, c) => valueOf(applyGameCommand(s, c)), initial);
  const saved = valueOf(
    saveGame({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, 'fixture', {
      mapId: scenario.id,
      difficulty: 'normal',
      mode: 'hotseat',
      initialState: initial,
      gameState: state,
      commands,
    }),
  );
  await page.addInitScript((saved) => {
    localStorage.setItem('ministr.locale', 'en');
    localStorage.setItem('ministr.save.manual', JSON.stringify(saved));
  }, saved);
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.locator('#title-continue').click();
  await freeze(page);
  await page.locator('#handoff-start').click();
  await page.locator('#end').click();
  await expect(page.locator('.action-scene')).toHaveCount(0);
  await page.locator('#handoff-start').click();
  await expect(page.locator('.action-scene-logistics')).toBeVisible();
  await page.locator('#action-scenes-twoArmy-overlay').press('Space');
  await expect(page.locator('.action-scene')).toHaveCount(0);
  await expect(page.locator('#battle-scenes-twoArmy')).toBeChecked();
});

test('scenes use isolated artwork with the dedicated infantry combat frame', async ({ page }) => {
  const owners = ['red', 'blue', ...FOUR_ARMY_IDS] as const;
  const position = { x: 0, y: 0 };
  const samples = owners.flatMap((owner, index) => {
    const opponent = owners[index ^ 1]!;
    const multi = index >= 2;
    const captures = unitKinds
      .filter((kind) => unitStats[kind].capturePower > 0)
      .flatMap((kind) =>
        [false, true].map((captured) =>
          renderActionScene({
            kind: 'capture',
            unitKind: kind,
            owner,
            terrain: 'city',
            position,
            propertyOwner: captured ? owner : opponent,
            progressBefore: captured ? 50 : 0,
            progressAfter: captured ? 100 : 50,
            captured,
          }),
        ),
      );
    const supply = unitKinds.map((kind) =>
      renderActionScene({
        kind: 'logistics',
        owner,
        changes: [{ kind, owner, position, source: { type: 'field' }, resources: [{ resource: 'fuel', before: 40, after: 50 }] }],
      }),
    );
    const combat = unitKinds.map((kind) => {
      const attacker = { owner, kind, position, hpBefore: 100, hpAfter: 90, weapon: kind === 'submarine' ? ('torpedo' as const) : ('rifle' as const) };
      const defender = { ...attacker, owner: opponent, hpAfter: 60 };
      return renderBattleScene({ attacker, defender, terrain: 'plain', counterFired: true });
    });
    const board = unitKinds.map((kind) => `<span class="unit ${owner} unit-${kind}"><span class="unit-art"></span></span>`).join('');
    return [
      `<div class="art-on-board ${multi ? 'four-screen' : ''}">${board}</div>`,
      `<div class="${multi ? 'four-action-scene' : ''}">${captures.join('')}${supply.join('')}</div>`,
      `<div class="${multi ? 'four-battle-scene' : ''}">${combat.join('')}</div>`,
    ];
  });
  await page.goto('/');
  const samplesToCheck = { html: samples.join(''), expectedFrames: unitKinds.length + 1 };
  const { scenes, frameProblems } = await page.evaluate(async ({ html, expectedFrames }) => {
    const probe = document.createElement('div');
    probe.inert = true;
    probe.style.cssText = 'position: fixed; inset: 0; visibility: hidden; pointer-events: none';
    probe.innerHTML = html;
    document.body.append(probe);
    const artwork = (el: Element) => {
      const { backgroundImage, backgroundPosition, backgroundSize, filter, backgroundColor } = getComputedStyle(el);
      return { backgroundImage, backgroundPosition, backgroundSize, filter, backgroundColor };
    };
    const key = (el: Element) =>
      [...el.parentElement!.classList]
        .filter((name) => /^(red|blue|army[1-4]|unit-.+)$/.test(name))
        .sort()
        .join(' ');
    const board = new Map([...probe.querySelectorAll('.art-on-board .unit-art')].map((el) => [key(el), artwork(el)]));
    const sceneArt = [...probe.querySelectorAll('.battle-sprite .unit-art')];
    const mismatches = sceneArt.flatMap((el) => {
      const unit = key(el);
      const reference = board.get(unit)!;
      const actual = artwork(el);
      const combatant = el.closest('.battle-combatant');
      const infantryInBattle = !!combatant && unit.endsWith('unit-infantry');
      const sameSource = actual.backgroundImage.startsWith('url(') && actual.backgroundImage === reference.backgroundImage;
      const correctPose = infantryInBattle ? actual.backgroundPosition !== reference.backgroundPosition : actual.backgroundPosition === reference.backgroundPosition;
      const matches =
        sameSource &&
        correctPose &&
        actual.backgroundSize === reference.backgroundSize &&
        actual.backgroundColor === reference.backgroundColor &&
        actual.filter === reference.filter;
      const facing = getComputedStyle(el).transform;
      if (combatant) {
        const attacker = combatant.classList.contains('battle-attacker');
        const projectile = el.parentElement!.querySelector<HTMLElement>('.battle-projectile');
        const expectedX = infantryInBattle ? 95 : unit.endsWith('unit-submarine') ? 92 : undefined;
        const offset = projectile ? getComputedStyle(projectile)[attacker ? 'left' : 'right'] : '';
        const ratio = offset.endsWith('%') ? parseFloat(offset) : (parseFloat(offset) / (el.parentElement as HTMLElement).clientWidth) * 100;
        const aim = expectedX === undefined ? ratio > 50 && ratio < 100 : Math.abs(ratio - expectedX) < 1;
        const correctFacing = attacker ? facing === 'none' : new DOMMatrix(facing).a < -0.9;
        if (!aim || !correctFacing)
          return [
            `${unit} ${attacker ? 'attacker' : 'defender'} facing ${facing}, projectile ${projectile ? getComputedStyle(projectile)[attacker ? 'left' : 'right'] : 'missing'}`,
          ];
      }
      return matches ? [] : [unit + ' ' + el.closest('section')!.className];
    });
    const frames = [...board.entries()].filter(([unit, art]) => unit.startsWith('army1 ') && art.backgroundImage.includes('unit-sprites-'));
    const frameProblems: string[] = [];
    // Sample the same two instants of the approach for every unit. Seek in
    // batches so the probe only needs two style updates, even on WebKit.
    const sprites = [...probe.querySelectorAll('.battle-attacker .battle-sprite.red')];
    const motions = sprites.flatMap((sprite) => sprite.getAnimations());
    const sample = (ms: number) => {
      for (const motion of motions) {
        motion.pause();
        motion.currentTime = ms;
      }
      return sprites.map((sprite) => {
        const { translate, rotate } = getComputedStyle(sprite);
        return translate + '/' + rotate;
      });
    };
    const entry = sample(120);
    const approach = sample(450);
    const poses = new Set(entry.map((pose, i) => pose + '/' + approach[i]));
    if (poses.size !== expectedFrames - 1) frameProblems.push('Each unit should have a distinct approach');
    for (const [index, sprite] of sprites.entries()) {
      if (entry[index] === approach[index]) frameProblems.push(sprite.className + ' is motionless');
      const trail = sprite.querySelector('.battle-trail')!;
      if (getComputedStyle(trail, '::before').animationName === 'none') frameProblems.push(sprite.className + ' has no moving trail');
    }
    const pose = probe.querySelector('.battle-combatant .unit-infantry.army1 .unit-art')!;
    frames.push(['infantry combat', artwork(pose)]);
    const colors = new Set(['army1', 'army2', 'army3', 'army4'].map((team) => board.get(team + ' unit-tank')!.filter));
    if (colors.size !== 4 || board.get('red unit-tank')!.filter === board.get('blue unit-tank')!.filter) frameProblems.push('Team colors are not distinct');
    const positions = new Set(frames.map(([, art]) => art.backgroundSize + '/' + art.backgroundPosition));
    if (frames.length !== expectedFrames || positions.size !== frames.length) frameProblems.push('Expected a distinct atlas frame per unit and one combat infantry pose');
    if (frames[0]) {
      const source = new Image();
      source.src = frames[0][1].backgroundImage.slice(5, -2);
      await source.decode();
      const canvas = document.createElement('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(source, 0, 0);
      for (const [unit, art] of frames) {
        // Resolve the CSS percentages back to the source rectangle before checking its opaque pixels.
        const [sx, sy] = art.backgroundSize.split(' ').map(parseFloat);
        const [px, py] = art.backgroundPosition.split(' ').map(parseFloat);
        const width = Math.round((source.width * 100) / sx!);
        const height = Math.round((source.height * 100) / sy!);
        const x = Math.round(((source.width - width) * px!) / 100);
        const y = Math.round(((source.height - height) * py!) / 100);
        const { data } = context.getImageData(x, y, width, height);
        const opaque = new Uint8Array(width * height);
        let total = 0;
        for (let i = 0; i < opaque.length; i++) {
          if (data[i * 4 + 3]! < 128) continue;
          opaque[i] = 1;
          total++;
        }
        let largest = 0;
        for (let i = 0; i < opaque.length; i++) {
          if (!opaque[i]) continue;
          const pending = [i];
          opaque[i] = 0;
          for (let j = 0; j < pending.length; j++) {
            const pixel = pending[j]!;
            const neighbors = [pixel - width, pixel + width];
            if (pixel % width > 0) neighbors.push(pixel - 1);
            if (pixel % width < width - 1) neighbors.push(pixel + 1);
            for (const next of neighbors) {
              if (!opaque[next]) continue;
              opaque[next] = 0;
              pending.push(next);
            }
          }
          largest = Math.max(largest, pending.length);
        }
        if (largest < 1000 || total - largest > 20) frameProblems.push(`${unit} has ${largest} main and ${total - largest} detached opaque pixels`);
      }
    }
    probe.remove();
    return { scenes: mismatches, frameProblems };
  }, samplesToCheck);
  expect(scenes).toEqual([]);
  expect(frameProblems).toEqual([]);
});

// Sample actual rendered cues. Checking the animation names alone misses a
// transparent frame, an unloaded effect sheet or a scene scrolled off screen.
async function battleFrame(page: Page, ms: number) {
  return page.locator('.battle-scene').evaluate((scene, time) => {
    for (const animation of scene.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = time;
    }
    const side = (role: string) => {
      const unit = scene.querySelector('.battle-' + role)!;
      const flash = getComputedStyle(unit.querySelector('.battle-sprite')!, '::before');
      const burst = getComputedStyle(unit.querySelector('.battle-unit-stage')!, '::after');
      const visible = (style: CSSStyleDeclaration) =>
        style.content !== 'none' && style.display !== 'none' && parseFloat(style.width) > 0 && Number(style.opacity) > 0.5 && style.backgroundImage.includes('gradient');
      const shot = unit.querySelector('.battle-projectile');
      const impact = unit.querySelector('.battle-impact');
      return {
        fired: visible(flash),
        travelling: !!shot && getComputedStyle(shot).display !== 'none' && Number(getComputedStyle(shot).opacity) > 0.5,
        hit: visible(burst),
        explosion: !!impact && getComputedStyle(impact).display !== 'none' && Number(getComputedStyle(impact).opacity) > 0.5,
      };
    };
    return { attacker: side('attacker'), defender: side('defender') };
  }, ms);
}

test('landscape combat keeps both shots and hits in view when the effect sheet is unavailable', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.route('**/battle-impact-*.webp', (route) => route.abort());
  await page.addInitScript(
    (scenario) => {
      localStorage.setItem('ministr.locale', 'en');
      localStorage.setItem('ministr.scenarios.custom', JSON.stringify({ schemaVersion: 1, scenarios: [scenario], history: [] }));
    },
    operationData({
      initialUnits: [
        { kind: 'tank', owner: 'red', x: 1, y: 1 },
        { kind: 'heavyTank', owner: 'blue', x: 2, y: 1 },
      ],
      victoryConditions: [{ type: 'eliminate' }],
      defeatConditions: [{ type: 'eliminate' }],
    }),
  );
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.locator('.title-map-card[data-map-id="operations-fixture"]').click();
  await page.locator('input[name="match-mode"][value="hotseat"]').check();
  await page.locator('#begin-operation').click();
  await freeze(page);
  await page.locator('.tile[data-x="1"][data-y="1"]').click();
  await page.locator('.tile[data-x="2"][data-y="1"]').click();
  await page.clock.runFor(50);
  const skip = page.locator('#battle-scene-skip');
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport({ ratio: 1 });
  const { fire, impact } = BATTLE_SCENE_TIMING;
  const aiming = await battleFrame(page, fire - 50);
  expect(aiming.attacker).toEqual({ fired: false, travelling: false, hit: false, explosion: false });
  const firing = await battleFrame(page, fire + 170);
  const hits = await battleFrame(page, impact + 180);
  for (const role of ['attacker', 'defender'] as const) {
    expect(firing[role]).toEqual({ fired: true, travelling: true, hit: false, explosion: false });
    expect(hits[role]).toEqual({ fired: false, travelling: false, hit: true, explosion: true });
    await expect(page.locator(`.battle-${role} .battle-unit-stage`)).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 500, height: 320 });
  const names = page.locator('.battle-status h3');
  await expect(names).toHaveCount(2);
  expect(await names.evaluateAll((headings) => headings.every((el) => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
  await skip.press('Enter');
  await expect(page.locator('.battle-scene')).toHaveCount(0);
});

test('the sea battle keeps its terrain, HP and skip control when motion is reduced', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const position = { x: 0, y: 0 };
  const html = renderBattleScene({
    terrain: 'sea',
    attacker: { kind: 'submarine', owner: 'red', position, hpBefore: 100, hpAfter: 100, weapon: 'torpedo' },
    defender: { kind: 'destroyer', owner: 'blue', position: { x: 1, y: 0 }, hpBefore: 80, hpAfter: 30 },
  });
  await page.evaluate((markup) => document.body.insertAdjacentHTML('beforeend', markup), html);
  const scene = page.locator('.battle-scene');
  await expect(scene.locator('.battle-landscape')).toHaveCSS('background-image', /battle-sea-/);
  await expect(scene.locator('.battle-impact')).toBeHidden();
  await expect(scene.locator('.battle-projectile')).toBeHidden();
  await expect(scene.locator('.battle-attacker .battle-sprite')).toHaveCSS('animation-name', 'none');
  await expect(scene.locator('.battle-attacker .battle-trail')).toBeHidden();
  await expect(scene.locator('.battle-attacker .unit-art')).toHaveCSS('animation-name', 'none');
  await expect(scene.locator('.battle-defender .battle-unit-stage')).toHaveCSS('animation-name', 'none');
  await expect(scene.locator('.battle-defender .battle-hp')).toHaveAttribute('aria-valuenow', '30');
  await expect(scene.locator('#battle-scene-skip')).toBeInViewport({ ratio: 1 });
  const { fire, impact, result } = BATTLE_SCENE_TIMING;
  expect((await battleFrame(page, fire - 50)).attacker.fired).toBe(false);
  const launched = await battleFrame(page, fire + 100);
  expect(launched.attacker.fired).toBe(true);
  expect(launched.defender.hit).toBe(false);
  const still = await battleFrame(page, impact + 100);
  expect(still.attacker).toEqual({ fired: true, travelling: false, hit: false, explosion: false });
  expect(still.defender).toEqual({ fired: false, travelling: false, hit: true, explosion: false });
  expect(await battleFrame(page, result)).toEqual(still);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(scene.locator('.battle-attacker .battle-trail')).toBeVisible();
  await expect(scene.locator('.battle-defender .battle-sprite')).toHaveCSS('animation-name', 'battle-swell');
  await expect(scene.locator('.battle-impact')).toHaveCSS('background-image', /battle-impact-/);
  await expect(scene.locator('.battle-impact')).toHaveCSS('background-position-y', '100%');
  await expect(scene.locator('.battle-projectile')).toHaveCSS('animation-name', 'battle-flight');
});
