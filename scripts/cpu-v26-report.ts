import { archive, baseline, combinedGroups, compare } from './cpu-v26-comparison';

const controls = baseline();
const { additional, replay } = combinedGroups();
console.log(
  JSON.stringify(
    {
      historical: compare(controls, archive()),
      additional: compare(controls, additional),
      pooled: compare(controls, replay),
    },
    null,
    2,
  ),
);
