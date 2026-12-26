/** Makes the Courtside sounds off the main thread and sends each back as soon as it is ready. */
import type { Venue } from '../render/style';
import { recipes } from './soundMaker';

const me = self as unknown as DedicatedWorkerGlobalScope;
me.onmessage = (e: MessageEvent<Venue>) => {
  for (const [key, make] of recipes(e.data)) {
    const data = make(Math.random);
    me.postMessage([key, data], [data.buffer]);
  }
  me.close();
};
