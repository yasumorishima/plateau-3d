// 街を歩く画面（walk.html）で使う表を作る（1 か所 1 分ほど）。
// 使い方：node scripts/bake-walk.mjs yokohama/kannai
// 読むもの：areas/<街>/walks/<場所>/scene.json（範囲と使うデータ）と、PLATEAU・地理院の配信データ。
// 書くもの：同じフォルダの ground.png・water.png・land.png・map.json
//   ground：R・G＝地面の高さ（(R×256＋G)÷100−30 m）、B＝種類（下の KIND。建物のある所は BLOCKED を足す）
//   water：R・G・B＝water に書いた順の、想定される水の深さ（値÷25 m。0 は水が来ない）
//   land：R＝元の地形、G＝人が手を加えた地形（番号は src/walk/land.js の LANDS の順。0 は無し）、B＝その道（道沿いの敷地なら、面した道）の幅の区分（src/walk/width.js の番号。0 は道から離れた所）に、建物に近い所なら NEAR_WALL、水の上を渡る道なら OVER_WATER を足したもの
//   map：車の走る道の線、避難場所、スタンプの場所、街路樹と街灯（どれも画面の座標 x=東・z=南 m）
// どれも 1 マス 1 m。左上が北西の角。
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { Matrix4, Vector3 } from 'three';
import { createFrame } from '../src/frame.js';
import { decodePng } from '../src/png.js';
import { BLOCKED, KIND } from '../src/walk/kinds.js';
import { LANDS } from '../src/walk/land.js';
import { NEAR_WALL, OVER_WATER, WIDTHS } from '../src/walk/width.js';

const id = process.argv[2];
const [city, place] = id.split('/');
const root = new URL('../', import.meta.url);
const folder = new URL(`areas/${city}/walks/${place}/`, root);
const json = async (url) => JSON.parse(await readFile(url, 'utf8'));
const walk = await json(new URL('scene.json', folder));
const catalog = await json(new URL(`areas/${city}/${walk.datasets_file}`, root));
const datasetOf = (dataset) => catalog.datasets.find((d) => d.id === dataset);
const GSI = 'https://cyberjapandata.gsi.go.jp/xyz';

const frame = createFrame(walk);
const { west, south, east, north } = walk.bounds;
const corner = frame.toLocal(west, north, 0), opposite = frame.toLocal(east, south, 0);
const left = Math.round(corner.x), top = Math.round(corner.z);
const width = Math.round(opposite.x) - left, height = Math.round(opposite.z) - top;
const cells = width * height;

async function get(url, optional) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url);
      if (optional && res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.arrayBuffer();
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
    }
  }
}
async function pool(items, count, job) {
  const rest = [...items];
  await Promise.all(Array.from({ length: count }, async () => { while (rest.length) await job(rest.shift()); }));
}

// ---- 3D Tiles を三角形にほどく
const dracoSource = await readFile(new URL('node_modules/three/examples/jsm/libs/draco/draco_decoder.js', root), 'utf8');
const { draco } = await new Promise((resolve) => {
  const create = new Function('require', '__dirname', `${dracoSource};return DracoDecoderModule;`)(createRequire(import.meta.url), '');
  create({ onModuleLoaded: (module) => resolve({ draco: module }) });
});

function decodeDraco(bytes, ids) {
  const buffer = new draco.DecoderBuffer(), decoder = new draco.Decoder(), mesh = new draco.Mesh();
  buffer.Init(new Int8Array(bytes), bytes.length);
  if (!decoder.DecodeBufferToMesh(buffer, mesh).ok()) throw new Error('Draco を読めません');
  const read = (attribute) => {
    const values = new draco.DracoFloat32Array();
    decoder.GetAttributeFloatForAllPoints(mesh, decoder.GetAttributeByUniqueId(mesh, attribute), values);
    const array = Float32Array.from({ length: values.size() }, (_, i) => values.GetValue(i));
    draco.destroy(values);
    return array;
  };
  const face = new draco.DracoInt32Array(), index = new Uint32Array(mesh.num_faces() * 3);
  for (let i = 0; i < mesh.num_faces(); i++) {
    decoder.GetFaceFromMesh(mesh, i, face);
    for (let k = 0; k < 3; k++) index[i * 3 + k] = face.GetValue(k);
  }
  const result = { index, position: read(ids.POSITION), batch: '_BATCHID' in ids ? read(ids._BATCHID) : null };
  for (const object of [face, mesh, decoder, buffer]) draco.destroy(object);
  return result;
}

const DEG = Math.PI / 180;
const touches = ({ region }) => region[0] < east * DEG && region[2] > west * DEG && region[1] < north * DEG && region[3] > south * DEG;

// 範囲にかかる、いちばん細かいタイルの三角形ごとに visit(a, b, c, 属性) を呼ぶ。a・b・c は画面の座標
async function eachTriangle(dataset, visit) {
  const { url } = datasetOf(dataset);
  const leaves = [];
  const walkTile = (tile) => {
    if (!touches(tile.boundingVolume)) return;
    if (tile.children?.length) tile.children.forEach(walkTile);
    else if (tile.content) leaves.push(new URL(tile.content.uri ?? tile.content.url, url).href);
  };
  walkTile(JSON.parse(Buffer.from(await get(url)).toString()).root);
  await pool(leaves, 12, async (leaf) => {
    const file = Buffer.from(await get(leaf));
    const [featureJson, featureBin, batchJson, batchBin] = [12, 16, 20, 24].map((at) => file.readUInt32LE(at));
    const batchAt = 28 + featureJson + featureBin;
    const table = batchJson ? JSON.parse(file.toString('utf8', batchAt, batchAt + batchJson)) : {};
    const glb = file.subarray(batchAt + batchJson + batchBin);
    const jsonLength = glb.readUInt32LE(12);
    const gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength));
    const bin = glb.subarray(28 + jsonLength);
    const feature = featureJson ? JSON.parse(file.toString('utf8', 28, 28 + featureJson)) : {};
    const center = gltf.extensions?.CESIUM_RTC?.center ?? feature.RTC_CENTER ?? [0, 0, 0];
    const base = new Matrix4().makeTranslation(...center).multiply(new Matrix4().makeRotationX(Math.PI / 2)).premultiply(frame.ecefToLocal);
    const visitNode = (index, parent) => {
      const node = gltf.nodes[index];
      const matrix = parent.clone();
      if (node.matrix) matrix.multiply(new Matrix4().fromArray(node.matrix));
      else if (node.translation) matrix.multiply(new Matrix4().makeTranslation(...node.translation));
      for (const primitive of node.mesh === undefined ? [] : gltf.meshes[node.mesh].primitives) {
        const compressed = primitive.extensions.KHR_draco_mesh_compression;
        const { byteOffset = 0, byteLength } = gltf.bufferViews[compressed.bufferView];
        const { index: order, position, batch } = decodeDraco(bin.subarray(byteOffset, byteOffset + byteLength), compressed.attributes);
        const points = Array.from({ length: position.length / 3 }, (_, i) => new Vector3().fromArray(position, i * 3).applyMatrix4(matrix));
        for (let i = 0; i < order.length; i += 3) {
          visit(points[order[i]], points[order[i + 1]], points[order[i + 2]], table, batch ? batch[order[i]] : 0);
        }
      }
      node.children?.forEach((child) => visitNode(child, matrix));
    };
    gltf.scenes[gltf.scene ?? 0].nodes.forEach((node) => visitNode(node, base));
  });
}

// 上から見て三角形にかかるマスごとに set(マスの番号, 高さ) を呼ぶ
function paint(a, b, c, set) {
  const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
  if (Math.abs(area) < 1e-6) return;
  const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x) - left - 0.5)), x1 = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x) - left - 0.5));
  const z0 = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z) - top - 0.5)), z1 = Math.min(height - 1, Math.floor(Math.max(a.z, b.z, c.z) - top - 0.5));
  for (let j = z0; j <= z1; j++) {
    for (let i = x0; i <= x1; i++) {
      const x = left + i + 0.5, z = top + j + 0.5;
      const v = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area;
      const w = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      set(j * width + i, a.y + v * (b.y - a.y) + w * (c.y - a.y));
    }
  }
}

// ---- 地面の高さ（地理院の標高。5 m ごとの値をなめらかにつなぐ）
const lonOf = (x) => west + (x + 0.5) / width * (east - west);
const latOf = (z) => north - (z + 0.5) / height * (north - south);
const tileX = (lon, zoom) => (lon + 180) / 360 * 2 ** zoom;
const tileY = (lat, zoom) => (1 - Math.asinh(Math.tan(lat * DEG)) / Math.PI) / 2 * 2 ** zoom;
function tilesAt(zoom) {
  const list = [];
  for (let y = Math.floor(tileY(north, zoom)); y <= Math.floor(tileY(south, zoom)); y++) {
    for (let x = Math.floor(tileX(west, zoom)); x <= Math.floor(tileX(east, zoom)); x++) list.push([x, y]);
  }
  return list;
}

const ground = new Float32Array(cells);
const kind = new Uint8Array(cells).fill(KIND.land);
{
  const tiles = new Map();
  await Promise.all(tilesAt(15).map(async ([x, y]) => {
    const file = await get(`${GSI}/dem5a_png/15/${x}/${y}.png`, true);
    if (file) tiles.set(`${x}/${y}`, await decodePng(file));
  }));
  const sample = (x, y) => { // 値なし（水面）は null
    const tile = tiles.get(`${x >> 8}/${y >> 8}`);
    if (!tile) return null;
    const at = ((y & 255) * 256 + (x & 255)) * tile.channels;
    const value = tile.data[at] * 65536 + tile.data[at + 1] * 256 + tile.data[at + 2];
    return value === 2 ** 23 ? null : (value < 2 ** 23 ? value : value - 2 ** 24) * 0.01;
  };
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const x = tileX(lonOf(i), 15) * 256 - 0.5, y = tileY(latOf(j), 15) * 256 - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y);
      let sum = 0, weight = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const value = sample(x0 + dx, y0 + dy);
        const w = (dx ? x - x0 : 1 - x + x0) * (dy ? y - y0 : 1 - y + y0);
        if (value !== null) { sum += value * w; weight += w; }
      }
      const cell = j * width + i;
      if (weight < 0.5) kind[cell] = KIND.water;
      else ground[cell] = sum / weight;
    }
  }
}

const wet = Uint8Array.from(kind, (value) => (value === KIND.water ? 1 : 0)); // 道路を塗る前に、水だった所

// ---- 道路：まず全域の粗い形、その上に車道・歩道まで分かれた細かい形
{
  const { url } = datasetOf(walk.roads.coarse);
  const ZOOM = 16;
  await Promise.all(tilesAt(ZOOM).map(async ([x, y]) => {
    const file = await get(url.replace('{z}', ZOOM).replace('{x}', x).replace('{y}', y), true);
    if (!file) return;
    for (const layer of Object.values(new VectorTile(new Pbf(new Uint8Array(file))).layers)) {
      for (let i = 0; i < layer.length; i++) {
        const feature = layer.feature(i);
        if (feature.type !== 3) continue;
        const rings = feature.loadGeometry().map((ring) => ring.map((p) => {
          const lon = (x + p.x / layer.extent) / 2 ** ZOOM * 360 - 180;
          const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + p.y / layer.extent) / 2 ** ZOOM))) / DEG;
          return frame.toLocal(lon, lat, 0);
        }));
        fill(rings, (cell) => { if (kind[cell] === KIND.land) kind[cell] = KIND.street; });
      }
    }
  }));
}
// 多角形（穴も含む）の内側のマスごとに set を呼ぶ
function fill(rings, set) {
  const edges = rings.flatMap((ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]])).filter(([a, b]) => a.z !== b.z);
  const zs = edges.flatMap(([a, b]) => [a.z, b.z]);
  let low = Infinity, high = -Infinity;
  for (const z of zs) { low = Math.min(low, z); high = Math.max(high, z); }
  for (let j = Math.max(0, Math.floor(low - top)); j <= Math.min(height - 1, Math.ceil(high - top)); j++) {
    const z = top + j + 0.5;
    const cuts = edges.filter(([a, b]) => (a.z <= z) !== (b.z <= z)).map(([a, b]) => a.x + (z - a.z) / (b.z - a.z) * (b.x - a.x)).sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      for (let i = Math.max(0, Math.ceil(cuts[k] - left - 0.5)); i <= Math.min(width - 1, Math.floor(cuts[k + 1] - left - 0.5)); i++) set(j * width + i);
    }
  }
}

const roadKinds = { 歩道部: KIND.sidewalk, 歩道部の段差: KIND.sidewalk, 植栽: KIND.planting, 島: KIND.sidewalk };
const roadTop = new Float32Array(cells).fill(-Infinity);
const functions = new Map();
await eachTriangle(walk.roads.fine, (a, b, c, table, batch) => {
  const name = table['tran:function']?.[batch];
  functions.set(name, (functions.get(name) ?? 0) + 1);
  paint(a, b, c, (cell, y) => {
    if (y <= roadTop[cell]) return;
    roadTop[cell] = y;
    kind[cell] = roadKinds[name] ?? KIND.road;
  });
});
let gap = 0, painted = 0;
for (let i = 0; i < cells; i++) {
  if (roadTop[i] === -Infinity) continue;
  gap += roadTop[i] - ground[i];
  painted++;
  ground[i] = roadTop[i];
}
console.log(`細かい道路 ${painted} マス、標高との差は平均 ${(gap / painted).toFixed(2)} m`, Object.fromEntries(functions));

// ---- 川の橋：道の線の「橋・高架」が水の上を通る所を、両岸の高さをつないだ道にする（粗い道路にも標高にも、橋が入っていないため）
const deck = new Uint8Array(cells);
{
  const HALF = { '3m未満': 1.5, '3m-5.5m未満': 2.75, '5.5m-13m未満': 5.5, '13m-19.5m未満': 8.5, '19.5m以上': 12 }; // m。道幅の区分ごとの、中心線からの幅
  const BANK = 14; // m。水ぎわから、橋のたもとの高さを探す長さ。標高は橋を除いて作られていて、たもとが川へ落ち込んでいる
  const DIP = 0.3; // m。橋の面より、これだけ低い所は、落ち込みとみなして埋める
  const at = (x, z) => { const i = Math.floor(x - left), j = Math.floor(z - top); return i < 0 || j < 0 || i >= width || j >= height ? -1 : j * width + i; };
  const isDry = (cell) => cell >= 0 && kind[cell] !== KIND.water;
  const lines = new Map(); // タイルの境で分かれた線は、端をつなぐ
  await Promise.all(tilesAt(16).map(async ([x, y]) => {
    const file = await get(`${GSI}/experimental_rdcl/16/${x}/${y}.geojson`, true);
    for (const { geometry, properties: p } of file ? JSON.parse(Buffer.from(file).toString()).features : []) {
      if (geometry.type !== 'LineString' || p.state !== '橋・高架' || p.motorway === 1 || p.rdCtg === '高速自動車国道等') continue;
      lines.set(JSON.stringify(geometry.coordinates), { half: HALF[p.rnkWidth] ?? 2.75, points: geometry.coordinates.map(([lon, lat]) => frame.toLocal(lon, lat, 0)) });
    }
  }));
  const parts = [...lines.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, part]) => part);
  const isSame = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 1;
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i].points, b = parts[j].points;
      const joined = isSame(a.at(-1), b[0]) ? [...a, ...b] : isSame(a[0], b.at(-1)) ? [...b, ...a] : isSame(a[0], b[0]) ? [...a.toReversed(), ...b] : isSame(a.at(-1), b.at(-1)) ? [...a, ...b.toReversed()] : null;
      if (!joined) continue;
      parts[i].points = joined;
      parts.splice(j, 1);
      j = i;
    }
  }
  for (const { half, points } of parts) {
    if (!points.some(({ x, z }, k) => k && [0, 0.25, 0.5, 0.75].some((t) => kind[at(x + (points[k - 1].x - x) * t, z + (points[k - 1].z - z) * t)] === KIND.water))) continue; // 川の橋ではない
    // 端を岸の奥まで延ばす
    const reach = (end, inner) => {
      const long = Math.hypot(end.x - inner.x, end.z - inner.z) || 1;
      const far = { x: end.x + (end.x - inner.x) / long * BANK, z: end.z + (end.z - inner.z) / long * BANK };
      return isDry(at(far.x, far.z)) ? far : null;
    };
    const first = reach(points[0], points[1]), last = reach(points.at(-1), points.at(-2));
    if (!first || !last) continue; // 範囲の外へ続く橋
    // 0.5 m ごとの点にし、水ぎわの手前で、落ち込む前の高さの所を両岸のたもととする
    const steps = [];
    [first, ...points, last].forEach((b, k, line) => {
      const a = line[k - 1], long = a ? Math.hypot(b.x - a.x, b.z - a.z) : 0;
      for (let d = 0; d < long; d += 0.5) steps.push({ x: a.x + (b.x - a.x) * d / long, z: a.z + (b.z - a.z) * d / long });
    });
    const isWet = ({ x, z }) => !isDry(at(x, z)), wet0 = steps.findIndex(isWet), wet1 = steps.findLastIndex(isWet);
    const levelOf = (k) => (steps[k] && !isWet(steps[k]) ? ground[at(steps[k].x, steps[k].z)] : -Infinity);
    const footOf = (edge, way) => {
      const spots = Array.from({ length: BANK * 2 }, (_, k) => edge + way * (k + 1)), most = Math.max(...spots.map(levelOf));
      return spots.find((k) => levelOf(k) >= most - DIP);
    };
    const start = footOf(wet0, -1), goal = footOf(wet1, 1);
    if (start === undefined || goal === undefined) continue;
    const from = levelOf(start), to = levelOf(goal), total = (goal - start) / 2;
    const best = new Map(); // マス → [中心線からの距離, 高さ]
    for (let k = start; k <= goal; k++) {
      const { x: px, z: pz } = steps[k], y = from + (to - from) * (k - start) / (goal - start);
      for (let v = -Math.ceil(half); v <= half; v++) {
        for (let u = -Math.ceil(half); u <= half; u++) {
          const cell = at(px + u, pz + v), far = Math.hypot(u, v);
          if (cell >= 0 && far <= half && (kind[cell] === KIND.water || ground[cell] < y - DIP) && far < (best.get(cell)?.[0] ?? Infinity)) best.set(cell, [far, y]);
        }
      }
    }
    if (!best.size) continue;
    for (const [cell, [, y]] of best) {
      if (kind[cell] === KIND.water || kind[cell] === KIND.land) kind[cell] = KIND.street;
      ground[cell] = y;
      deck[cell] = 1;
    }
    console.log(`川の橋 (${Math.round(steps[steps.length >> 1].x)}, ${Math.round(steps[steps.length >> 1].z)}) 長さ ${Math.round(total)} m、高さ ${from.toFixed(1)}〜${to.toFixed(1)} m、${best.size} マス`);
  }
}

// ---- 高速道路：人は入れない。中心線のまわりと、そこから続く、まわりの道より低い掘割。高架の下とトンネルの上は、ふつうに歩ける
{
  const DEEP = 1; // m。まわりの道の高さ（中央値）より、これだけ低ければ掘割とみなす
  const AROUND = 60; // m。まわりの道の高さを見る広さ
  const HALF = { '3m未満': 1.5, '3m-5.5m未満': 2.75, '5.5m-13m未満': 5, '13m-19.5m未満': 8, '19.5m以上': 10 }; // m。道幅の区分ごとの、中心線からの幅
  const isPaved = (cell) => kind[cell] === KIND.street || kind[cell] === KIND.road;
  const levels = new Map(); // AROUND m ごとの、まわりの道の高さ
  const levelAt = (column, row) => {
    const key = `${Math.floor(column / AROUND)}/${Math.floor(row / AROUND)}`;
    if (!levels.has(key)) {
      const c = (Math.floor(column / AROUND) + 0.5) * AROUND, r = (Math.floor(row / AROUND) + 0.5) * AROUND, found = [];
      for (let j = Math.max(0, Math.round(r - AROUND * 1.5)); j < Math.min(height, r + AROUND * 1.5); j += 3) {
        for (let i = Math.max(0, Math.round(c - AROUND * 1.5)); i < Math.min(width, c + AROUND * 1.5); i += 3) if (isPaved(j * width + i)) found.push(ground[j * width + i]);
      }
      levels.set(key, found.sort((a, b) => a - b)[found.length >> 1] ?? -Infinity);
    }
    return levels.get(key);
  };
  const queue = [], mark = new Uint8Array(cells);
  const add = (cell) => { if (!mark[cell]) { mark[cell] = 1; queue.push(cell); } };
  await Promise.all(tilesAt(16).map(async ([x, y]) => {
    const file = await get(`${GSI}/experimental_rdcl/16/${x}/${y}.geojson`, true);
    for (const { geometry, properties } of file ? JSON.parse(Buffer.from(file).toString()).features : []) {
      if (geometry.type !== 'LineString' || properties.motorway !== 1 && properties.rdCtg !== '高速自動車国道等' || properties.state !== '通常部') continue;
      const half = HALF[properties.rnkWidth] ?? 5, points = geometry.coordinates.map(([lon, lat]) => frame.toLocal(lon, lat, 0));
      for (let k = 1; k < points.length; k++) {
        const a = points[k - 1], b = points[k], long = Math.hypot(b.x - a.x, b.z - a.z);
        for (let d = 0; d <= long; d += 0.5) {
          const px = a.x + (b.x - a.x) * d / (long || 1) - left, pz = a.z + (b.z - a.z) * d / (long || 1) - top;
          for (let j = Math.max(0, Math.floor(pz - half)); j <= Math.min(height - 1, pz + half); j++) {
            for (let i = Math.max(0, Math.floor(px - half)); i <= Math.min(width - 1, px + half); i++) {
              if (Math.hypot(i + 0.5 - px, j + 0.5 - pz) <= half && isPaved(j * width + i)) add(j * width + i);
            }
          }
        }
      }
    }
  }));
  const lines = queue.length;
  for (let k = 0; k < queue.length; k++) {
    const cell = queue[k], column = cell % width;
    for (const next of [column && cell - 1, column < width - 1 && cell + 1, cell - width, cell + width]) {
      if (next === false || next < 0 || next >= cells || mark[next] || !isPaved(next)) continue;
      if (ground[next] < levelAt(next % width, Math.floor(next / width)) - DEEP) add(next);
    }
  }
  for (const cell of queue) kind[cell] = KIND.motorway;
  console.log(`高速道路 ${queue.length} マス（中心線のまわり ${lines}）`);
}

// ---- 線路の下：高架の下の土地のうち、道の中心線が通る所は道にし、ほかは道すじが避ける種類にする
{
  const TRACKS = 4; // m。線路の中心線からの幅（複線）
  const HALF = { '3m未満': 2, '3m-5.5m未満': 3, '5.5m-13m未満': 5.5, '13m-19.5m未満': 8.5, '19.5m以上': 12 };
  const linesOf = async (layer, isWanted) => (await Promise.all(tilesAt(16).map(async ([x, y]) => {
    const file = await get(`${GSI}/${layer}/16/${x}/${y}.geojson`, true);
    return (file ? JSON.parse(Buffer.from(file).toString()).features : [])
      .filter(({ geometry, properties }) => geometry.type === 'LineString' && isWanted(properties))
      .map(({ geometry, properties }) => ({ properties, points: geometry.coordinates.map(([lon, lat]) => frame.toLocal(lon, lat, 0)) }));
  }))).flat();
  const near = (lines, halfOf) => {
    const found = new Uint8Array(cells);
    for (const { properties, points } of lines) {
      const half = halfOf(properties);
      for (let k = 1; k < points.length; k++) {
        const a = points[k - 1], b = points[k], long = Math.hypot(b.x - a.x, b.z - a.z);
        for (let d = 0; d <= long; d += 0.5) {
          const px = a.x + (b.x - a.x) * d / (long || 1) - left, pz = a.z + (b.z - a.z) * d / (long || 1) - top;
          for (let j = Math.max(0, Math.floor(pz - half)); j <= Math.min(height - 1, pz + half); j++) {
            for (let i = Math.max(0, Math.floor(px - half)); i <= Math.min(width - 1, px + half); i++) if (Math.hypot(i + 0.5 - px, j + 0.5 - pz) <= half) found[j * width + i] = 1;
          }
        }
      }
    }
    return found;
  };
  const [rails, ways] = await Promise.all([
    linesOf('experimental_railcl', (p) => !/地下|トンネル/.test(p.railState ?? '') && /普通鉄道/.test(p.type ?? '')),
    linesOf('experimental_rdcl', (p) => p.motorway !== 1 && p.rdCtg !== '高速自動車国道等' && p.state !== 'トンネル')
  ]);
  const under = near(rails, () => TRACKS), way = near(ways, (p) => HALF[p.rnkWidth] ?? 3);
  let street = 0, other = 0;
  for (let i = 0; i < cells; i++) {
    if (!under[i] || kind[i] !== KIND.land) continue;
    if (way[i]) { kind[i] = KIND.street; street++; } else { kind[i] = KIND.rail; other++; }
  }
  console.log(`線路の下の土地：道にした所 ${street} マス、避ける所 ${other} マス`);
}

// ---- 建物：人の高さにかかっている所は通れない（高い所だけにある屋根や渡り廊下の下は通れる）
const CLEAR = 2.2; // m
const lowest = new Float32Array(cells).fill(Infinity), highest = new Float32Array(cells).fill(-Infinity);
const tsunami = walk.tsunami_buildings ? await json(new URL(walk.tsunami_buildings, folder)) : null;
const named = new Map([...walk.stamps, ...tsunami?.facilities ?? []].filter((s) => s.building).map((s) => [s.building, [Infinity, Infinity, -Infinity, -Infinity]]));
for (const dataset of walk.footprints) {
  await eachTriangle(dataset, (a, b, c, table, batch) => {
    const name = table.attributes?.[batch]?.['gml:name'];
    if (named.has(name)) {
      const box = named.get(name);
      for (const { x, z } of [a, b, c]) {
        box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z);
        box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z);
      }
    }
    paint(a, b, c, (cell, y) => {
      lowest[cell] = Math.min(lowest[cell], y);
      highest[cell] = Math.max(highest[cell], y);
    });
  });
}
for (let i = 0; i < cells; i++) {
  if (lowest[i] < ground[i] + CLEAR && highest[i] > ground[i] + 0.6) kind[i] |= BLOCKED;
}

// ---- 出発地点から歩いて行ける所。スタンプは、その中でいちばん近い道か歩道に置く
const STEP = 0.6; // m。1 マスでこれより大きい段差は越えない（画面の歩き方と合わせる）
const reached = new Uint8Array(cells);
{
  const { x, z } = frame.toLocal(...walk.start.at, 0);
  const queue = [Math.floor(z - top) * width + Math.floor(x - left)];
  if (kind[queue[0]] & BLOCKED) throw new Error('出発地点が建物の中');
  reached[queue[0]] = 1;
  for (let k = 0; k < queue.length; k++) {
    const cell = queue[k], column = cell % width;
    for (const next of [column && cell - 1, column < width - 1 && cell + 1, cell - width, cell + width]) {
      if (next === false || next < 0 || next >= cells || reached[next]) continue;
      if (kind[next] & BLOCKED || kind[next] === KIND.water || kind[next] === KIND.motorway || Math.abs(ground[next] - ground[cell]) > STEP) continue;
      reached[next] = 1;
      queue.push(next);
    }
  }
}
function nearestStreet(x, z) {
  let best = null, nearest = Infinity;
  for (let i = 0; i < cells; i++) {
    if (!reached[i] || (kind[i] !== KIND.street && kind[i] !== KIND.sidewalk)) continue;
    const distance = Math.hypot(left + i % width + 0.5 - x, top + Math.floor(i / width) + 0.5 - z);
    if (distance < nearest) { nearest = distance; best = i; }
  }
  return { x: left + best % width + 0.5, z: top + Math.floor(best / width) + 0.5, away: nearest };
}
function doorOf({ name, building, at }) {
  let from;
  if (building) {
    const [x0, z0, x1, z1] = named.get(building);
    if (x0 === Infinity) throw new Error(`建物が見つかりません：${building}`);
    from = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
  } else from = frame.toLocal(...at, 0);
  const { x, z, away } = nearestStreet(from.x, from.z);
  console.log(`${name}：指定の位置から ${away.toFixed(0)} m の道`);
  return { name, x, z };
}
const stamps = walk.stamps.map(doorOf);

// ---- 落ちてくる物に注意する所：建物の高さの半分より近い所。外壁の診断指針（建設省、1990）と国総研（2017）が、外壁の落ちる範囲を高さの 2 分の 1 としている
const nearWall = new Uint8Array(cells);
for (let i = 0; i < cells; i++) {
  if (!(kind[i] & BLOCKED)) continue;
  const reach = (highest[i] - ground[i]) / 2, column = i % width, row = (i - column) / width;
  if (reach < 1) continue;
  // まわりが同じか高い建物のマスは、外側のマスが受け持つ
  if ([1, -1, width, -width].every((step) => kind[i + step] & BLOCKED && highest[i + step] >= highest[i] - 0.5)) continue;
  for (let r = Math.max(0, Math.ceil(row - reach)); r <= Math.min(height - 1, row + reach); r++) {
    const wide = Math.sqrt(reach * reach - (r - row) ** 2);
    nearWall.fill(1, r * width + Math.max(0, Math.ceil(column - wide)), r * width + Math.min(width - 1, Math.floor(column + wide)) + 1);
  }
}
// 建物から離れた広い所：指定した公園の中で、まわり 5 m も建物から離れている、歩いて行けるいちばん近いマス（車道は除く）
const open = (walk.shake?.open ?? []).map(({ name, at }) => {
  const from = frame.toLocal(...at, 0);
  let best = -1, nearest = Infinity;
  for (let i = 0; i < cells; i++) {
    const column = i % width, row = (i - column) / width, distance = Math.hypot(left + column + 0.5 - from.x, top + row + 0.5 - from.z);
    if (distance >= nearest || !reached[i] || kind[i] === KIND.road || column < 5 || row < 5 || column >= width - 5 || row >= height - 5) continue;
    let isClear = true;
    for (let b = -5; b <= 5 && isClear; b++) for (let a = -5; a <= 5; a++) if (nearWall[i + b * width + a]) { isClear = false; break; }
    if (isClear) { nearest = distance; best = i; }
  }
  if (nearest > 60) throw new Error(`${name}：近くに、建物から離れた広い所が無い`);
  console.log(`${name}：指定の位置から ${nearest.toFixed(0)} m の広い所`);
  return { name, x: left + best % width + 0.5, z: top + Math.floor(best / width) + 0.5 };
});

// ---- 水：想定される水面の高さと地面の差。元の区分（0.5 m 未満など）からはみ出した分は、区分に合わせる
const RANKS = { '0.5m未満': [0.05, 0.5], '0.5m以上3m未満': [0.5, 3], '3m以上5m未満': [3, 5], '5m以上10m未満': [5, 10], '10m以上20m未満': [10, 20] };
const depths = [];
for (const { dataset } of walk.water) {
  const surface = new Float32Array(cells).fill(-Infinity), rank = new Array(cells);
  await eachTriangle(dataset, (a, b, c, table, batch) => {
    const name = table['uro:rank'][batch];
    if (!RANKS[name]) throw new Error(`知らない区分：${name}`);
    paint(a, b, c, (cell, y) => { if (y > surface[cell]) { surface[cell] = y; rank[cell] = name; } });
  });
  const depth = new Float32Array(cells);
  const fit = {}; // 区分ごとの、水面から求めた深さの具合
  for (let i = 0; i < cells; i++) {
    if (!rank[i] || kind[i] === KIND.water) continue;
    const [low, high] = RANKS[rank[i]];
    const raw = surface[i] - ground[i];
    const stats = fit[rank[i]] ??= { cells: 0, inside: 0, sum: 0 };
    stats.cells++;
    stats.sum += raw;
    if (raw >= low - 0.3 && raw <= high + 0.3) stats.inside++;
    depth[i] = Math.min(high, Math.max(deck[i] ? 0 : low, raw)); // 橋の上は、下の川の区分ではなく、橋の高さまで水が来るかで見る
  }
  console.log(dataset, Object.fromEntries(Object.entries(fit).map(([name, { cells: n, inside, sum }]) => [name, `${n} マス、区分どおり ${Math.round(inside / n * 100)}%、平均 ${(sum / n).toFixed(2)} m`])));
  depths.push(depth);
}

// ---- 車の走る道の線（地理院の道路中心線）と、指定緊急避難場所
const roads = [];
await Promise.all(tilesAt(16).map(async ([x, y]) => {
  const file = await get(`${GSI}/experimental_rdcl/16/${x}/${y}.geojson`, true);
  if (!file) return;
  for (const { geometry, properties } of JSON.parse(Buffer.from(file).toString()).features) {
    if (geometry.type !== 'LineString' || properties.state !== '通常部') continue;
    if (!/国道|都道府県道|市区町村道/.test(properties.rdCtg) || !/5\.5m|13m|19\.5m/.test(properties.rnkWidth) || properties.motorway === 1 || properties.type !== '通常部') continue;
    const points = geometry.coordinates.map(([lon, lat]) => frame.toLocal(lon, lat, 0));
    const inside = ({ x: px, z }) => px > left && z > top && px < left + width && z < top + height;
    if (points.every(inside)) roads.push({ wide: !properties.rnkWidth.startsWith('5.5m'), main: properties.rdCtg !== '市区町村道等', line: points.flatMap(({ x: px, z }) => [+px.toFixed(1), +z.toFixed(1)]) });
  }
}));
const shelters = [];
await Promise.all(tilesAt(10).flatMap(([x, y]) => [...walk.water, walk.land].map(async ({ id: hazard, shelter }) => {
  const file = await get(`${GSI}/${shelter}/10/${x}/${y}.geojson`, true);
  for (const { geometry, properties } of file ? JSON.parse(Buffer.from(file).toString()).features : []) {
    const [lon, lat] = geometry.coordinates;
    if (lon < west || lon > east || lat < south || lat > north) continue;
    const { x: px, z } = frame.toLocal(lon, lat, 0);
    const name = properties.name.split(/\s/)[0]; // 校舎と体育館などは、1 か所にまとめる
    const found = shelters.find((s) => s.name === name);
    if (found) found.for.includes(hazard) || found.for.push(hazard);
    else {
      const door = nearestStreet(px, z);
      shelters.push({ name, x: door.x, z: door.z, for: [hazard] });
    }
  }
})));

// 津波避難施設（市と協定を結んだ建物）。避難場所と重なる学校（also_shelters）は、避難場所のほうだけに載せる
for (const { basis, building, at, ...facility } of tsunami?.facilities ?? []) shelters.push({ ...facility, ...doorOf({ name: facility.name, building, at }), for: ['tsunami'], building: true });

// 災害時給水所。同じ場所の設備は、1 か所にまとめる
const supplies = [];
if (walk.supply) {
  const [head, ...rows] = new TextDecoder('shift_jis').decode(await get(walk.supply.file)).trim().split(/\r?\n/).map((line) => line.split(','));
  const column = (name) => {
    const index = head.indexOf(name);
    if (index < 0) throw new Error(`列がありません：${name}`);
    return index;
  };
  const [type, name, lat, lon, capacity] = ['Type', 'Name', 'Latitude', 'Longitude', 'Capacity'].map(column);
  for (const row of rows) {
    const [px, py] = [Number(row[lon]), Number(row[lat])];
    if (!(px > west && px < east && py > south && py < north)) continue;
    const equipment = { type: row[type], cubic: Number(row[capacity].match(/(\d+)m3/)?.[1] ?? 0) };
    const found = supplies.find((s) => s.name === row[name]);
    if (found) found.equipment.push(equipment);
    else supplies.push({ ...doorOf({ name: row[name], at: [px, py] }), equipment: [equipment] });
  }
}

// 公衆トイレ
const toilets = [];
if (walk.toilet) {
  const [head, ...rows] = new TextDecoder('shift_jis').decode(await get(walk.toilet.file)).trim().split(/\r?\n/).map((line) => line.split(','));
  for (const row of rows) {
    if (row.length !== head.length) throw new Error(`列の数が合いません：${row[3]}`);
    const of = (name) => { const i = head.indexOf(name); if (i < 0) throw new Error(`列がありません：${name}`); return row[i]; };
    const [px, py] = [Number(of('経度')), Number(of('緯度'))];
    if (!(px > west && px < east && py > south && py < north)) continue;
    toilets.push({ ...doorOf({ name: of('名称'), at: [px, py] }), where: of('設置位置'), wheelchair: of('車椅子使用者用トイレ有無') === '有', ostomate: of('オストメイト設置トイレ有無') === '有', baby: of('乳幼児用設備設置トイレ有無') === '有' });
  }
}

// 災害のときに、けが人を受け入れる病院（手で作った表）
const hospitals = (walk.hospital?.places ?? []).map(({ entrance, ...place }) => ({ ...doorOf(place), entrance }));

// ---- 土地の成り立ち（国土地理院のベクトルタイル「地形分類」）
const lands = await Promise.all(['experimental_landformclassification1', 'experimental_landformclassification2'].map(async (layer) => {
  const out = new Uint8Array(cells), unknown = new Set();
  await Promise.all(tilesAt(14).map(async ([x, y]) => {
    const file = await get(`${GSI}/${layer}/14/${x}/${y}.geojson`, true);
    for (const { geometry, properties } of file ? JSON.parse(Buffer.from(file).toString()).features : []) {
      const index = LANDS.findIndex(({ codes }) => codes.includes(Number(properties.code))) + 1;
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
      for (const rings of polygons) {
        const lines = rings.map((ring) => ring.map(([lon, lat]) => { const p = frame.toLocal(lon, lat, 0); return [p.x - left, p.z - top]; }));
        let low = Infinity, high = -Infinity;
        for (const line of lines) for (const [, v] of line) { low = Math.min(low, v); high = Math.max(high, v); }
        for (let row = Math.max(0, Math.floor(low)); row < Math.min(height, Math.ceil(high)); row++) {
          const crosses = [], v = row + 0.5;
          for (const line of lines) {
            for (let i = 1; i < line.length; i++) {
              const [ax, ay] = line[i - 1], [bx, by] = line[i];
              if ((ay <= v) !== (by <= v)) crosses.push(ax + (bx - ax) * (v - ay) / (by - ay));
            }
          }
          crosses.sort((a, b) => a - b);
          for (let i = 0; i + 1 < crosses.length; i += 2) {
            for (let column = Math.max(0, Math.round(crosses[i])); column < Math.min(width, Math.round(crosses[i + 1])); column++) {
              if (!index) unknown.add(properties.code);
              out[row * width + column] = index;
            }
          }
        }
      }
    }
  }));
  if (unknown.size) throw new Error(`知らない地形分類：${[...unknown]}`);
  console.log(layer, Object.fromEntries([{ name: '無し' }, ...LANDS].map(({ name }, i) => [name, `${(out.filter((v) => v === i).length / cells * 100).toFixed(1)}%`]).filter(([, share]) => share !== '0.0%')));
  return out;
}));

// ---- 街路樹と街灯：1 つずつの位置と高さ [x, z, 高さ]
async function objects(dataset, wanted) {
  const boxes = new Map();
  await eachTriangle(dataset, (a, b, c, table, batch) => {
    if (!wanted(table, batch)) return;
    const key = table.gml_id[batch];
    const box = boxes.get(key) ?? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const { x, y, z } of [a, b, c]) [x, y, z].forEach((v, k) => { box[k] = Math.min(box[k], v); box[k + 3] = Math.max(box[k + 3], v); });
    boxes.set(key, box);
  });
  return [...boxes.values()].map(([x0, y0, z0, x1, y1, z1]) => [(x0 + x1) / 2, (z0 + z1) / 2, y1 - y0].map((v) => +v.toFixed(1)))
    .filter(([x, z]) => x > left && z > top && x < left + width && z < top + height)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
const [trees, lamps] = await Promise.all([
  objects(walk.trees, () => true),
  objects(walk.furniture, (table, batch) => table.attributes?.[batch]?.['frn:function'] === '照明施設'),
]);

// 街路樹のデータが無い所は、航空写真の緑から置いた木（plant-trees.mjs で作った位置）を、間引いて足す
const planted = [];
if (walk.planted) {
  const file = await readFile(new URL(`../../trees/${walk.planted}.bin`, folder));
  const GAP = 7; // m。木と木の間
  const taken = new Map();
  const cellOf = (x, z) => [Math.floor(x / GAP), Math.floor(z / GAP)];
  const isFree = (x, z) => {
    const [i, j] = cellOf(x, z);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (taken.get(`${i + a}/${j + b}`)?.some(([px, pz]) => Math.hypot(px - x, pz - z) < GAP)) return false;
    return true;
  };
  const take = (x, z) => { const key = cellOf(x, z).join('/'); taken.set(key, [...(taken.get(key) ?? []), [x, z]]); };
  trees.forEach(([x, z]) => take(x, z));
  for (let at = 0; at < file.length;) {
    const [tx, ty, count] = [0, 4, 8].map((k) => file.readUInt32LE(at + k));
    for (let i = 0; i < count; i++) {
      const [cx, cy, order, light] = file.subarray(at + 12 + i * 4, at + 16 + i * 4);
      const n = 2 ** 15, u = tx + (cx + 0.5) / 256, v = ty + (cy + 0.5) / 256;
      const { x, z } = frame.toLocal(u / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * v / n))) / DEG, 0);
      const column = Math.floor(x - left), row = Math.floor(z - top);
      if (column < 1 || row < 1 || column >= width - 1 || row >= height - 1) continue;
      const k = row * width + column;
      if (![0, 1, -1, width, -width].every((step) => [KIND.land, KIND.planting].includes(kind[k + step])) || !isFree(x, z)) continue;
      take(x, z);
      planted.push([+x.toFixed(1), +z.toFixed(1), +((light & 1 ? 9 : 6.5) + order / 255 * 3).toFixed(1)]);
    }
    at += 12 + count * 4;
  }
}

// ---- 書き出す
const CRC = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (bytes) => { let c = -1; for (const byte of bytes) c = CRC[(c ^ byte) & 255] ^ (c >>> 8); return ~c >>> 0; };
function png(pixel) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let j = 0; j < height; j++) {
    const at = j * (width * 3 + 1);
    raw[at] = 1; // 左どなりとの差で書く
    let before = [0, 0, 0];
    for (let i = 0; i < width; i++) {
      const value = pixel(j * width + i);
      value.forEach((v, k) => { raw[at + 1 + i * 3 + k] = v - before[k]; });
      before = value;
    }
  }
  const chunk = (type, body) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, body.length + 8)), body.length + 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const groundPng = png((i) => { const v = Math.round((ground[i] + 30) * 100); return [v >> 8, v & 255, kind[i]]; });
const waterPng = png((i) => [0, 1, 2].map((k) => Math.min(255, Math.ceil((depths[k]?.[i] ?? 0) * 25))));
const map = JSON.stringify({ left, top, width, height, roads, shelters, supplies, toilets, hospitals, open, stamps, trees: [...trees, ...planted], lamps });
await writeFile(new URL('ground.png', folder), groundPng);
await writeFile(new URL('water.png', folder), waterPng);
// 道の幅（歩道もふくむ）：PLATEAU の道路の形の中で、そのマスをふくむいちばん大きな円の直径を幅とみなす。
// 国土地理院の「幅員区分」は、歩道をふくむかが仕様に書かれておらず、関内では測った幅の半分ほどだったので使わない
const WIDEST = Math.max(...WIDTHS.map(({ below }) => below ?? 0).filter(Number.isFinite)) / 2 + 1; // これより大きい円は区別しない
const disk = [];
for (let b = -Math.ceil(WIDEST); b <= WIDEST; b++) for (let a = -Math.ceil(WIDEST); a <= WIDEST; a++) if (Math.hypot(a, b) <= WIDEST) disk.push([a, b, Math.hypot(a, b)]);
disk.sort((a, b) => a[2] - b[2]);
const PAVED = [KIND.street, KIND.road, KIND.sidewalk, KIND.planting, KIND.motorway];
const wide = new Float32Array(cells);
for (let i = 0; i < cells; i++) {
  if (!PAVED.includes(kind[i])) continue;
  const column = i % width, row = (i - column) / width;
  const at = ([a, b]) => { const c = column + a, r = row + b; return c < 0 || r < 0 || c >= width || r >= height ? -1 : r * width + c; };
  const reach = disk.find((step) => { const cell = at(step); return cell >= 0 && !PAVED.includes(kind[cell]); })?.[2] ?? WIDEST;
  const size = reach * 2 - 0.5; // マスの中心どうしの距離なので、半マスずつ引く
  for (const step of disk) {
    if (step[2] >= reach) break;
    const cell = at(step);
    if (cell >= 0) wide[cell] = Math.max(wide[cell], size);
  }
}
// 道沿いの敷地は、いちばん近い道と同じ幅として扱う（敷地を抜けて狭い道を避けることが無いように）
const widths = new Uint8Array(cells);
let edge = [];
for (let i = 0; i < cells; i++) if (wide[i]) { widths[i] = WIDTHS.findIndex(({ below }) => wide[i] < below); edge.push(i); }
for (let far = 0; far < 12; far++) {
  const next = [];
  for (const cell of edge) for (const step of [1, -1, width, -width]) {
    const other = cell + step;
    if (other < 0 || other >= cells || widths[other] || (Math.abs(step) === 1 && Math.floor(other / width) !== Math.floor(cell / width))) continue;
    widths[other] = widths[cell];
    next.push(other);
  }
  edge = next;
}
const landPng = png((i) => [lands[0][i], lands[1][i], widths[i] + (nearWall[i] ? NEAR_WALL : 0) + (wet[i] && kind[i] !== KIND.water ? OVER_WATER : 0)]);
await writeFile(new URL('land.png', folder), landPng);
await writeFile(new URL('map.json', folder), `${map}\n`);
console.log(`${width}×${height} マス、ground ${groundPng.length >> 10} KB、water ${waterPng.length >> 10} KB、land ${landPng.length >> 10} KB、map ${map.length >> 10} KB、道 ${roads.length} 本、避難場所と津波避難施設 ${shelters.length} か所、給水所 ${supplies.length} か所、トイレ ${toilets.length} か所、木 ${trees.length}＋${planted.length} 本、街灯 ${lamps.length} 本`);
