// 写真を広げる・縮める。できるだけ別のスレッド（photoWorker.js）で行う
const WORKERS = 2;
const AS_IS = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; // 色を変えずに読む
const waiting = new Map(); // 番号 → 結果の渡し先
const workers = []; // 準備ができたもの。使えないブラウザでは空のまま（画面と同じスレッドで行う）
let lastId = 0;

try {
  for (let i = 0; i < WORKERS; i++) {
    const worker = new Worker(new URL('./photoWorker.js', import.meta.url), { type: 'module' });
    const entry = { worker, busy: 0 };
    worker.onmessage = ({ data }) => {
      if (data.ready) {
        workers.push(entry);
        return;
      }
      const { resolve, reject } = waiting.get(data.id);
      waiting.delete(data.id);
      entry.busy--;
      if (data.result) resolve(data.result);
      else reject(new Error(data.error));
    };
  }
} catch (error) {
  console.warn(error);
}

// いちばん空いているスレッドに頼む
function ask(message, transfer) {
  const entry = workers.reduce((a, b) => (b.busy < a.busy ? b : a));
  entry.busy++;
  return new Promise((resolve, reject) => {
    const id = ++lastId;
    waiting.set(id, { resolve, reject });
    entry.worker.postMessage({ id, ...message }, transfer);
  });
}

// GLTFLoader の plugin。写真を広げる係を差し替える
export function photoLoaderPlugin(parser) {
  const usual = parser.textureLoader;
  if (usual.isImageBitmapLoader) {
    parser.textureLoader = {
      isImageBitmapLoader: true,
      load(url, onLoad, onProgress, onError) {
        if (!workers.length) usual.load(url, onLoad, onProgress, onError);
        else ask({ url, options: AS_IS }).then(onLoad).catch(onError);
      },
    };
  }
  return { name: 'PHOTO_LOADER' };
}

// 元の写真は、縮めた後に手放す
export async function shrinkImage(image, resizeWidth, resizeHeight) {
  const options = { ...AS_IS, resizeWidth, resizeHeight, resizeQuality: 'medium' };
  if (workers.length && image instanceof ImageBitmap) return ask({ image, options }, [image]);
  const small = await createImageBitmap(image, options);
  image.close?.();
  return small;
}
