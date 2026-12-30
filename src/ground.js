import {
  BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshLambertMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { decodePng } from './png.js';
import { createTrees, cullTrees } from './trees.js';
import { addWater, createWaterMask } from './water.js';
import { addStreetGlow } from './windows.js';

// 地面：地理院タイルの標高（5 m メッシュ）に航空写真を貼る。
const GSI = 'https://cyberjapandata.gsi.go.jp/xyz';
const DEM_ZOOM = 15;
const DEM_SIZE = 256;
const DEM_CELL = 4; // 1 マスのおよその大きさ m
const SEGMENTS = 64;
const RADIUS = 4; // 中心から何タイル先まで置くか（1 タイルは約 1 km）
const photoZoom = (ring) => (ring <= 1 ? 17 : ring === 2 ? 16 : 15);

const lonToX = (lon, z) => (lon + 180) / 360 * 2 ** z;
const latToY = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
const xToLon = (x, z) => x / 2 ** z * 360 - 180;
const yToLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;

async function load(url) {
  const res = await fetch(url);
  if (res.status === 404) return null; // 提供範囲の外（海など）
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

async function loadImage(url) {
  const res = await load(url);
  return res && createImageBitmap(await res.blob());
}

async function loadDem(x, y) {
  for (const layer of ['dem5a_png', 'dem5b_png']) {
    const res = await load(`${GSI}/${layer}/${DEM_ZOOM}/${x}/${y}.png`);
    if (!res) continue;
    const { data, channels: n } = await decodePng(await res.arrayBuffer());
    const heights = new Float32Array(DEM_SIZE * DEM_SIZE);
    const noValue = new Uint8Array(heights.length);
    for (let i = 0; i < heights.length; i++) {
      const v = data[i * n] * 65536 + data[i * n + 1] * 256 + data[i * n + 2];
      // 2^23 は「値なし」（ここでは水面）。海は 0 m、内陸の川や池は fillInland で岸の高さにする
      noValue[i] = v === 2 ** 23;
      heights[i] = noValue[i] ? 0 : (v < 2 ** 23 ? v : v - 2 ** 24) * 0.01;
    }
    if (fillInland(heights, noValue)) await fillMountain(heights, noValue, x, y);
    return { heights, isWater: (i) => noValue[i] === 1 };
  }
  return { heights: null, isWater: () => true };
}

// つながった「値なし」の周りがどこも高いとき（内陸の川や池）は、いちばん近い岸の高さで埋める。
// 0 m のままだと、街の中に深い穴ができる
const INLAND = 5; // m。岸の最低がこれより低い所は、海や海に近い川とみなして 0 m のままにする
// 岸の高低差が水面ではありえないほど大きい所は、山の中の測り残しなので陸に戻す（noValue を 2 にする）。
// 戻り値は、陸に戻した所があるか
const MOUNTAIN = { rise: 40, slope: 0.08 }; // 岸の高低差 m と、広がりに対する傾き（城の堀は 15 m ほど、谷川は傾きが小さい）
function fillInland(heights, noValue) {
  let mountain = false;
  const seen = new Uint8Array(heights.length);
  const neighbors = (i) => {
    const x = i % DEM_SIZE, list = [];
    if (x > 0) list.push(i - 1);
    if (x < DEM_SIZE - 1) list.push(i + 1);
    if (i >= DEM_SIZE) list.push(i - DEM_SIZE);
    if (i < heights.length - DEM_SIZE) list.push(i + DEM_SIZE);
    return list;
  };
  for (let start = 0; start < heights.length; start++) {
    if (!noValue[start] || seen[start]) continue;
    seen[start] = 1;
    const cells = [start];
    const bank = new Set();
    let lowest = Infinity, highest = -Infinity;
    for (let k = 0; k < cells.length; k++) {
      for (const n of neighbors(cells[k])) {
        if (!noValue[n]) {
          bank.add(n);
          lowest = Math.min(lowest, heights[n]);
          highest = Math.max(highest, heights[n]);
        } else if (!seen[n]) {
          seen[n] = 1;
          cells.push(n);
        }
      }
    }
    if (!bank.size || lowest < INLAND) continue;
    const rest = new Set(cells);
    const queue = [...bank];
    for (let k = 0; k < queue.length; k++) {
      for (const n of neighbors(queue[k])) {
        if (rest.delete(n)) {
          heights[n] = heights[queue[k]];
          queue.push(n);
        }
      }
    }
    const xs = extent(cells, (i) => i % DEM_SIZE), ys = extent(cells, (i) => Math.floor(i / DEM_SIZE));
    const rise = highest - lowest;
    if (rise > MOUNTAIN.rise && rise / (Math.max(xs, ys, 1) * DEM_CELL) > MOUNTAIN.slope) {
      for (const i of cells) noValue[i] = 2;
      mountain = true;
    }
  }
  return mountain;
}

function extent(cells, value) {
  let min = Infinity, max = -Infinity;
  for (const i of cells) {
    min = Math.min(min, value(i));
    max = Math.max(max, value(i));
  }
  return max - min;
}

// 山の中の測り残しを、欠けの無い 10 m メッシュの標高で埋める。取れなければ岸の高さのままにする
async function fillMountain(heights, noValue, x, y) {
  const res = await load(`${GSI}/dem_png/${DEM_ZOOM - 1}/${x >> 1}/${y >> 1}.png`).catch(() => null);
  if (!res) return;
  const { data, channels: n } = await decodePng(await res.arrayBuffer());
  const half = DEM_SIZE / 2;
  for (let i = 0; i < heights.length; i++) {
    if (noValue[i] !== 2) continue;
    const cx = (x & 1) * half + ((i % DEM_SIZE) >> 1), cy = (y & 1) * half + (Math.floor(i / DEM_SIZE) >> 1);
    const k = (cy * DEM_SIZE + cx) * n;
    const v = data[k] * 65536 + data[k + 1] * 256 + data[k + 2];
    if (v < 2 ** 23) heights[i] = v * 0.01;
  }
}

async function loadPhoto(x, y, zoom) {
  const n = 2 ** (zoom - DEM_ZOOM);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n * 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#3d5a68';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const jobs = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      jobs.push(loadImage(`${GSI}/seamlessphoto/${zoom}/${x * n + i}/${y * n + j}.jpg`)
        .then((image) => image && ctx.drawImage(image, i * 256, j * 256)));
    }
  }
  const failed = (await Promise.allSettled(jobs)).filter((r) => r.status === 'rejected');
  failed.forEach((r) => console.warn(r.reason));
  return { canvas, failed: failed.length };
}

function buildGeometry(x, y, heightAt, toLocal) {
  const n = SEGMENTS + 1;
  const position = new Float32Array(n * n * 3);
  const uv = new Float32Array(n * n * 2);
  const index = [];
  const p = new Vector3();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const u = i / SEGMENTS, v = j / SEGMENTS, k = j * n + i;
      toLocal(xToLon(x + u, DEM_ZOOM), yToLat(y + v, DEM_ZOOM), heightAt(x + u, y + v), p);
      p.toArray(position, k * 3);
      uv[k * 2] = u;
      uv[k * 2 + 1] = 1 - v;
      if (i < SEGMENTS && j < SEGMENTS) index.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// 戻り値の failed は、読み込みに失敗したタイルの数（提供範囲の外は数えない）
export async function createGround({ origin, ground_balance: balance = [1, 1, 1] }, toLocal, { anisotropy, waterUniforms, nightUniforms, trees }) {
  const cx = Math.floor(lonToX(origin.lon, DEM_ZOOM));
  const cy = Math.floor(latToY(origin.lat, DEM_ZOOM));
  const tiles = [];
  for (let dy = -RADIUS; dy <= RADIUS; dy++) {
    for (let dx = -RADIUS; dx <= RADIUS; dx++) {
      tiles.push({ x: cx + dx, y: cy + dy, ring: Math.max(Math.abs(dx), Math.abs(dy)) });
    }
  }
  tiles.sort((a, b) => a.ring - b.ring);

  let failed = 0;
  const dem = new Map();
  await Promise.all(tiles.map(async ({ x, y }) => {
    try {
      dem.set(`${x}/${y}`, await loadDem(x, y));
    } catch (error) {
      console.warn(error);
      failed++;
    }
  }));

  // 隣のタイルと同じ値を使い、継ぎ目にすき間が出ないようにする
  const heightAt = (tx, ty) => {
    const x = Math.floor(tx), y = Math.floor(ty);
    const heights = dem.get(`${x}/${y}`)?.heights;
    if (!heights) return 0;
    return heights[Math.floor((ty - y) * DEM_SIZE) * DEM_SIZE + Math.floor((tx - x) * DEM_SIZE)];
  };

  const group = new Group();
  await Promise.all(tiles.map(async ({ x, y, ring }) => {
    const photo = await loadPhoto(x, y, photoZoom(ring));
    failed += photo.failed;
    const map = new CanvasTexture(photo.canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = anisotropy;
    const material = new MeshLambertMaterial({ map });
    material.color.setRGB(...balance.map((gain) => gain ** 2.2)); // 写真の値への倍率を、計算に使う明るさへの倍率に直す
    material.onBeforeCompile = (shader) => addStreetGlow(shader, nightUniforms);
    const isWater = dem.get(`${x}/${y}`)?.isWater;
    const waterMask = isWater && createWaterMask(isWater, DEM_SIZE);
    if (waterMask) addWater(material, waterMask, waterUniforms);
    const mesh = new Mesh(buildGeometry(x, y, heightAt, toLocal), material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }));

  let planted;
  if (trees) {
    try {
      const place = (x, y, u, v) => {
        const cell = Math.floor(v * DEM_SIZE) * DEM_SIZE + Math.floor(u * DEM_SIZE);
        if (dem.get(`${x}/${y}`)?.isWater(cell) ?? true) return null;
        return toLocal(xToLon(x + u, DEM_ZOOM), yToLat(y + v, DEM_ZOOM), heightAt(x + u, y + v));
      };
      const castsShadow = (x, y) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) <= 1;
      const res = await load(trees.url);
      if (res) {
        planted = createTrees(await res.arrayBuffer(), place, { density: trees.density, castsShadow });
        group.add(planted);
      }
    } catch (error) {
      console.warn(error);
      failed++;
    }
  }
  return { group, failed, cull: (camera) => planted && cullTrees(planted, camera) };
}
