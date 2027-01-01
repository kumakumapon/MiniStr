import { handleFourArmyFileRequest } from '../game/fourArmySpectatorProtocol';
self.onmessage = (event: MessageEvent<unknown>) => {
  const reply = handleFourArmyFileRequest(event.data, (id, done, total) => self.postMessage({ id, kind: 'progress', done, total }));
  if (reply) self.postMessage(reply);
};
