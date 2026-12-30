// 写真を広げて縮める。できるだけ別のスレッド（photoWorker.js）で行う
import { Box3, Sphere, Vector3 } from 'three';
import { fitSize } from './fitSize.js';

const WORKERS = 3; // 特に大きい写真を同時に広げる数でもある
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
      if (data.photo) resolve(data.photo);
      else reject(new Error(data.error));
    };
  }
} catch (error) {
  console.warn(error);
}

// いちばん空いているスレッドに頼む
function ask(message) {
  const entry = workers.reduce((a, b) => (b.busy < a.busy ? b : a));
  entry.busy++;
  return new Promise((resolve, reject) => {
    const id = ++lastId;
    waiting.set(id, { resolve, reject });
    entry.worker.postMessage({ id, ...message });
  });
}

// 圧縮されたままの写真を、limit に収まる大きさに縮めて広げる
export async function loadPhoto(file, limit) {
  if (!workers.length) {
    const full = await createImageBitmap(file, AS_IS);
    const size = fitSize(full, limit);
    return size ? createImageBitmap(full, { ...AS_IS, ...size, resizeQuality: 'medium' }).finally(() => full.close()) : full;
  }
  const url = URL.createObjectURL(file);
  return ask({ url, limit }).finally(() => URL.revokeObjectURL(url));
}

// GLTFLoader の plugin。写真を広げる係を、limitOf(タイルの半径) の大きさに縮めて返すものに差し替える
export const photoLoaderPlugin = (limitOf) => (parser) => {
  const usual = parser.textureLoader;
  if (usual.isImageBitmapLoader) {
    let limit;
    parser.textureLoader = {
      isImageBitmapLoader: true,
      load(url, onLoad, onProgress, onError) {
        limit ??= limitOf(radiusOf(parser.json));
        if (!workers.length) usual.load(url, onLoad, onProgress, onError);
        else ask({ url, limit }).then(onLoad).catch(onError);
      },
    };
  }
  return { name: 'PHOTO_LOADER' };
};

// 形を読む前に、書いてある点の範囲からタイルの半径を求める。範囲が無ければ、上限の大きさにする
function radiusOf({ meshes = [], accessors }) {
  const box = new Box3();
  for (const { attributes } of meshes.flatMap((mesh) => mesh.primitives)) {
    const { min, max } = accessors[attributes.POSITION] ?? {};
    if (!min || !max) return Infinity;
    box.expandByPoint(new Vector3(...min)).expandByPoint(new Vector3(...max));
  }
  return box.getBoundingSphere(new Sphere()).radius;
}
