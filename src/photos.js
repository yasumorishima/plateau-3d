// 写真を広げて縮める。できるだけ別のスレッド（photoWorker.js）で行う
import { Box3, Sphere, Vector3 } from 'three';
import { fitSize } from './fitSize.js';
import { finishPhoto } from './photoUrls.js';
import { createWorkers } from './workers.js';

const WORKERS = 3; // 特に大きい写真を同時に広げる数でもある
const AS_IS = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; // 色を変えずに読む
const workers = createWorkers(WORKERS, () => new Worker(new URL('./photoWorker.js', import.meta.url), { type: 'module' }));

// 圧縮されたままの写真を、limit に収まる大きさに縮めて広げる
export async function loadPhoto(file, limit) {
  if (!workers.ready()) {
    const full = await createImageBitmap(file, AS_IS);
    const size = fitSize(full, limit);
    return size ? createImageBitmap(full, { ...AS_IS, ...size, resizeQuality: 'medium' }).finally(() => full.close()) : full;
  }
  const url = URL.createObjectURL(file);
  return workers.ask({ url, limit }).finally(() => URL.revokeObjectURL(url));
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
        const read = workers.ready()
          ? workers.ask({ url, limit })
          : new Promise((resolve, reject) => { usual.load(url, resolve, onProgress, reject); });
        read.then((photo) => { finishPhoto(url); return photo; }, (error) => {
          // 途中で要らなくなったタイルは、できあがっても使われずに捨てられるので、1 画素の写真を渡して終わらせる
          if (finishPhoto(url)) return createImageBitmap(new ImageData(1, 1));
          throw error;
        }).then(onLoad).catch(onError);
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
