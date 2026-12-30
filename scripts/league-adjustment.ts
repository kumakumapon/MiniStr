import { schedule } from '../src/game/leagueArchive';
import { playFixture } from '../src/ui/leagueMatch';
const fixtures =
  process.argv[2] === '3'
    ? schedule(3, 'skirmish', 7919, true, 1, 'expanded', 'reinforced')
    : schedule(4, 'skirmish', 7919, false, 2, 'expanded', 'balanced').filter((f) => ['canyon', 'marsh', 'strait'].includes(f.map));
for (const [i, f] of fixtures.entries()) {
  if (i % Number(process.argv[3] ?? 1) !== Number(process.argv[4] ?? 0)) continue;
  const r = playFixture(f, () => {});
  console.log(JSON.stringify({ i, ...f, ...r, first: r.winner === f.seats[f.solo ?? 0] }));
}
