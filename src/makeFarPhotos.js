// scripts/make-far-photos.mjs 用：使っているタイルを調べ、写真を縮める
import { fetchPart, readLayout } from './fetchTile.js';
import { tileKey } from './hiddenTiles.js';

// 今の画面で使うタイル。[tileset の番号, タイルの名前, URL, カメラからの距離（m）] の一覧
export function tilesInUse(tilesets) {
  const found = [];
  tilesets.forEach((tiles, i) => {
    if (!tiles.getPluginByName('FETCH_TILE_PLUGIN')) return; // 丸ごと受け取るデータでは、写真を飛ばせない
    const used = (tile) => tile.traversal?.lastFrameVisited === tiles.frameCount && tile.traversal.used;
    const visit = (tile) => {
      const children = (tile.children ?? []).filter(used);
      children.forEach(visit);
      if (!children.length && /\.b3dm$/.test(tile.content?.uri ?? '')) {
        found.push([i, tileKey(tile), new URL(tile.content.uri, `${tile.internal.basePath}/`).href, tile.traversal.distanceFromCamera]);
      }
    };
    if (tiles.root && used(tiles.root)) visit(tiles.root);
  });
  return found;
}

// 写真が 1 枚だけのタイルなら、[ファイルの大きさ, モデルの始まり, 写真の始まり, 写真の終わり] と、縮めた写真（WebP、base64）を返す
export async function shrinkPhoto(url, longest, quality) {
  const { model, total, data, json: { images = [], bufferViews } } = await readLayout(url, {});
  if (images.length !== 1) return null;
  const { byteOffset = 0, byteLength } = bufferViews[images[0].bufferView];
  const start = data + byteOffset;
  const after = Math.min(total, ...bufferViews.map((view) => view.byteOffset ?? 0).filter((at) => at > byteOffset).map((at) => at - byteOffset + start));
  const file = new Blob([(await fetchPart(url, {}, start, start + byteLength)).bytes], { type: images[0].mimeType });

  const full = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const scale = Math.min(1, longest / Math.max(full.width, full.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(full.width * scale)), Math.max(1, Math.round(full.height * scale)));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(full, 0, 0, canvas.width, canvas.height);
  full.close();
  const small = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality })).arrayBuffer());
  return { place: [total, model, start, after], photo: btoa(String.fromCharCode(...small)), saved: after - start - small.length };
}
