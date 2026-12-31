// 歩道と車道の境目のうち、5 cm 以上の段差がある所を、PLATEAU の細かい道路（LOD3）から表にする。街を歩く画面の道すじで避ける。
//   node scripts/bake-curbs.mjs yokohama/kannai
// 出力：areas/<街>/walks/<場所>/curbs.json：段差のある 1 m のマスの番号。小さい順に、前の番号との差で並べる
//
// 歩道と車道を 25 cm のマスに塗り、隣り合う所の高さの差を測る。細かい道路の無い所は分からない
import { readFile, writeFile } from 'node:fs/promises';
import { createFrame } from '../src/frame.js';
import { createReader } from './readTiles.mjs';

const FINE = 4; // 1 m を分ける数
const CURB = 0.05; // m。高さの差は 2 cm 未満と 10〜20 cm に分かれるので、その間で切る
const NONE = -Infinity;
const [city, place] = process.argv[2].split('/');
const root = new URL('../', import.meta.url), folder = new URL(`areas/${city}/walks/${place}/`, root);
const json = async (url) => JSON.parse(await readFile(url, 'utf8'));
const walk = await json(new URL('scene.json', folder)), map = await json(new URL('map.json', folder)), catalog = await json(new URL(`areas/${city}/${walk.datasets_file}`, root));
const eachTriangle = createReader({ walk, frame: createFrame(walk), datasetOf: (id) => catalog.datasets.find((dataset) => dataset.id === id) });
const wide = map.width * FINE, tall = map.height * FINE;
const sidewalk = new Float32Array(wide * tall).fill(NONE), roadway = new Float32Array(wide * tall).fill(NONE);
const layers = { 歩道部: sidewalk, 車線: roadway, 車道部: roadway, 車道交差部: roadway };
await eachTriangle(walk.roads.fine, (a, b, c, table, batch) => {
  const layer = layers[table['tran:function']?.[batch]];
  const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
  if (!layer || Math.abs(area) < 1e-6) return;
  const first = (origin, ...values) => Math.max(0, Math.ceil((Math.min(...values) - origin) * FINE - 0.5));
  const last = (origin, end, ...values) => Math.min(end - 1, Math.floor((Math.max(...values) - origin) * FINE - 0.5));
  for (let row = first(map.top, a.z, b.z, c.z); row <= last(map.top, tall, a.z, b.z, c.z); row++) for (let column = first(map.left, a.x, b.x, c.x); column <= last(map.left, wide, a.x, b.x, c.x); column++) {
    const x = map.left + (column + 0.5) / FINE - a.x, z = map.top + (row + 0.5) / FINE - a.z;
    const v = (x * (c.z - a.z) - (c.x - a.x) * z) / area, w = ((b.x - a.x) * z - x * (b.z - a.z)) / area;
    if (v < 0 || w < 0 || v + w > 1) continue;
    const at = row * wide + column;
    layer[at] = Math.max(layer[at], a.y + v * (b.y - a.y) + w * (c.y - a.y));
  }
});
const curbs = new Set();
let edges = 0;
for (let row = 2; row < tall - 2; row++) for (let column = 2; column < wide - 2; column++) {
  const at = row * wide + column;
  if (sidewalk[at] === NONE) continue;
  const next = [1, -1, wide, -wide, 2, -2, 2 * wide, -2 * wide].map((step) => at + step).find((other) => roadway[other] !== NONE && sidewalk[other] === NONE);
  if (next === undefined) continue;
  edges++;
  if (Math.abs(sidewalk[at] - roadway[next]) >= CURB) curbs.add(Math.floor(row / FINE) * map.width + Math.floor(column / FINE));
}
const cells = [...curbs].sort((a, b) => a - b);
await writeFile(new URL('curbs.json', folder), `${JSON.stringify(cells.map((cell, i) => cell - (cells[i - 1] ?? 0)))}\n`);
console.log(`歩道と車道の境目 ${edges} 点、${CURB * 100} cm 以上の段差があるマス ${cells.length}`);
