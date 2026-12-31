// 続いた坂（20 m で 1 m 以上変わる所）を、地面の高さの表から取り出す。街を歩く画面の「坂の少ない道」で避ける。
//   node scripts/bake-slopes.mjs yokohama/kannai
// 入力：同じフォルダの ground.png・map.json（bake-walk.mjs が作る）
// 出力：areas/<街>/walks/<場所>/slopes.json：坂のマスの並び。[前の坂の終わりからの間, 続くマスの数, …]
import { readFile, writeFile } from 'node:fs/promises';
import { decodePng } from '../src/png.js';
import { BLOCKED, KIND } from '../src/walk/kinds.js';

const AROUND = 3; // マス。縁石や小さなでこぼこを坂と数えないよう、まわりの真ん中の値にならす
const RISE = 1; // m
const HALVES = [[10, 0], [0, 10], [7, 7], [7, -7]]; // 坂の長さの半分（約 10 m）。4 つの向きを見る
const [city, place] = process.argv[2].split('/');
const folder = new URL(`../areas/${city}/walks/${place}/`, import.meta.url);
const { width, height } = JSON.parse(await readFile(new URL('map.json', folder), 'utf8')), count = width * height;
const file = await readFile(new URL('ground.png', folder)), { data } = await decodePng(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const isWalkable = (cell) => { const kind = data[cell * 3 + 2]; return !(kind & BLOCKED) && ![KIND.water, KIND.motorway, KIND.rail].includes(kind); };
const heightAt = (cell) => (data[cell * 3] * 256 + data[cell * 3 + 1]) / 100 - 30;
const smooth = new Float32Array(count).fill(NaN);
for (let row = AROUND; row < height - AROUND; row++) for (let column = AROUND; column < width - AROUND; column++) {
  const cell = row * width + column;
  if (!isWalkable(cell)) continue;
  const values = [];
  for (let b = -AROUND; b <= AROUND; b++) for (let a = -AROUND; a <= AROUND; a++) if (isWalkable(cell + b * width + a)) values.push(heightAt(cell + b * width + a));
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
console.log(`続いた坂のマス ${slopes}`);
