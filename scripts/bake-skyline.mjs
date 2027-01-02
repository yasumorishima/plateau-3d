// 街を歩く画面で飛ぶとき、タイルで読む範囲より先に見える「遠くの街」の箱の一覧 skyline.bin を作る
// node scripts/bake-skyline.mjs <街>/<場所>
// もとは PLATEAU の建物の簡単な形（LOD1）。建物ごとに、平面を囲むいちばん小さい四角を求め、面積が同じになるように縮める
// scene.json の skyline：near は近くではタイルで読む区、always は近くでも箱で描く区（タイルでは読まない）
// 中身（deflate で縮める）：はじめに Int32 で [左, 上, 横のマスの数, 縦のマスの数, near の数, always の数]、次にマスごとの数（near、always の順。Uint16）、
// 次に箱が 1 つ 6 バイト：マスの左上からの x と z（0.5 m ごと）・長い辺・短い辺（0.5 m ごと）・向き（180 度を 256 に分ける）・高さ（src/walk/skyline.js の readTall）。マスの中は、目立つものが先
import { readFile, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { createFrame } from '../src/frame.js';
import { CELL, writeTall } from '../src/walk/skyline.js';
import { createReader } from './readTiles.mjs';

const MARGIN = 1300, LEAST = 40, LONGEST = 127; // m。範囲の外へどこまで（outside.js と同じ）／m²。これより小さい建物は入れない／m。箱の辺の上限
const [city, place] = process.argv[2].split('/');
const folder = new URL(`../areas/${city}/walks/${place}/`, import.meta.url);
const json = async (name) => JSON.parse(await readFile(new URL(name, folder)));
const walk = await json('scene.json'), map = await json('map.json'), catalog = await json(`../../${walk.datasets_file}`);
const { bounds } = walk, lat = MARGIN / 110940, lon = MARGIN / (111320 * Math.cos(walk.origin.lat * Math.PI / 180));
const wide = { bounds: { west: bounds.west - lon, east: bounds.east + lon, south: bounds.south - lat, north: bounds.north + lat } };
const eachTriangle = createReader({ walk: wide, frame: createFrame(walk), datasetOf: (id) => catalog.datasets.find((d) => d.id === id) });
const left = map.left - MARGIN, top = map.top - MARGIN, columns = Math.ceil((map.width + MARGIN * 2) / CELL), rows = Math.ceil((map.height + MARGIN * 2) / CELL);

function hullOf(points) {
  const sorted = points.sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && (out.at(-1)[0] - out.at(-2)[0]) * (p[1] - out.at(-2)[1]) <= (out.at(-1)[1] - out.at(-2)[1]) * (p[0] - out.at(-2)[0])) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
// 平面を囲む、いちばん小さい四角
function boxOf(points) {
  const hull = hullOf(points);
  let best = { size: Infinity };
  hull.forEach(([x, z], i) => {
    const [nx, nz] = hull[(i + 1) % hull.length], long = Math.hypot(nx - x, nz - z);
    if (long < 0.3) return;
    const c = (nx - x) / long, s = (nz - z) / long, us = hull.map(([px, pz]) => px * c + pz * s), vs = hull.map(([px, pz]) => pz * c - px * s);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)], size = (u1 - u0) * (v1 - v0);
    if (size < best.size) best = { size, u: (u0 + u1) / 2, v: (v0 + v1) / 2, w: u1 - u0, d: v1 - v0, c, s };
  });
  return best;
}

async function readBoxes(ids) {
  const boxes = [];
  for (const id of ids) {
    const buildings = new Map();
    await eachTriangle(id, (a, b, c, table, batch) => {
      const key = table['gml:id']?.[batch] ?? table.attributes?.[batch]?.['gml:id'];
      if (!buildings.has(key)) buildings.set(key, { points: [], low: Infinity, high: -Infinity, area: 0 });
      const one = buildings.get(key);
      for (const p of [a, b, c]) { one.points.push([p.x, p.z]); one.low = Math.min(one.low, p.y); one.high = Math.max(one.high, p.y); }
      one.area += Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 4; // 屋根と底の 2 枚あるので、半分の半分
    });
    if (buildings.has(undefined)) throw new Error(`${id} に建物の名前がありません`);
    console.log(`模型に替えた建物：${buildings.has(walk.model?.building) ? 'あり（除く）' : 'なし'}`);
    for (const [key, { points, low, high, area }] of buildings) {
      if (area < LEAST || key === walk.model?.building) continue; // 模型に替えた建物は、遠くでも模型で描く
      const { size, u, v, w, d, c, s } = boxOf(points), shrink = Math.min(1, Math.sqrt(area / size)), parts = Math.ceil(w * shrink / LONGEST), slices = Math.ceil(d * shrink / LONGEST);
      if (!(size < Infinity)) continue;
      for (let i = 0; i < parts; i++) for (let k = 0; k < slices; k++) {
        const wide = w * shrink / parts, deep = d * shrink / slices, p = u + (i - (parts - 1) / 2) * wide, q = v + (k - (slices - 1) / 2) * deep;
        boxes.push({ x: p * c - q * s, z: p * s + q * c, wide, deep, turn: Math.atan2(s, c), tall: high - low, show: (high - low) * Math.sqrt(area) });
      }
    }
    console.log(`${id}：${buildings.size} 棟`);
  }
  return boxes;
}

const counts = new Uint16Array(columns * rows * 2), bytes = [], totals = [];
for (const [k, ids] of [walk.skyline.near, walk.skyline.always].entries()) {
  const cells = new Map();
  for (const box of await readBoxes(ids)) {
    const i = Math.floor((box.x - left) / CELL), j = Math.floor((box.z - top) / CELL);
    if (i < 0 || j < 0 || i >= columns || j >= rows) continue;
    const at = j * columns + i;
    if (!cells.has(at)) cells.set(at, []);
    cells.get(at).push({ ...box, x: box.x - left - i * CELL, z: box.z - top - j * CELL });
  }
  let total = 0;
  for (const [at, boxes] of [...cells].sort(([a], [b]) => a - b)) {
    counts[k * columns * rows + at] = boxes.length;
    total += boxes.length;
    for (const { x, z, wide, deep, turn, tall } of boxes.sort((a, b) => b.show - a.show)) {
      bytes.push(...[x * 2, z * 2, wide * 2, deep * 2].map((v) => Math.min(255, Math.round(v))), Math.round((turn / Math.PI + 2) * 256) & 255, writeTall(tall));
    }
  }
  totals.push(total);
}
const file = deflateSync(Buffer.concat([Buffer.from(new Int32Array([left, top, columns, rows, ...totals]).buffer), Buffer.from(counts.buffer), Buffer.from(bytes)]), { level: 9 });
await writeFile(new URL('skyline.bin', folder), file);
console.log(`箱 ${totals.join(' + ')} 個、${(file.length / 1024).toFixed(0)} KB`);
