// 遠くにしか見えない建物では、写真を受け取らず、前もって小さく縮めておいた写真を使う。
// 対象は、決まった視点からも飛行の道すじからも遠い建物（areas/<街>/far/<場所>.bin。scripts/make-far-photos.mjs で作る）。
// 自分で動かして近づいたときは、元の写真を受け取って差し替える
import { Sphere } from 'three';
import { fetchPart } from './fetchTile.js';
import { tileKey } from './hiddenTiles.js';
import { loadPhoto } from './photos.js';
import { receiveTile } from './receiveTile.js';

const NEAR = 0.85; // 視点や道すじからの最短の距離の、この割合より近づいたら、元の写真に差し替える
const AT_ONCE = 3; // 同時に差し替える数

// ファイルの中身：見出しの長さ（4 バイト）、見出し（JSON）、写真（WebP）を続けたもの。見出しは
// { データの ID: { タイルの名前: [ファイルの大きさ, モデルの始まり, 写真の始まり, 写真の終わり, 縮めた写真の始まり, その終わり, 最短の距離（m）] } }
export async function openFarPhotos(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`遠くの写真の一覧を読めない（${response.status}）`);
  const buffer = await response.arrayBuffer();
  const start = 4 + new DataView(buffer).getUint32(0, true);
  return { index: JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, start - 4))), photos: new Uint8Array(buffer, start) };
}

export class FarPhotosPlugin {
  name = 'FAR_PHOTOS_PLUGIN';

  // far は openFarPhotos の結果（Promise）、isOneGray は FetchTilePlugin と同じ、limitOf(半径) は写真の大きさの上限、onChange は差し替えたときに呼ぶ
  constructor(far, id, { isOneGray, limitOf, onChange }) {
    this.isOneGray = isOneGray;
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
    if (!/\.b3dm($|\?)/.test(url)) return receiveTile(url, options);
    await this.ready;
    const entry = this.entries[tileKey({ content: { uri: url } })];
    const oneGray = this.isOneGray(url);
    if (!entry) return receiveTile(url, options, { oneGray });
    const [total, model, start, end, photoStart, photoEnd] = entry;
    return receiveTile(url, options, { oneGray, small: { total, model, start, end, photo: this.photos.slice(photoStart, photoEnd) } });
  }

  processTileModel(scene, tile) {
    const entry = this.entries?.[tileKey(tile)];
    if (entry) this.small.set(tile, entry);
  }

  // 近づいた建物の写真を、元の写真に差し替える
  update() {
    for (const [tile, entry] of this.small) {
      if (this.swapping >= AT_ONCE) return;
      if (!tile.traversal.visible || !(tile.traversal.distanceFromCamera < entry[6] * NEAR)) continue;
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
    const image = await loadPhoto(new Blob([(await fetchPart(url, {}, photoStart, photoEnd)).bytes]), this.limitOf(radius));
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
