// 建物のタイルを受け取って組み立てる処理（fetchTile.js）を、画面とは別のスレッドで行う
import { fetchTile } from './fetchTile.js';

const running = new Map(); // 番号 → 中断するためのもの

self.onmessage = async ({ data: { id, cancel, url, options, using } }) => {
  if (cancel) {
    running.get(id)?.abort();
    return;
  }
  const controller = new AbortController();
  running.set(id, controller);
  try {
    const result = await fetchTile(url, { ...options, signal: controller.signal }, using);
    self.postMessage({ id, result }, [result.content]);
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  } finally {
    running.delete(id);
  }
};
self.postMessage({ ready: true });
