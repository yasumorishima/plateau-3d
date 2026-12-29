// 写真を縮める。できるだけ別のスレッド（shrinkWorker.js）で行う
const waiting = new Map(); // 番号 → 結果の渡し先
let worker = null; // 準備ができるまでと、使えないブラウザでは null（画面と同じスレッドで縮める）
let lastId = 0;

try {
  const starting = new Worker(new URL('./shrinkWorker.js', import.meta.url), { type: 'module' });
  starting.onmessage = ({ data }) => {
    if (data.ready) {
      worker = starting;
      return;
    }
    const { resolve, reject } = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.small) resolve(data.small);
    else reject(new Error(data.error));
  };
} catch (error) {
  console.warn(error);
}

// 元の写真は、縮めた後に手放す
export async function shrinkImage(image, resizeWidth, resizeHeight) {
  const options = { resizeWidth, resizeHeight, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  if (worker && image instanceof ImageBitmap) {
    return new Promise((resolve, reject) => {
      const id = ++lastId;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ id, image, options }, [image]);
    });
  }
  const small = await createImageBitmap(image, options);
  image.close?.();
  return small;
}
