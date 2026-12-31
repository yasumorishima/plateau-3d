// 続いた坂（20 m で 1 m 以上変わる所）を、国土地理院の 1 m ごとの標高と、地面の高さの表から取り出す。街を歩く画面の「坂の少ない道」で避ける。
//   node scripts/bake-slopes.mjs yokohama/kannai
// 入力：同じフォルダの scene.json と、ground.png・map.json（bake-walk.mjs が作る）
// 細かい道路（LOD3）の上と、1 m ごとの標高が無い所は、ground.png の高さを使う
// 出力：areas/<街>/walks/<場所>/slopes.json：坂のマスの並び。[前の坂の終わりからの間, 続くマスの数, …]
import { readFile, writeFile } from 'node:fs/promises';
import { decodePng } from '../src/png.js';
import { BLOCKED, KIND } from '../src/walk/kinds.js';
import { DEG, get, pool } from './readTiles.mjs';

const AROUND = 3; // マス。縁石や小さなでこぼこを坂と数えないよう、まわりの真ん中の値にならす
const RISE = 1; // m
const HALVES = [[10, 0], [0, 10], [7, 7], [7, -7]]; // 坂の長さの半分（約 10 m）。4 つの向きを見る
const [city, place] = process.argv[2].split('/');
const folder = new URL(`../areas/${city}/walks/${place}/`, import.meta.url);
const json = async (name) => JSON.parse(await readFile(new URL(name, folder), 'utf8'));
const { width, height } = await json('map.json'), { west, south, east, north } = (await json('scene.json')).bounds, count = width * height;
const file = await readFile(new URL('ground.png', folder)), { data } = await decodePng(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const isWalkable = (cell) => { const kind = data[cell * 3 + 2]; return !(kind & BLOCKED) && ![KIND.water, KIND.motorway, KIND.rail].includes(kind); };
const heights = Float32Array.from({ length: count }, (_, cell) => (data[cell * 3] * 256 + data[cell * 3 + 1]) / 100 - 30);
// 1 m ごとの標高（dem1a_png）。1 点は約 1 m なので、いちばん近い点をそのまま使う
const ZOOM = 17, FINE_ROAD = [KIND.road, KIND.sidewalk, KIND.planting];
const pixelX = (lon) => (lon + 180) / 360 * 2 ** ZOOM * 256, pixelY = (lat) => (1 - Math.asinh(Math.tan(lat * DEG)) / Math.PI) / 2 * 2 ** ZOOM * 256;
const names = [], tiles = new Map();
for (let y = Math.floor(pixelY(north) / 256); y <= Math.floor(pixelY(south) / 256); y++) for (let x = Math.floor(pixelX(west) / 256); x <= Math.floor(pixelX(east) / 256); x++) names.push(`${x}/${y}`);
await pool(names, 6, async (name) => {
  const tile = await get(`https://cyberjapandata.gsi.go.jp/xyz/dem1a_png/${ZOOM}/${name}.png`, true);
  if (tile) tiles.set(name, await decodePng(tile));
});
let known = 0;
for (let cell = 0; cell < count; cell++) {
  if (FINE_ROAD.includes(data[cell * 3 + 2])) continue;
  const x = Math.floor(pixelX(west + (cell % width + 0.5) / width * (east - west))), y = Math.floor(pixelY(north - (Math.floor(cell / width) + 0.5) / height * (north - south)));
  const tile = tiles.get(`${x >> 8}/${y >> 8}`);
  if (!tile) continue;
  const at = ((y & 255) * 256 + (x & 255)) * tile.channels, value = tile.data[at] * 65536 + tile.data[at + 1] * 256 + tile.data[at + 2];
  if (value === 2 ** 23) continue; // 値なし
  heights[cell] = (value < 2 ** 23 ? value : value - 2 ** 24) * 0.01;
  known++;
}
const smooth = new Float32Array(count).fill(NaN);
for (let row = AROUND; row < height - AROUND; row++) for (let column = AROUND; column < width - AROUND; column++) {
  const cell = row * width + column;
  if (!isWalkable(cell)) continue;
  const values = [];
  for (let b = -AROUND; b <= AROUND; b++) for (let a = -AROUND; a <= AROUND; a++) if (isWalkable(cell + b * width + a)) values.push(heights[cell + b * width + a]);
  smooth[cell] = values.sort((a, b) => a - b)[values.length >> 1];
}
const runs = [];
let slopes = 0, end = 0;
for (let cell = 0; cell < count; cell++) {
  const column = cell % width;
  if (Number.isNaN(smooth[cell])) continue;
  // 歩けない所や表の外は NaN・undefined になり、坂に数えない。左右の端をまたいで比べることもしない
  if (!HALVES.some(([a, b]) => column >= a && column + a < width && Math.abs(smooth[cell + b * width + a] - smooth[cell - b * width - a]) >= RISE)) continue;
  slopes++;
  if (runs.length && cell === end) runs[runs.length - 1]++;
  else runs.push(cell - end, 1);
  end = cell + 1;
}
await writeFile(new URL('slopes.json', folder), `${JSON.stringify(runs)}\n`);
console.log(`続いた坂のマス ${slopes}、1 m ごとの標高を使ったマス ${(known / count * 100).toFixed(0)}%`);
