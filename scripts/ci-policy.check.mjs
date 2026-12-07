import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { URL } from 'node:url';
import { isCurrentMain, isPublicationContext, runPreflight } from './pages-preflight.mjs';

const sha = 'a'.repeat(40);
const context = { eventName: 'push', ref: 'refs/heads/main', sha };
const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const pages = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
const publicationCondition = "github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')";
const pagesBuildShard = "matrix.browser == 'chromium' && matrix.browser-shard == 1";
const browserInstall = 'run: npx playwright install --with-deps ${{ matrix.browser }}';
const browserSuite = 'run: npm run test:e2e -- --project=${{ matrix.browser }} --shard=${{ matrix.browser-shard }}/2';

test('only main pushes and main manual runs can publish', () => {
  assert.equal(isPublicationContext(context), true);
  assert.equal(isPublicationContext({ ...context, eventName: 'workflow_dispatch' }), true);
  for (const eventName of ['pull_request', 'pull_request_target', 'workflow_run', 'schedule', undefined]) assert.equal(isPublicationContext({ ...context, eventName }), false);
  for (const ref of ['refs/heads/feature', 'refs/pull/1/merge', 'refs/tags/main', undefined]) assert.equal(isPublicationContext({ ...context, ref }), false);
  for (const invalid of ['', 'a'.repeat(39), 'z'.repeat(40), undefined, 42]) assert.equal(isPublicationContext({ ...context, sha: invalid }), false);
});

test('PRs and feature manual runs never request the main ref', async () => {
  const forbidden = () => assert.fail('Ineligible context must not request GitHub.');
  assert.equal(await isCurrentMain({ ...context, eventName: 'pull_request' }, forbidden), false);
  assert.equal(await isCurrentMain({ ...context, eventName: 'workflow_dispatch', ref: 'refs/heads/feature' }, forbidden), false);
});

test('obsolete builds are skipped and invalid or unavailable refs fail closed', async () => {
  assert.equal(await isCurrentMain(context, async () => ({ object: { sha } })), true);
  assert.equal(await isCurrentMain(context, async () => ({ object: { sha: 'b'.repeat(40) } })), false);
  for (const value of [null, {}, { object: {} }, { object: { sha: 'not-a-commit' } }]) await assert.rejects(isCurrentMain(context, async () => value));
  await assert.rejects(
    isCurrentMain(context, async () => {
      throw new Error('Unavailable');
    }),
  );
});

test('preflight uses the repository API and emits only the deployment decision', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'ministr-ci-'));
  try {
    const output = join(directory, 'output');
    const environment = { GITHUB_EVENT_NAME: 'push', GITHUB_REF: context.ref, GITHUB_SHA: sha, GITHUB_REPOSITORY: 'owner/game', GH_TOKEN: 'fixture-token', GITHUB_OUTPUT: output };
    let requested = false;
    const request = async (url, options) => {
      requested = true;
      assert.equal(url, 'https://api.github.com/repos/owner/game/git/ref/heads/main');
      assert.equal(options.headers.authorization, 'Bearer fixture-token');
      assert.ok(options.signal);
      return { ok: true, json: async () => ({ object: { sha } }) };
    };
    assert.equal(await runPreflight(environment, request), true);
    assert.equal(requested, true);
    assert.equal(readFileSync(output, 'utf8'), 'current=true\n');
    await assert.rejects(
      runPreflight(environment, async () => ({ ok: false, status: 503 })),
      /HTTP 503/,
    );
    assert.equal(readFileSync(output, 'utf8'), 'current=true\n');
    assert.equal(await runPreflight({ ...environment, GITHUB_REF: 'refs/heads/feature' }, () => assert.fail()), false);
    assert.equal(readFileSync(output, 'utf8'), 'current=true\ncurrent=false\n');
    await assert.rejects(runPreflight({ ...environment, GH_TOKEN: '' }, request), /incomplete/);
    await assert.rejects(runPreflight({ ...environment, GITHUB_REPOSITORY: 'bad/path/extra' }, request), /incomplete/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('main has one automatic verification path and manual runs call it', () => {
  assert.match(ci, /on:\n {2}pull_request:\n {4}branches: \[main\]\n {2}push:\n {4}branches: \[main\]\n {2}workflow_call:/);
  assert.match(pages, /on:\n {2}workflow_dispatch:/);
  assert.match(pages, /uses: \.\/\.github\/workflows\/ci\.yml/);
  assert.doesNotMatch(pages, /\bpush:|\bpull_request:|\brun:|concurrency:/);
  assert.doesNotMatch(ci + pages, /pull_request_target:|workflow_run:|secrets:|\$\{\{\s*secrets\./);
  assert.match(ci, /permissions:\n {2}contents: read/);
});

test('all existing gates remain and deployment requires every verification job', () => {
  for (const command of [
    'npm ci',
    'npm ls --all',
    'npm run lint',
    'npm run format:check',
    'npm run typecheck:test',
    'npm run test:coverage',
    'npm run build',
    'npm run test:ui',
    'npm run test:e2e',
    'npm run test:ci',
  ])
    assert.ok(ci.includes(`run: ${command}`), command);
  assert.match(ci, /scripts\/check-private-links\.sh "\$\{BASE_SHA\}\.\.\$\{HEAD_SHA\}"/);
  assert.match(ci, /node-version: 22\.13\.0/);
  assert.match(ci, /node-version: 24/);
  assert.match(ci, /needs: \[commit-hygiene, test-and-build, runtime-compatibility, terrain-stability\]/);
  assert.equal(ci.split(`if: ${publicationCondition}`).length - 1, 2);
  assert.match(ci, /if: steps\.publication\.outputs\.current == 'true'/);
  assert.match(ci, /run: node scripts\/pages-preflight\.mjs/);
  assert.equal((ci.match(/pages: write/g) ?? []).length, 1);
  assert.equal((ci.match(/id-token: write/g) ?? []).length, 1);
});

test('concurrency is scoped to workflow and ref, and production deployment serializes', () => {
  const groups = [
    ...ci.matchAll(
      /group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.ref \}\}-(hygiene|quality|runtime|terrain)(?:-\$\{\{ matrix\.browser \}\}-\$\{\{ matrix\.browser-shard \}\})?\n {6}cancel-in-progress: true/g,
    ),
  ].map((match) => match[1]);
  assert.deepEqual(groups.sort(), ['hygiene', 'quality', 'quality', 'runtime', 'terrain']);
  assert.doesNotMatch(ci, /^concurrency:/m);
  assert.match(ci, /group: pages-production\n {6}cancel-in-progress: false/);
});

test('both shards of every browser are required by the stable test-and-build gate', () => {
  const gate = ci.split('  test-and-build:\n')[1]?.split('  quality-shard:\n')[0];
  const quality = ci.split('  quality-shard:\n')[1]?.split('  runtime-compatibility:\n')[0];
  assert.ok(gate && quality);
  assert.match(gate, /if: always\(\)\n {4}needs: \[quality-shard\]/);
  assert.match(gate, /QUALITY_RESULT: \$\{\{ needs\.quality-shard\.result \}\}/);
  assert.match(gate, /run: test "\$QUALITY_RESULT" = success/);
  for (const result of ['success', 'failure', 'cancelled', 'skipped', '']) {
    const run = spawnSync('/bin/sh', ['-c', 'test "$QUALITY_RESULT" = success'], { env: { QUALITY_RESULT: result }, stdio: 'ignore' });
    assert.ifError(run.error);
    assert.equal(run.status, result === 'success' ? 0 : 1);
  }
  assert.match(quality, /timeout-minutes: 45/);
  assert.match(quality, /fail-fast: false\n {6}matrix:\n {8}browser: \[chromium, firefox, webkit\]\n {8}browser-shard: \[1, 2\]/);
  assert.match(quality, /group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.ref \}\}-quality-\$\{\{ matrix\.browser \}\}-\$\{\{ matrix\.browser-shard \}\}/);
  assert.ok(quality.includes(browserInstall));
  assert.ok(quality.includes(browserSuite));
  assert.ok(quality.includes('name: dependency-audit-${{ github.run_attempt }}'));
  for (const name of ['browser-failure-traces', 'standalone-system-screenshots'])
    assert.ok(quality.includes(`name: ${name}-\${{ matrix.browser }}-\${{ matrix.browser-shard }}-\${{ github.run_attempt }}`));
  assert.ok(quality.includes(`if: ${publicationCondition} && ${pagesBuildShard}`));
  assert.equal((quality.match(/uses: actions\/upload-pages-artifact@/g) ?? []).length, 1);
  assert.doesNotMatch(gate + quality, /permissions:|secrets:|continue-on-error:|--retries|--workers|--grep-invert/);
});

test('Pages deployment uses the artifact name from the successful uploader across reruns', () => {
  const gate = ci.split('  test-and-build:\n')[1]?.split('  quality-shard:\n')[0];
  const quality = ci.split('  quality-shard:\n')[1]?.split('  runtime-compatibility:\n')[0];
  const upload = quality.split('      - name: Upload the verified Pages build\n')[1];
  const deploy = ci.split('  deploy:\n')[1];
  assert.match(quality, /PAGES_ARTIFACT: github-pages-\$\{\{ github\.run_attempt \}\}/);
  assert.match(quality, /pages_artifact: \$\{\{ steps\.upload_pages\.outputs\.artifact_id && env\.PAGES_ARTIFACT \|\| '' \}\}/);
  assert.ok(upload.includes(`id: upload_pages\n        if: ${publicationCondition} && ${pagesBuildShard}`));
  assert.match(upload, /name: \$\{\{ env\.PAGES_ARTIFACT \}\}/);
  assert.match(gate, /pages_artifact: \$\{\{ needs\.quality-shard\.outputs\.pages_artifact \}\}/);
  assert.match(deploy, /artifact_name: \$\{\{ needs\.test-and-build\.outputs\.pages_artifact \}\}/);
});

test('complete Node 24 suites stay mandatory on the Pages build shard', () => {
  const quality = ci.split('  quality-shard:\n')[1]?.split('  runtime-compatibility:\n')[0];
  const steps = quality.split(/^ {6}- /m).slice(1);
  for (const command of ['npm run test:coverage', 'npm run test:ui']) {
    const matching = steps.filter((step) => step.includes(`run: ${command}\n`));
    assert.equal(matching.length, 1, command);
    assert.ok(matching[0].includes(`\n        if: ${pagesBuildShard}\n`));
    assert.doesNotMatch(matching[0], /continue-on-error:|always\(\)|failure\(\)|success\(\)/);
  }
  for (const command of ['run: npm run build', browserSuite]) {
    const matching = steps.filter((step) => step.includes(`${command}\n`));
    assert.equal(matching.length, 1, command);
    assert.doesNotMatch(matching[0], /(?:^|\n)\s*if:/);
  }
  const runtime = ci.split('  runtime-compatibility:\n')[1]?.split('  terrain-stability:\n')[0];
  assert.match(runtime, /node-version: 22\.13\.0/);
  assert.match(runtime, /- run: npm test\n/);
  assert.doesNotMatch(runtime, /(?:^|\n)\s*if:|continue-on-error:/);
});

test('WebKit pause regressions run before, and remain in, the complete browser shards', () => {
  const pause = ci.indexOf("run: npx playwright test tests/e2e/save-safety.spec.ts --project=webkit --grep 'pauses inside combat.*1280/en|ignores a cancelled fallback'");
  const full = ci.indexOf(browserSuite);
  assert.ok(pause > ci.indexOf(browserInstall));
  assert.ok(ci.slice(0, pause).endsWith("if: matrix.browser == 'webkit'\n        "));
  assert.ok(pause < full);
  const stopAudio = ci.indexOf('- name: Stop the virtual audio output');
  assert.ok(stopAudio > full && stopAudio < ci.indexOf('- name: Upload the verified Pages build'));
  assert.match(ci.slice(stopAudio), /if: always\(\)[\s\S]*?timeout --kill-after=2s 5s pulseaudio --kill/);
});

test('terrain stability is an additional parallel gate with the same read-only policy', () => {
  const terrain = ci.split('  terrain-stability:\n')[1]?.split('  deploy:\n')[0];
  assert.ok(terrain);
  assert.match(terrain, /--project=webkit --repeat-each=3 --workers=2/);
  assert.doesNotMatch(terrain, /permissions:|secrets:|pages: write|id-token: write|continue-on-error:|--retries/);
});

test('external actions remain SHA pinned and use the reviewed runtime updates', () => {
  const uses = [...(ci + pages).matchAll(/uses: (\S+)/g)].map((match) => match[1]);
  for (const action of uses) assert.match(action, /^(?:\.\/\.github\/workflows\/ci\.yml|actions\/[\w-]+@[a-f0-9]{40})$/);
  for (const action of ['checkout', 'setup-node', 'upload-artifact', 'upload-pages-artifact', 'deploy-pages'])
    assert.ok(
      uses.some((value) => value.startsWith(`actions/${action}@`)),
      action,
    );
  assert.doesNotMatch(ci, /# v[34](?:\s|$)/m);
});

test('native audio recovery has an output device and runs on every browser shard', () => {
  assert.match(ci, /sudo apt-get install --yes --no-install-recommends pulseaudio pulseaudio-utils/);
  assert.match(ci, /pulseaudio --start --exit-idle-time=-1/);
  assert.match(ci, /pactl load-module module-null-sink sink_name=ministr_ci/);
  assert.match(ci, /pactl set-default-sink ministr_ci/);
  const audio = ci.indexOf("run: npx playwright test tests/e2e/army-music.spec.ts --project=${{ matrix.browser }} --grep 'background return'");
  assert.ok(audio > ci.indexOf(browserInstall));
  assert.ok(audio < ci.indexOf(browserSuite));
});

test('WebKit engine readiness keeps fresh app contexts and existing validation budgets', () => {
  const fixture = readFileSync(new URL('../tests/e2e/helpers/engineTest.ts', import.meta.url), 'utf8');
  const readiness = readFileSync(new URL('../tests/e2e/helpers/browserReadiness.ts', import.meta.url), 'utf8');
  const terrain = readFileSync(new URL('../tests/e2e/terrain-presentation.spec.ts', import.meta.url), 'utf8');
  const config = readFileSync(new URL('../playwright.config.ts', import.meta.url), 'utf8');
  assert.match(fixture, /scope:\s*'worker'/);
  assert.match(fixture, /timeout:\s*30_000/);
  assert.match(fixture, /browserName === 'webkit'/);
  assert.match(fixture, /checkBrowserReadiness\(browser\)/);
  assert.match(readiness, /page\.url\(\) !== 'about:blank'/);
  assert.match(readiness, /await context\.close\(\)/);
  assert.doesNotMatch(readiness, /\.(goto|addInitScript|setStorageState)\(/);
  assert.match(terrain, /from '\.\/helpers\/engineTest'/);
  assert.match(config, /timeout:\s*30_000/);
  assert.doesNotMatch(config, /retries:\s*[1-9]/);
  assert.doesNotMatch(terrain, /test\.(skip|slow|setTimeout)\(/);
  assert.match(ci, /terrain-presentation\.spec\.ts --project=webkit --repeat-each=3 --workers=2/);
  assert.match(terrain, /\.toBeLessThan\(8\)/);
});

test('the optional response comparison is read-only, paired, and separate from publication', () => {
  const comparison = readFileSync(new URL('../.github/workflows/response-comparison.yml', import.meta.url), 'utf8');
  assert.match(comparison, /permissions:\n {2}contents: read/);
  assert.doesNotMatch(comparison, /pull_request_target:|workflow_run:|secrets:|pages: write|id-token: write|continue-on-error:/);
  assert.match(comparison, /BASELINE_SHA: ad4b900ff2fa645cf39f89141b55a0bd301443a8/);
  assert.match(comparison, /for engine in chromium firefox webkit/);
  assert.match(comparison, /for pair in 0 1 2/);
  assert.match(comparison, /variants='after before'/);
  assert.match(comparison, /if: always\(\)/);
  for (const action of [...comparison.matchAll(/uses: (\S+)/g)].map((match) => match[1])) assert.match(action, /^actions\/[\w-]+@[a-f0-9]{40}$/);
  assert.doesNotMatch(ci, /response-comparison/);
});

test('audio recovery uses the bounded native WebKit readiness with a fresh application context', () => {
  const audio = readFileSync(new URL('../tests/e2e/army-music.spec.ts', import.meta.url), 'utf8');
  assert.match(audio, /from '\.\/helpers\/engineTest'/);
  assert.doesNotMatch(audio, /test\.(skip|slow|setTimeout)\(/);
  assert.doesNotMatch(audio, /(?:timeout|retries):\s*[1-9]/);
});
