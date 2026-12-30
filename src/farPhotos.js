// 遠くにしか見えない建物では、写真を受け取らず、前もって小さく縮めておいた写真を使う。
// 対象は、決まった視点からも飛行の道すじからも遠い建物（areas/<街>/far/<場所>.bin。scripts/make-far-photos.mjs で作る）。
// 自分で動かして近づいたときは、元の写真を受け取って差し替える
import { Sphere } from 'three';
import { fetchPart, fetchTile, HEAD, readHeader } from './skipAttributes.js';
import { tileKey } from './hiddenTiles.js';
import { loadPhoto } from './photos.js';

const NEAR = 1000; // m。これより近づいたら、元の写真に差し替える
const AT_ONCE = 3; // 同時に差し替える数

// ファイルの中身：見出しの長さ（4 バイト）、見出し（JSON）、写真（WebP）を続けたもの。見出しは
// { データの ID: { タイルの名前: [ファイルの大きさ, モデルの始まり, 写真の始まり, 写真の終わり, 縮めた写真の始まり, その終わり] } }
export async function openFarPhotos(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`遠くの写真の一覧を読めない（${response.status}）`);
  const buffer = await response.arrayBuffer();
  const start = 4 + new DataView(buffer).getUint32(0, true);
  return { index: JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, start - 4))), photos: new Uint8Array(buffer, start) };
}

// 属性の表と写真の所を飛ばして受け取り、かわりに縮めた写真をはめ込む
async function fetchWithSmallPhoto(url, options, [size, model, photoStart, photoEnd], small) {
  const [head, before, after] = await Promise.all([
    fetchPart(url, options, `0-${HEAD - 1}`),
    fetchPart(url, options, `${model}-${photoStart - 1}`),
    photoEnd < size ? fetchPart(url, options, `${photoEnd}-${size - 1}`) : new Uint8Array(),
  ]);
  const { total, kept, skipped } = readHeader(head);
  if (total !== size || kept + skipped !== model) throw new Error('配信元のファイルが変わった');

  // モデル（glb）の中身：見出し 12、JSON の見出し 8、JSON、形と写真の見出し 8、形と写真
  const jsonSize = new DataView(before.buffer).getUint32(12, true);
  const data = 28 + jsonSize;
  const json = JSON.parse(new TextDecoder().decode(before.subarray(20, 20 + jsonSize)));
  const room = Math.ceil(small.length / 8) * 8;
  const shift = room - (photoEnd - photoStart);
  const place = before.length - data;
  for (const view of json.bufferViews) {
    if ((view.byteOffset ?? 0) > place) view.byteOffset += shift;
  }
  json.bufferViews[json.images[0].bufferView].byteLength = small.length;
  json.buffers[0].byteLength += shift;
  const text = new TextEncoder().encode(JSON.stringify(json));
  const textRoom = Math.ceil(text.length / 4) * 4;
  const dataSize = place + room + after.length;
  const modelSize = 28 + textRoom + dataSize;

  const result = new Uint8Array(kept + modelSize);
  result.set(head.subarray(0, kept));
  const view = new DataView(result.buffer);
  [[8, result.length], [20, 0], [24, 0]].forEach(([at, value]) => view.setUint32(at, value, true));
  result.set(before.subarray(0, 8), kept);
  [modelSize, textRoom, 0x4e4f534a].forEach((value, i) => view.setUint32(kept + 8 + i * 4, value, true)); // 'JSON'
  result.fill(0x20, kept + 20, kept + 20 + textRoom);
  result.set(text, kept + 20);
  [dataSize, 0x004e4942].forEach((value, i) => view.setUint32(kept + 20 + textRoom + i * 4, value, true)); // 'BIN'
  let at = kept + 28 + textRoom;
  for (const [part, length] of [[before.subarray(data), place], [small, room], [after, after.length]]) {
    result.set(part, at);
    at += length;
  }
  return new Response(result);
}

export class FarPhotosPlugin {
  name = 'FAR_PHOTOS_PLUGIN';

  // far は openFarPhotos の結果（Promise）、limitOf(半径) は写真の大きさの上限、onChange は差し替えたときに呼ぶ
  constructor(far, id, { limitOf, onChange }) {
    this.limitOf = limitOf;
    this.onChange = onChange;
    this.entries = null;
    this.ready = far.then(({ index, photos }) => {
      this.entries = index[id] ?? {};
      this.photos = photos;
    }).catch((error) => {
      console.warn(error);
      this.entries = {};
    });
    this.small = new Map(); // 縮めた写真を使っているタイル → 写真のある所
    this.swapping = 0;
  }

  init(tiles) {
    this.tiles = tiles;
    tiles.addEventListener('dispose-model', ({ tile }) => this.small.delete(tile));
  }

  async fetchData(url, options) {
    if (!/\.b3dm($|\?)/.test(url)) return fetch(url, options);
    await this.ready;
    const entry = this.entries[tileKey({ content: { uri: url } })];
    if (entry && !entry.refused) {
      try {
        return await fetchWithSmallPhoto(url, options, entry, this.photos.subarray(entry[4], entry[5]));
      } catch (error) {
        if (options.signal?.aborted) throw error;
        entry.refused = true;
        console.info(error);
      }
    }
    return fetchTile(url, options);
  }

  processTileModel(scene, tile) {
    const entry = this.entries?.[tileKey(tile)];
    if (entry && !entry.refused) this.small.set(tile, entry);
  }

  // 近づいた建物の写真を、元の写真に差し替える
  update() {
    for (const [tile, entry] of this.small) {
      if (this.swapping >= AT_ONCE) return;
      if (!tile.traversal.visible || !(tile.traversal.distanceFromCamera < NEAR)) continue;
      this.small.delete(tile);
      this.swapping++;
      this.swap(tile, entry).catch((error) => console.warn(error)).finally(() => { this.swapping--; });
    }
  }

  async swap(tile, [, , photoStart, photoEnd]) {
    const { scene } = tile.engineData;
    const url = new URL(tile.content.uri, `${tile.internal.basePath}/`).href;
    const { geometry, material } = findPhoto(scene);
    geometry.computeBoundingBox();
    const { radius } = geometry.boundingBox.getBoundingSphere(new Sphere()); // ふつうに受け取るときと同じ求め方
    const image = await loadPhoto(new Blob([await fetchPart(url, {}, `${photoStart}-${photoEnd - 1}`)]), this.limitOf(radius));
    if (tile.engineData.scene !== scene) { // 待っている間に片付けられた
      image.close();
      return;
    }
    const old = material.map;
    const photo = old.clone();
    photo.source = new old.source.constructor(image);
    photo.needsUpdate = true;
    material.map = photo;
    const { resourceTracker } = this.tiles;
    resourceTracker.track(tile, photo, { label: 'texture', dispose: () => { photo.dispose(); image.close(); } });
    resourceTracker.track(tile, photo.source, { label: 'texture', bytes: image.width * image.height * 4 * 4 / 3 });
    resourceTracker.release(tile, old.source);
    resourceTracker.release(tile, old);
    this.onChange();
  }
}

function findPhoto(scene) {
  let found;
  scene.traverse((mesh) => { if (mesh.material?.map) found = mesh; });
  return found;
}
