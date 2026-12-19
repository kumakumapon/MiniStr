import { appliesToSite } from './cpu-operation-trial';
import { expect, it } from 'vitest';
import { analyzeTrace } from './cpu-analysis';
import { lossCause, operationOutcomes, siteOutcome } from './cpu-operation-outcomes';

it('attributes defeat to HQ loss, elimination or the actual score tiebreaker for a rotated site', () => {
  const army = 'army2';
  const top = { army: 'army3', properties: 4, hp: 360 } as const;
  const own = { army, properties: 3, hp: 800 } as const;
  expect(siteOutcome(army, top.army, [top, own], [])).toMatchObject({ result: 'properties', propertyGap: 1 });
  expect(siteOutcome(army, top.army, [top, { ...own, properties: 4, hp: 340 }], [])).toMatchObject({ result: 'hp', hpGap: 20 });
  expect(siteOutcome(army, top.army, [top], [{ army: 'army1', target: army, cause: 'completed' }])).toEqual({ army, result: 'hq', capturedBy: 'army1' });
  expect(siteOutcome(army, top.army, [top], [{ army: 'army1', target: army, cause: 'attack' }]).result).toBe('eliminated');
  expect(siteOutcome(army, army, [own], []).result).toBe('win');
});

it('rejects a scope with no matching four-site route trial', () => {
  for (const setup of [{ operationMode: 'plan' }, { operationMode: 'route', siteArmies: ['army1', 'army2', 'army2', 'army3'] }]) {
    expect(() =>
      analyzeTrace([JSON.stringify({ type: 'setup', multi: 'four-homelands', order: ['army1', 'army2', 'army3', 'army4'], operationScope: 'site4', ...setup })]),
    ).toThrow('Invalid operation scope');
  }
});

it('replays a full idle match, checks the result and rejects altered commands and layouts', () => {
  const armies = ['army1', 'army2'];
  const setup = {
    type: 'setup',
    multi: 'skirmish',
    cpu: 'four-army-cpu-v26',
    seed: 21653,
    deadline: 20,
    order: armies,
    operations: true,
    layoutVersion: 2,
    setupVersion: 1,
    rules: { version: 2, tactics: true },
  };
  const decisions = Array.from({ length: 40 }, (_, i) => {
    const actor = armies[i % 2]!;
    return { type: 'decision', actor, step: i + 1, round: Math.floor(i / 2) + 1, command: { type: 'endTurn', actor }, operation: { reason: 'no-capturer' }, ended: [] };
  });
  const trace = analyzeTrace(
    [
      setup,
      ...decisions,
      {
        type: 'result',
        step: 40,
        rejected: 0,
        result: 'deadline',
        outcome: { type: 'draw' },
        claims: {},
        ended: [],
        operations: { episodes: [], openings: [] },
        deadlineReview: { phases: [{ start: 1, round: 1, armies, eliminated: [], claims: [] }], alive: armies, category: 'out-of-range' },
      },
    ].map((x) => JSON.stringify(x)),
  );
  expect(operationOutcomes(trace)).toMatchObject({ events: [], sites: armies, eliminations: [] });
  trace.summary.winner = 'army1';
  expect(() => operationOutcomes(trace)).toThrow('Replay result mismatch');
  trace.orders[0]!.command.actor = 'army2';
  expect(() => operationOutcomes(trace)).toThrow('Invalid replay order');
  trace.summary.setup.layoutVersion = 1;
  expect(() => operationOutcomes(trace)).toThrow('Unexpected operation layout');
});

it('counts only lethal hits at the terminal step, including return fire and army collapse after earlier hits', () => {
  const hits = [
    { step: 3, counter: false },
    { step: 7, counter: true },
  ];
  expect(lossCause(3, hits.slice(0, 1), false)).toBe('attack');
  expect(lossCause(7, hits, false)).toBe('counter');
  expect(lossCause(8, hits, true)).toBe('eliminated');
  expect(() => lossCause(8, hits, false)).toThrow('Unexplained');
});

it('isolates the site, the opponents and the one-round intervention independently', () => {
  for (const fourth of [true, false]) {
    expect(appliesToSite(undefined, fourth, 2)).toBe(true);
    expect(appliesToSite('site4', fourth, 2)).toBe(fourth);
    expect(appliesToSite('others', fourth, 2)).toBe(!fourth);
    expect(appliesToSite('skip-site4-r2', fourth, 2)).toBe(!fourth);
    expect(appliesToSite('skip-site4-r2', fourth, 3)).toBe(true);
  }
  expect(() => appliesToSite('invalid', false, 2)).toThrow('Invalid operation scope');
});
