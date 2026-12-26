import type { Fixture } from './league';
import { playFixture } from './leagueMatch';

self.onmessage = ({ data }: MessageEvent<Fixture>) => {
  const result = playFixture(data, (round) => self.postMessage({ round }));
  self.postMessage({ result });
};
