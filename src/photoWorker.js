// 建物の写真を広げて（圧縮を解いて）縮める。大きな写真では 1 枚に 0.1 秒以上かかり、
// 画面と同じスレッドで行うと、飛んでいる間に引っかかる
import { fitSize } from './fitSize.js';

const AS_IS = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; // 色を変えずに読む

// 8192×8192 の写真は、広げると 1 枚 268 MB になる。メモリが足りなくならないよう、重ねずに 1 枚ずつ片付ける
const HUGE = 3e6; // バイト。圧縮したままの大きさで見分ける（8192 四方は平均 5.8 MB、4096 四方は 1.9 MB）
let lastHuge = Promise.resolve();

async function read({ url, limit }) {
  const file = await (await fetch(url)).blob();
  if (file.size < HUGE) return shrink(file, limit);
  const photo = lastHuge.then(() => shrink(file, limit));
  lastHuge = photo.catch(() => {});
  return photo;
}

async function shrink(file, limit) {
  const full = await createImageBitmap(file, AS_IS);
  const size = fitSize(full, limit);
  if (!size) return full;
  const small = await createImageBitmap(full, { ...AS_IS, ...size, resizeQuality: 'medium' });
  full.close();
  return small;
}

self.onmessage = ({ data }) => {
  read(data).then(
    (photo) => self.postMessage({ id: data.id, result: photo }, [photo]),
    (error) => self.postMessage({ id: data.id, error: String(error) }),
  );
};
self.postMessage({ ready: true });
