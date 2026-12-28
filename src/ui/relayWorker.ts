import { readRelay, type Relay } from '../game/asyncMulti';

self.onmessage = ({ data }: MessageEvent<{ content: string; previous: Relay }>) => {
  self.postMessage(readRelay(data.content, data.previous));
};
