// 街を歩く画面で、範囲の外（飛ぶと見える所）に置く木の一覧 far-trees.bin を作る
// node scripts/bake-far-trees.mjs <街>/<場所>
// もとは、空から見る画面のために航空写真の緑から置いた木（areas/<街>/trees/。plant-trees.mjs で作る）。scene.json の far_trees に書いた場面のものを合わせて、間引く
// 中身は 1 本 5 バイト：x、z（画面の座標 m。符号つき 2 バイト、小さい桁が先）、高さ（0.1 m ごと、1 バイト）
import { readFile, writeFile } from 'node:fs/promises';
import { createFrame } from '../src/frame.js';
import { decodePng } from '../src/png.js';
import { DEG, get } from './readTiles.mjs';

const MARGIN = 1300, GAP = 11; // m。範囲の外へどこまで（outside.js と同じ）／木と木の間
const [city, place] = process.argv[2].split('/');
const folder = new URL(`../areas/${city}/walks/${place}/`, import.meta.url);
const walk = JSON.parse(await readFile(new URL('scene.json', folder))), map = JSON.parse(await readFile(new URL('map.json', folder)));
const frame = createFrame(walk);
const right = map.left + map.width, bottom = map.top + map.height, taken = new Map(), found = [];
// 川や海の上か。緑がかった水を木と取り違えた所があるので除く。標高タイル（dem5a、1 点は約 4 m）で、値の無い所を水とみる。幹が岸にあるよう、となりの点まで見る
const ZOOM = 15, EMPTY = 2 ** 23, tiles = new Map();
const tileOf = (x, y) => {
  const name = `${x}/${y}`;
  if (!tiles.has(name)) tiles.set(name, get(`https://cyberjapandata.gsi.go.jp/xyz/dem5a_png/${ZOOM}/${name}.png`, true).then((file) => file && decodePng(file)));
  return tiles.get(name);
};
const isWet = async (u, v) => {
  for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const px = Math.floor(u * 256) + i, py = Math.floor(v * 256) + j, tile = await tileOf(px >> 8, py >> 8);
    if (!tile) return true; // 海だけの所
    const at = ((py & 255) * 256 + (px & 255)) * tile.channels;
    if (tile.data[at] * 65536 + tile.data[at + 1] * 256 + tile.data[at + 2] === EMPTY) return true;
  }
  return false;
};
let wet = 0;
for (const name of walk.far_trees) {
  const file = await readFile(new URL(`../../trees/${name}.bin`, folder));
  for (let at = 0; at < file.length;) {
    const [tx, ty, count] = [0, 4, 8].map((k) => file.readUInt32LE(at + k));
    for (let i = 0; i < count; i++) {
      const [cx, cy, order, light] = file.subarray(at + 12 + i * 4, at + 16 + i * 4);
      const n = 2 ** 15, u = tx + (cx + 0.5) / 256, v = ty + (cy + 0.5) / 256;
      const { x, z } = frame.toLocal(u / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * v / n))) / DEG, 0);
      if (x < map.left - MARGIN || x > right + MARGIN || z < map.top - MARGIN || z > bottom + MARGIN || x > map.left && x < right && z > map.top && z < bottom) continue;
      if (await isWet(u, v)) { wet++; continue; }
      const a = Math.floor(x / GAP), b = Math.floor(z / GAP);
      let isFree = true;
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) if (taken.get(`${a + p}/${b + q}`)?.some(([px, pz]) => Math.hypot(px - x, pz - z) < GAP)) isFree = false;
      if (!isFree) continue;
      taken.set(`${a}/${b}`, [...(taken.get(`${a}/${b}`) ?? []), [x, z]]);
      found.push([x, z, (light & 1 ? 10 : 7) + order / 255 * 3]); // 茂みの中は大きめ
    }
    at += 12 + count * 4;
  }
}
const bytes = Buffer.alloc(found.length * 5);
found.forEach(([x, z, tall], i) => { bytes.writeInt16LE(Math.round(x), i * 5); bytes.writeInt16LE(Math.round(z), i * 5 + 2); bytes.writeUInt8(Math.round(tall * 10), i * 5 + 4); });
await writeFile(new URL('far-trees.bin', folder), bytes);
console.log(`${found.length} 本、${Math.round(bytes.length / 1024)} KB（水の上の ${wet} 本を除いた）`);
