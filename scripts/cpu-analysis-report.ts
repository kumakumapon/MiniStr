import { seatResults } from './cpu-seats';
import { operationOutcomes } from './cpu-operation-outcomes';
import { readFileSync } from 'node:fs';
import { analyzeTrace, compareTraces, summarizeTraces } from './cpu-analysis';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seats: { type: 'boolean' },
    scout: { type: 'boolean' },
    initiative: { type: 'boolean' },
    planning: { type: 'boolean' },
    interception: { type: 'boolean' },
    outcomes: { type: 'boolean' },
    summary: { type: 'boolean' },
    pairs: { type: 'boolean' },
    episodes: { type: 'boolean' },
  },
});
if (values.scout || values.initiative || values.interception || values.planning) values.outcomes = true;
if (!positionals.length || (values.pairs && positionals.length % 2)) throw Error('Expected trace files or pairs of trace files');
if (values.seats && (values.summary || values.pairs || values.episodes || values.outcomes)) throw Error('Use --seats separately');
if (values.summary && (values.pairs || values.episodes || values.outcomes)) throw Error('Use --summary separately');
function read(path: string) {
  try {
    const trace = analyzeTrace(readFileSync(path, 'utf8').split('\n'));
    const report = {
      ...trace.summary,
      ...(values.outcomes && { outcomes: operationOutcomes(trace, values.interception, values.planning, values.initiative, values.scout) }),
      ...(values.episodes && { episodes: trace.episodes, rejections: trace.rejections }),
    };
    return { trace, report };
  } catch (error) {
    throw Error(path + ': ' + String(error), { cause: error });
  }
}
if (values.seats) console.log(JSON.stringify(seatResults(positionals.map((path) => read(path).trace.summary))));
else if (values.summary) console.log(JSON.stringify(summarizeTraces(positionals.map((path) => read(path).trace.summary))));
else
  for (let i = 0; i < positionals.length; i++) {
    const left = read(positionals[i]!);
    if (!values.pairs) console.log(JSON.stringify(left.report));
    else {
      const right = read(positionals[++i]!);
      console.log(JSON.stringify({ left: left.report, right: right.report, first: compareTraces(left.trace, right.trace) }));
    }
  }
