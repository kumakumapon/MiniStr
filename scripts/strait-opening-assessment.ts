import { inspectStraitOpening, type StraitOpening } from './straitOpening';

const [input = '40111', mode = 'case'] = process.argv.slice(2);
const seeds = input.split(',').map((s) => (/^\d+$/.test(s) ? Number(s) : NaN));
if (seeds.some((s) => !Number.isSafeInteger(s) || s > 0xffffffff) || !['case', 'matrix', 'control', 'finish'].includes(mode))
  throw Error('Expected seeds [case|matrix|control|finish]');
const difficulties: StraitOpening['difficulty'][] = mode === 'matrix' || mode === 'finish' ? ['normal', 'hard'] : ['normal'];
const limits: StraitOpening['limit'][] = mode === 'matrix' ? [8, 12, 16, 32] : [8];
const variants: Pick<StraitOpening, 'layoutVersion' | 'cpu'>[] = [
  { layoutVersion: 21, cpu: 'four-army-cpu-v16' },
  { layoutVersion: 25, cpu: 'four-army-cpu-v22' },
];
if (mode === 'control') variants.push({ layoutVersion: 21, cpu: 'four-army-cpu-v22' }, { layoutVersion: 25, cpu: 'four-army-cpu-v16' });
for (const seed of seeds)
  for (const difficulty of difficulties)
    for (const limit of limits)
      for (const first of ['army1', 'army2'] as const)
        for (const variant of variants) {
          const result = inspectStraitOpening({ seed, difficulty, limit, first, ...variant }, mode === 'finish' ? 20 : 6);
          console.log(JSON.stringify(result));
        }
