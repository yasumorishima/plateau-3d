// 航空写真（地理院タイル）の、木らしい暗い緑の所を探し、木を置く位置のファイルを作る。
// 使い方：CHROME_PATH=... node scripts/plant-trees.mjs yokohama/minatomirai
// 画面の中で写真の画素を読むと、値を変えるブラウザ（Brave など）で結果が変わるので、先に作っておく。
//
// 形式：タイルごとに Uint32 の x・y・本数、続けて 1 本 4 バイト
//   横のマス・縦のマス（1 タイルを 256 に分けた番号）・間引く順番（小さいほど残す）・明るさ（いちばん下の桁は茂みの中か）
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const id = process.argv[2] ?? 'yokohama/minatomirai';
const [area, name] = id.split('/');
const { origin, no_trees: noTrees = [], ground_balance: balance = [1, 1, 1] } = JSON.parse(await readFile(`areas/${area}/scenes/${name}.json`, 'utf8'));

const ZOOM = 15;
const PHOTO_ZOOM = 17;
const RADIUS = 2; // 中心から何タイル先まで置くか（1 タイルは約 1 km）
// no_trees は、緑でも木を置かない所（人工芝のグラウンドなど）。中心の経度・緯度と半径 m
const MAX_DENSITY = 0.55; // これより後の順番の木は、ファイルに入れない
const tileX = (lon) => (lon + 180) / 360 * 2 ** ZOOM;
const tileY = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** ZOOM;
const cx = Math.floor(tileX(origin.lon));
const cy = Math.floor(tileY(origin.lat));

const tileMeters = 40075017 * Math.cos(origin.lat * Math.PI / 180) / 2 ** ZOOM;
const isExcluded = (x, y) => noTrees.some(({ center: [lon, lat], radius }) =>
  Math.hypot(x - tileX(lon), y - tileY(lat)) * tileMeters < radius);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage();
await page.goto('https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/15/29099/12912.jpg'); // 同じ配信元のページで画素を読む

const chunks = [];
let total = 0;
for (let dy = -RADIUS; dy <= RADIUS; dy++) {
  for (let dx = -RADIUS; dx <= RADIUS; dx++) {
    const x = cx + dx, y = cy + dy, far = Math.max(Math.abs(dx), Math.abs(dy)) > 1;
    const found = await page.evaluate(async ({ x, y, far, n, zoom, maxDensity, balance }) => {
      const CELLS = 256;
      const canvas = new OffscreenCanvas(CELLS, CELLS);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingQuality = 'high';
      const size = CELLS / n;
      await Promise.all(Array.from({ length: n * n }, async (_, k) => {
        const i = k % n, j = Math.floor(k / n);
        const res = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/${zoom}/${x * n + i}/${y * n + j}.jpg`);
        if (res.status === 404) return; // 提供範囲の外（海など）
        if (!res.ok) throw new Error(`${res.status} ${res.url}`);
        ctx.drawImage(await createImageBitmap(await res.blob()), i * size, j * size, size, size);
      }));
      const { data } = ctx.getImageData(0, 0, CELLS, CELLS);
      for (let i = 0; i < data.length; i++) if (i % 4 < 3) data[i] *= balance[i % 4]; // 写真の色の偏りを直す
      const light = (i) => data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
      const leafy = (cx, cy) => {
        if (cx < 0 || cy < 0 || cx >= CELLS || cy >= CELLS) return false;
        const i = (cy * CELLS + cx) * 4;
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (light(i) < 28) return false;
        // はっきりした緑か、くすんだ緑でも暗い所（芝生は明るいので入らない）
        return (g > r * 1.05 && g > b * 1.04 && light(i) < 118) || (g > r * 1.02 && g > b * 1.02 && light(i) < 100);
      };
      // 場所ごとに決まった乱数（作り直しても同じ所に木が立つ）
      const random = (a, b) => {
        const v = Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43758.5453;
        return v - Math.floor(v);
      };
      const out = [];
      for (let j = 0; j < CELLS; j++) {
        for (let i = 0; i < CELLS; i++) {
          if (!leafy(i, j)) continue;
          // 小さな緑は、屋根や車の色のことが多いので置かない。遠い所ではさらに絞る
          const around = leafy(i + 1, j) + leafy(i, j + 1) + leafy(i - 1, j) + leafy(i, j - 1);
          if (around < (far ? 3 : 2)) continue;
          // 茂みの中は、本数を減らして 1 本を大きくする
          const inside = around === 4;
          const order = random(i, j) / ((inside ? 0.35 : 1) * (far ? 0.4 : 1));
          if (order > maxDensity) continue;
          out.push(i, j, Math.round(order * 255), (light((j * CELLS + i) * 4) & 254) | (inside ? 1 : 0));
        }
      }
      return out;
    }, { x, y, far, n: 2 ** (PHOTO_ZOOM - ZOOM), zoom: PHOTO_ZOOM, maxDensity: MAX_DENSITY, balance });
    const bytes = [];
    for (let i = 0; i < found.length; i += 4) {
      if (!isExcluded(x + (found[i] + 0.5) / 256, y + (found[i + 1] + 0.5) / 256)) bytes.push(...found.slice(i, i + 4));
    }
    if (!bytes.length) continue;
    chunks.push(Buffer.from(Uint32Array.of(x, y, bytes.length / 4).buffer), Buffer.from(bytes));
    total += bytes.length / 4;
  }
}
await browser.close();

await mkdir(`areas/${area}/trees`, { recursive: true });
const file = Buffer.concat(chunks);
await writeFile(`areas/${area}/trees/${name}.bin`, file);
console.log(`${total} 本、${Math.round(file.length / 1024)} KB`);
