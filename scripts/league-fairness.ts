// Run the same fixed teams, schedules and CPU as the league dialog. See docs/league-fairness.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEAGUE_RULES, leagueMaps, schedule, validLeagueResult, type Fixture, type LeagueMatch } from '../src/game/leagueArchive';
import { leagueBreakdown, leagueWinners, standings } from '../src/ui/league';
import { playFixture } from '../src/ui/leagueMatch';

const seeds = [7919, 7920];
const fixtures = schedule(4, 'skirmish', seeds[0]!, false, seeds.length, 'expanded', true);
const key = (f: Fixture) => JSON.stringify([f.map, f.seed, f.seats]);
const lookup = new Map(fixtures.map((f) => [key(f), f]));
assert.equal(fixtures.length, 120);
assert.equal(lookup.size, fixtures.length, 'Repeated lineup');

// Per seed and battlefield, each of six pairs plays twice on each team,
// once in each order. Thus each CPU occupies each seat three times.
const players = ['normal', 'hard', 'offense', 'defense'];
for (const map of leagueMaps.multi) {
  for (const seed of seeds) {
    const block = fixtures.filter((f) => f.map === map && f.seed === seed);
    assert.equal(block.length, 12);
    for (const f of block) {
      assert.equal(f.teams, true);
      assert.deepEqual([...f.seats].sort(), [...players].sort());
    }
    for (const side of [0, 1]) {
      for (const a of players) {
        for (const b of players) {
          if (a !== b) assert.equal(block.filter((f) => f.seats[side] === a && f.seats[side + 2] === b).length, 1, [map, seed, side, a, b].join('/'));
        }
      }
    }
  }
}

function summarize(matches: LeagueMatch[]) {
  const { partners, sites } = leagueBreakdown(matches);
  const winningSeats = [0, 1, 2, 3].map((seat) => matches.filter((m) => leagueWinners(m).includes(m.seats[seat]!)).length);
  const natural = matches.filter((m) => m.ending === 'natural').length;
  const deadline = matches.filter((m) => m.ending === 'deadline').length;
  const draws = matches.filter((m) => m.ending === 'draw').length;
  assert.equal(winningSeats[0], winningSeats[2]);
  assert.equal(winningSeats[1], winningSeats[3]);
  assert.equal(winningSeats[0]! + winningSeats[1]!, natural + deadline);
  assert.equal(
    partners.reduce((sum, row) => sum + row.wins, 0),
    natural + deadline,
  );
  assert.equal(
    sites.reduce((sum, row) => sum + row.wins, 0),
    2 * (natural + deadline),
  );
  return {
    games: matches.length,
    winningSeats,
    natural,
    deadline,
    draws,
    naturalPercent: Math.round((1000 * natural) / matches.length) / 10,
    firstSidePercent: Math.round((1000 * winningSeats[0]!) / matches.length) / 10,
  };
}

function report(paths: string[]) {
  const finished = new Map<string, LeagueMatch>();
  for (const path of paths) {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean)) {
      const { rules, winner, rounds, ending, ...fixture } = JSON.parse(line);
      assert.deepEqual(rules, LEAGUE_RULES, 'Mixed league versions');
      const id = key(fixture);
      const expected = lookup.get(id);
      assert(expected && !finished.has(id), 'Unknown or duplicate match: ' + id);
      assert.deepEqual(fixture, expected);
      const result = { winner, rounds, ending };
      assert(validLeagueResult(result, expected) && ending !== undefined, 'Invalid match result: ' + id);
      finished.set(id, { ...expected, ...result });
    }
  }
  assert.equal(finished.size, fixtures.length, 'Incomplete league');
  const matches = fixtures.map((f) => finished.get(key(f))!);
  const byMap = leagueMaps.multi.map((map) => ({ map, ...summarize(matches.filter((m) => m.map === map)) }));
  const bySeed = seeds.map((seed) => ({ seed, ...summarize(matches.filter((m) => m.seed === seed)) }));
  const byMapAndSeed = leagueMaps.multi.flatMap((map) => seeds.map((seed) => ({ map, seed, ...summarize(matches.filter((m) => m.map === map && m.seed === seed)) })));
  const pairs = leagueBreakdown(matches).partners;
  console.log(JSON.stringify({ cpu: LEAGUE_RULES.cpu, total: summarize(matches), byMap, bySeed, byMapAndSeed, standings: standings(fixtures, matches), pairs }, null, 2));
}

const [mode = 'check', ...args] = process.argv.slice(2);
if (mode === 'check') console.log('Verified opening seats and partnerships for ' + fixtures.length + ' fixtures');
else if (mode === 'run') {
  const shard = Number(args[0] ?? 0);
  const shards = Number(args[1] ?? 1);
  assert(Number.isInteger(shard) && Number.isInteger(shards) && shard >= 0 && shard < shards && shards <= fixtures.length);
  for (const [index, f] of fixtures.entries()) {
    if (index % shards !== shard) continue;
    const result = playFixture(f, () => {});
    assert(validLeagueResult(result, f));
    console.log(JSON.stringify({ rules: LEAGUE_RULES, ...f, ...result }));
  }
} else if (mode === 'report') report(args);
else throw Error('Expected check, run [shard shards], or report <JSONL files>');
