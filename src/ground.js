import {
  BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshLambertMaterial, SRGBColorSpace, Vector3,
} from 'three';

// 地面：地理院タイルの標高（5 m メッシュ）に航空写真を貼る。
const GSI = 'https://cyberjapandata.gsi.go.jp/xyz';
const DEM_ZOOM = 15;
const DEM_SIZE = 256;
const SEGMENTS = 64;
const RADIUS = 4; // 中心から何タイル先まで置くか（1 タイルは約 1 km）
const WATER = [36, 84, 112, 205]; // 水面に重ねる色と濃さ。写真の継ぎ目や波の写り方の差をならす
const photoZoom = (ring) => (ring <= 1 ? 17 : ring === 2 ? 16 : 15);

const lonToX = (lon, z) => (lon + 180) / 360 * 2 ** z;
const latToY = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
const xToLon = (x, z) => x / 2 ** z * 360 - 180;
const yToLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;

async function loadImage(url, options) {
  const res = await fetch(url);
  if (res.status === 404) return null; // 提供範囲の外（海など）
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return createImageBitmap(await res.blob(), options);
}

// 標高の「値なし」の所（海・川・運河）を塗った絵。陸は透明
function paintWater(isWater) {
  const canvas = new OffscreenCanvas(DEM_SIZE, DEM_SIZE);
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(DEM_SIZE, DEM_SIZE);
  for (let i = 0; i < DEM_SIZE * DEM_SIZE; i++) {
    // 透明な所も同じ色にして、拡大したときのふちが黒ずまないようにする
    image.data.set(WATER, i * 4);
    if (!isWater(i)) image.data[i * 4 + 3] = 0;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

async function loadDem(x, y) {
  for (const layer of ['dem5a_png', 'dem5b_png']) {
    const image = await loadImage(`${GSI}/${layer}/${DEM_ZOOM}/${x}/${y}.png`, { colorSpaceConversion: 'none' });
    if (!image) continue;
    const ctx = new OffscreenCanvas(DEM_SIZE, DEM_SIZE).getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, DEM_SIZE, DEM_SIZE);
    const heights = new Float32Array(DEM_SIZE * DEM_SIZE);
    const noValue = new Uint8Array(heights.length);
    for (let i = 0; i < heights.length; i++) {
      const v = data[i * 4] * 65536 + data[i * 4 + 1] * 256 + data[i * 4 + 2];
      // 2^23 は「値なし」（ここでは水面）。0 m として扱う
      noValue[i] = v === 2 ** 23;
      heights[i] = noValue[i] ? 0 : (v < 2 ** 23 ? v : v - 2 ** 24) * 0.01;
    }
    return { heights, water: paintWater((i) => noValue[i]) };
  }
  return { heights: null, water: paintWater(() => true) };
}

async function loadPhoto(x, y, zoom, water) {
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
  if (water) ctx.drawImage(water, 0, 0, canvas.width, canvas.height);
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
export async function createGround({ origin }, toLocal, { anisotropy }) {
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
    const photo = await loadPhoto(x, y, photoZoom(ring), dem.get(`${x}/${y}`)?.water);
    failed += photo.failed;
    const map = new CanvasTexture(photo.canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = anisotropy;
    const mesh = new Mesh(buildGeometry(x, y, heightAt, toLocal), new MeshLambertMaterial({ map }));
    mesh.receiveShadow = true;
    group.add(mesh);
  }));
  return { group, failed };
}
