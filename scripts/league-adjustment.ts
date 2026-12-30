import { schedule } from '../src/game/leagueArchive';
import { playFixture } from '../src/ui/leagueMatch';
const standard = process.argv.includes('--standard');
const fixtures =
  process.argv[2] === '3'
    ? schedule(3, 'skirmish', 7919, true, 1, 'expanded', standard ? 'armor' : 'reinforced')
    : schedule(4, 'skirmish', 7919, false, 2, 'expanded', standard ? 'standardTeams' : 'balanced').filter((f) => ['canyon', 'marsh', 'strait'].includes(f.map));
const args = process.argv.slice(3).filter((a) => a !== '--standard');
for (const [i, f] of fixtures.entries()) {
  if (i % Number(args[0] ?? 1) !== Number(args[1] ?? 0)) continue;
  const r = playFixture(f, () => {});
  console.log(JSON.stringify({ i, ...f, ...r, first: r.winner === f.seats[f.solo ?? 0] }));
}
