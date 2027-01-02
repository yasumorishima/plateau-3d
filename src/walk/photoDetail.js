// 建物の写真の細かさを、距離に合わせて変える。細かい写真は 1 枚で 90 MB になり、数枚で記憶の上限に達して、残りの建物が読まれなくなるため
import { Box3, Sphere } from 'three';
import { fetchPart, readLayout } from '../fetchTile.js';
import { fitSize } from '../fitSize.js';
import { loadPhoto } from '../photos.js';

const LEAVE = 1.5; // 粗くするのは、境目の距離の 1.5 倍より離れてから。境目で行ったり来たりしないように
const ROOM = 0.88; // 細かくするのは、記憶の上限の 88% に収まるときだけ。まだ読んでいない建物の分を残す
const TIGHT = 0.97; // 上限の 97% を超えたら、いちばん遠い細かい写真を 1 段粗くして空ける。ROOM との差は、写真 1 枚の大きさより広くとる（縮めてすぐ戻さないように）

// 受け取ったままの写真。タイルの中の写真の所だけを受け取る
async function fetchPhoto(url, signal) {
  const { json, data } = await readLayout(url, { signal });
  const [image, ...others] = json.images ?? [];
  if (image?.bufferView === undefined || others.length) throw new Error('写真が 1 枚ではない');
  const { byteOffset = 0, byteLength } = json.bufferViews[image.bufferView];
  const { bytes } = await fetchPart(url, { signal }, data + byteOffset, data + byteOffset + byteLength);
  return new Blob([bytes], { type: image.mimeType });
}

// details は、近い順の { minSize, maxSize, pixelsPerMeter, until（この距離 m まで） }。limitOf は ShrinkTexturesPlugin のもの
export function createPhotoDetail(tiles, details, limitOf) {
  const loaded = new Map(); // タイル → { level（details の番号）, radius, isFixed（細かくできなかった） }
  let isFlying = false, isBusy = false;
  const levelOf = (tile, slack = 1) => Math.max(isFlying ? 1 : 0, details.findIndex(({ until = Infinity }) => !(tile.traversal?.distanceFromCamera > until * slack)));
  const mapOf = (tile) => {
    let found = null;
    tile.engineData?.scene?.traverse(({ material }) => { found ??= material?.map ?? null; });
    return found;
  };
  const bytesOf = ({ width, height }) => Math.round(width * height * 4 * 4 / 3);

  async function change(tile, entry, level) {
    const map = mapOf(tile), isFiner = level < entry.level, limit = limitOf(entry.radius, details[level]), was = isFlying;
    if (!map) return;
    const size = isFiner ? null : fitSize(map.image, limit);
    if (!isFiner && !size) { entry.level = level; return; }
    const photo = isFiner
      ? await loadPhoto(await fetchPhoto(new URL(tile.content.uri, `${tile.internal.basePath}/`).toString()), limit)
      : await createImageBitmap(map.image, { ...size, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    if (was !== isFlying || mapOf(tile) !== map) { photo.close(); return; } // 待つ間に、飛んだか降りたか、捨てられた
    map.image.close?.();
    map.dispose(); // 大きさが変わるので、送り直す
    map.image = photo;
    map.needsUpdate = true;
    tiles.resourceTracker.release(tile, map.source);
    tiles.resourceTracker.track(tile, map.source, { label: 'texture', bytes: bytesOf(photo) });
    entry.level = level;
  }

  return {
    detailOf: (tile) => details[levelOf(tile)],
    // 写真を縮め終えたタイルを覚える
    note(tile, scene) { loaded.set(tile, { level: levelOf(tile), radius: new Box3().setFromObject(scene).getBoundingSphere(new Sphere()).radius }); },
    // radius m までで、距離のわりに粗い写真のまま出ているタイルの数
    countCoarse: (radius) => [...loaded].filter(([tile, { level }]) => tiles.activeTiles.has(tile) && tile.traversal.distanceFromCamera < radius && levelOf(tile) < level && mapOf(tile)).length,
    setFlying(on) { isFlying = on; },
    // 1 枚ずつ、先に離れたものを粗くして場所を空け、次に近いものから細かくする
    update() {
      if (isBusy) return;
      const { lruCache, activeTiles } = tiles;
      const isTight = tiles.resourceTracker.getTotalBytes() > lruCache.maxBytesSize * TIGHT;
      let next = null, nearest = Infinity, farthest = null;
      for (const [tile, entry] of loaded) {
        if (!lruCache.has(tile)) { loaded.delete(tile); continue; }
        if (!activeTiles.has(tile)) {
          if (entry.isFixed && levelOf(tile) < entry.level) { loaded.delete(tile); lruCache.remove(tile); } // 見えていない間に捨て、次に見えるとき読み直す
          continue;
        }
        const away = tile.traversal.distanceFromCamera, far = levelOf(tile, LEAVE);
        if (far > entry.level) { next = [tile, entry, far]; break; }
        if (entry.level === 0 && details.length > 1 && !(farthest?.[0].traversal.distanceFromCamera > away)) farthest = [tile, entry, 1];
        if (!isFlying && !entry.isFixed && levelOf(tile) < entry.level && away < nearest) { nearest = away; next = [tile, entry, levelOf(tile)]; }
      }
      if (isTight && !(next?.[2] > next?.[1].level)) next = farthest;
      if (!next) return;
      const [tile, entry, level] = next, map = mapOf(tile);
      if (!map) { loaded.delete(tile); return; }
      if (level < entry.level) {
        const side = limitOf(entry.radius, details[level]);
        if (tiles.resourceTracker.getTotalBytes() - bytesOf(map.image) + bytesOf({ width: side, height: side }) > lruCache.maxBytesSize * ROOM) return;
      }
      isBusy = true;
      change(tile, entry, level).catch((reason) => { entry.isFixed = true; console.info(reason); }).finally(() => { isBusy = false; });
    },
  };
}
