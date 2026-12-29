import { runRelayJob, type RelayJob } from './relayJob';
self.onmessage = ({ data }: MessageEvent<RelayJob>) => self.postMessage(runRelayJob(data));
