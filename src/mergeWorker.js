// 届いた建物の部品を 1 つにまとめる計算（mergeParts.js）を、画面とは別のスレッドで行う
import { buffersOf, mergeParts } from './mergeParts.js';

self.onmessage = ({ data: { id, groups } }) => {
  try {
    const result = groups.map(mergeParts);
    self.postMessage({ id, result }, buffersOf(result));
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
self.postMessage({ ready: true });
