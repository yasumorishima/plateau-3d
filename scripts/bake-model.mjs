// 3D プリント用に作った模型（STL）から、街を歩く画面に重ねる形と、歩ける床の表を作る。
//   node scripts/bake-model.mjs yokohama/kannai
// 出力：areas/<街>/walks/<場所>/model.bin（deflate で縮めたもの。中身の並びは src/walk/model.js）
//
// PLATEAU の建物は、屋根をまっすぐ下ろした塊で、下をくぐる通路や外側のスロープが無い。
// 屋根や客席は写真の付いた PLATEAU を残し、外側だけを模型の形に替える。
// scene.json の model：file は STL、scale は 1 mm が何 m か、turn は上から見て時計回りの角度（度）、at は [x, 高さ, z] のずれ（m）、building は替える建物の gml:id
// stairs は作り直す階段。from（上がり口）から to（上の端）まで [x, z]、wide は幅、low と high は下と上の高さ（m）。模型の段は 1 段 0.8 m ほどと粗いので、位置・幅・高さだけを使い、段は細かくする
import { readFile, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { createFrame } from '../src/frame.js';
import { decodePng } from '../src/png.js';
import { BLOCKED, KIND } from '../src/walk/kinds.js';
import { CLIMB } from '../src/walk/field.js';
import { CELL, LOOK, RISER } from '../src/walk/model.js';
import { createReader, DEG, get } from './readTiles.mjs';

const id = process.argv[2];
const [city, place] = id.split('/');
const root = new URL('../', import.meta.url);
const folder = new URL(`areas/${city}/walks/${place}/`, root);
const json = async (url) => JSON.parse(await readFile(url, 'utf8'));
const walk = await json(new URL('scene.json', folder));
const catalog = await json(new URL(`areas/${city}/${walk.datasets_file}`, root));
const town = await json(new URL('map.json', folder));
const { model } = walk;

// ---- 模型を、画面の座標（x=東、y=上、z=南 m）に置く
const stl = Buffer.from(await get(model.file));
const triangles = [];
{
  const cos = Math.cos(model.turn * DEG), sin = Math.sin(model.turn * DEG), [mx, my, mz] = model.at;
  for (let i = 0; i < stl.readUInt32LE(80); i++) {
    triangles.push([0, 1, 2].map((k) => {
      const [x, y, z] = [0, 4, 8].map((at) => stl.readFloatLE(84 + 50 * i + 12 + k * 12 + at) * model.scale);
      return [x * cos + y * sin + mx, z + my, x * sin - y * cos + mz];
    }));
  }
}
const EDGE = 4;
const bounds = [0, 2].map((axis) => [Math.floor(triangles.reduce((least, t) => Math.min(least, ...t.map((p) => p[axis])), Infinity)) - EDGE, Math.ceil(triangles.reduce((most, t) => Math.max(most, ...t.map((p) => p[axis])), -Infinity)) + EDGE]);
const [left, top] = [bounds[0][0], bounds[1][0]], width = bounds[0][1] - left, height = bounds[1][1] - top, count = width * height;
const around = (cell) => [cell % width && cell - 1, cell % width < width - 1 && cell + 1, cell - width, cell + width].filter((n) => n !== false && n >= 0 && n < count);

// 上から見て、マスの中心が三角形に入るごとに set(マスの番号, 高さ) を呼ぶ。中心は、辺にちょうど乗らないよう少しずらす
function paint([a, b, c], set) {
  const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
  if (Math.abs(area) < 1e-7) return;
  const range = (axis, from, size) => [Math.max(0, Math.floor(Math.min(a[axis], b[axis], c[axis]) - from - 0.5)), Math.min(size - 1, Math.ceil(Math.max(a[axis], b[axis], c[axis]) - from - 0.5))];
  const [i0, i1] = range(0, left, width), [j0, j1] = range(2, top, height);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const x = left + i + 0.5013 - a[0], z = top + j + 0.5017 - a[2];
      const p = (x * (c[2] - a[2]) - (c[0] - a[0]) * z) / area, q = ((b[0] - a[0]) * z - x * (b[2] - a[2])) / area;
      if (p >= 0 && q >= 0 && p + q <= 1) set(j * width + i, a[1] + p * (b[1] - a[1]) + q * (c[1] - a[1]));
    }
  }
}

// ---- 階段
const stairs = (model.stairs ?? []).map((stair) => {
  const [x, z] = stair.from, length = Math.hypot(stair.to[0] - x, stair.to[1] - z), way = [(stair.to[0] - x) / length, (stair.to[1] - z) / length];
  // 上がり口からの長さと、真ん中の線からの横のずれ
  const locate = (px, pz) => [(px - x) * way[0] + (pz - z) * way[1], (pz - z) * way[0] - (px - x) * way[1]];
  return { ...stair, length, locate, spot: (along, side, y) => [x + way[0] * along - way[1] * side, y, z + way[1] * along + way[0] * side] };
});
const isInStair = ({ length, wide, locate }, x, z, margin = 0) => { const [along, side] = locate(x, z); return along >= -margin && along <= length + margin && Math.abs(side) <= wide / 2 + margin; };
function buildStair({ length, wide, low, high, spot }) {
  const steps = Math.round((high - low) / RISER), out = [], half = wide / 2;
  const quad = (a, b, c, d) => out.push([a, b, c], [a, c, d]);
  for (let k = 0; k < steps; k++) {
    const near = length * k / steps, far = length * (k + 1) / steps, y = low + (high - low) * (k + 1) / steps, under = low + (high - low) * k / steps, foot = low - 0.6;
    quad(spot(near, -half, y), spot(near, half, y), spot(far, half, y), spot(far, -half, y));
    quad(spot(near, -half, under), spot(near, half, under), spot(near, half, y), spot(near, -half, y));
    for (const side of [-half, half]) quad(spot(near, side, foot), spot(far, side, foot), spot(far, side, y), spot(near, side, y));
  }
  return out;
}

// ---- 街の地面と、替える建物の上の面
const ground = new Float32Array(count), wasBlocked = new Uint8Array(count);
{
  const file = await readFile(new URL('ground.png', folder)), { data } = await decodePng(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  for (let i = 0; i < count; i++) {
    const cell = (Math.floor(i / width) + top - town.top) * town.width + (i % width) + left - town.left;
    ground[i] = (data[cell * 3] * 256 + data[cell * 3 + 1]) / 100 - 30;
    wasBlocked[i] = data[cell * 3 + 2] & BLOCKED ? 1 : 0;
    if ([KIND.water, KIND.motorway].includes(data[cell * 3 + 2])) wasBlocked[i] = 1;
  }
}
const photo = new Float32Array(count).fill(-Infinity); // 建物の、いちばん高い面
const eachTriangle = createReader({ walk, frame: createFrame(walk), datasetOf: (dataset) => catalog.datasets.find((d) => d.id === dataset) });
let found = 0;
for (const dataset of walk.footprints) {
  await eachTriangle(dataset, (a, b, c, table, batch) => {
    if ((table['gml:id']?.[batch] ?? table.attributes?.[batch]?.['gml:id']) !== model.building) return;
    found++;
    paint([a, b, c].map((p) => p.toArray()), (cell, y) => { photo[cell] = Math.max(photo[cell], y); });
  });
}
if (!found) throw new Error(`建物が見つかりません：${model.building}`);

// ---- 模型の柱ごとの面。下から、床・天井・床・天井…と並ぶ
const hits = Array.from({ length: count }, () => []);
for (const triangle of triangles) paint(triangle, (cell, y) => hits[cell].push(y));
hits.forEach((list) => list.sort((a, b) => a - b));
const crown = Float32Array.from(hits, (list) => list.at(-1) ?? -Infinity);
const BASE = 1.6; // m。模型の地面（1.33 m）と花壇の縁より高い所を、形として使う
// 模型の球場の部分：いちばん大きなつながり。離れた木や花壇は使わない（木は街の方にある）
const body = new Uint8Array(count);
{
  const seen = new Uint8Array(count);
  let largest = [];
  for (let i = 0; i < count; i++) {
    if (seen[i] || !(crown[i] > BASE)) continue;
    const queue = [i];
    seen[i] = 1;
    for (let k = 0; k < queue.length; k++) for (const next of around(queue[k])) if (!seen[next] && crown[next] > BASE) { seen[next] = 1; queue.push(next); }
    if (queue.length > largest.length) largest = queue;
  }
  for (const cell of largest) body[cell] = 1;
}

// ---- 歩ける床。まわりの地面から、越えられる段差（CLIMB）で上がって行ける所
const HEAD = 2; // m。頭の上に要る空き
const DECK_TOP = 9.6; // m。これより上は客席や屋根なので、入らない
const floors = hits.map((list, cell) => {
  const out = [];
  for (let k = 1; k < list.length; k += 2) {
    const room = (list[k + 1] ?? Infinity) - list[k];
    if (room >= HEAD && list[k] < DECK_TOP) out.push({ y: list[k], room, isReached: false });
  }
  // 階段の上は、模型の段のかわりに、上がり口から上の端までまっすぐの坂として歩く
  const x = left + cell % width + 0.5, z = top + Math.floor(cell / width) + 0.5, stair = stairs.find((one) => isInStair(one, x, z));
  if (!stair) return out;
  const y = stair.low + (stair.high - stair.low) * stair.locate(x, z)[0] / stair.length, above = list.find((v) => v > stair.high + 0.5);
  return [{ y, room: (above ?? Infinity) - y, isReached: false, isStair: true }];
});
{
  const queue = [];
  const enter = (cell, floor) => { floor.isReached = true; queue.push([cell, floor]); };
  for (let i = 0; i < count; i++) if (hits[i].length && around(i).some((n) => !hits[n].length)) for (const floor of floors[i]) if (floor.y < BASE) enter(i, floor);
  for (let k = 0; k < queue.length; k++) {
    const [cell, { y, isStair }] = queue[k];
    for (const next of around(cell)) for (const floor of floors[next]) if (!floor.isReached && Math.abs(floor.y - y) <= CLIMB[Number(!!isStair) + Number(!!floor.isStair)]) enter(next, floor);
  }
}
const cellKind = new Uint8Array(count), rise = new Float32Array(count), room = new Uint8Array(count).fill(255);
for (let i = 0; i < count; i++) {
  if (!body[i]) continue;
  const deck = floors[i].findLast((floor) => floor.isReached);
  if (!deck) { cellKind[i] = CELL.blocked; continue; }
  // 地面の高さの床は、街の地面の高さに合わせる
  rise[i] = deck.y > BASE || deck.isStair ? Math.max(0, deck.y - ground[i]) : 0;
  cellKind[i] = (rise[i] ? CELL.deck : CELL.ground) | (deck.isStair ? CELL.stair : 0);
  room[i] = Math.min(255, Math.round(deck.room * 10));
}
// 手すりなどで通れないマスは、となりの床の高さにそろえる（床の端で沈んで見えないように）
for (let i = 0; i < count; i++) if ((cellKind[i] & 3) === CELL.blocked) rise[i] = Math.max(0, ...around(i).filter((n) => (cellKind[n] & 3) === CELL.deck).map((n) => ground[n] + rise[n] - ground[i]));
const kindOf = (i) => cellKind[i] & 3;
// PLATEAU の建物を抜くと何も残らない縁は、通れるようにする
let opened = 0;
for (let i = 0; i < count; i++) if (!body[i] && wasBlocked[i] && hits[i].length && [i, ...around(i)].some((n) => photo[n] > -Infinity)) { cellKind[i] = CELL.ground; opened++; }
// 1 枚の表にしたあとも、床が地面からつながっているか
{
  const isFree = (i) => kindOf(i) === CELL.deck || kindOf(i) === CELL.ground || !body[i] && !wasBlocked[i];
  const seen = new Uint8Array(count), queue = [];
  for (let i = 0; i < count; i++) if ((i < width || i >= count - width || i % width === 0 || i % width === width - 1) && isFree(i)) { seen[i] = 1; queue.push(i); }
  for (let k = 0; k < queue.length; k++) for (const next of around(queue[k])) if (!seen[next] && isFree(next) && Math.abs(ground[next] + rise[next] - ground[queue[k]] - rise[queue[k]]) <= CLIMB[[next, queue[k]].filter((i) => cellKind[i] & CELL.stair).length]) { seen[next] = 1; queue.push(next); }
  let lost = 0;
  for (let i = 0; i < count; i++) if ((body[i] || cellKind[i]) && isFree(i) && !seen[i]) { cellKind[i] = CELL.blocked; lost++; }
  stairs.forEach((stair) => {
    const cells = [...cellKind.keys()].filter((i) => isInStair(stair, left + i % width + 0.5, top + Math.floor(i / width) + 0.5));
    console.log(`階段 ${stair.from} → ${stair.to}：${Math.round((stair.high - stair.low) / RISER)} 段、${cells.length} m² のうち歩ける所 ${cells.filter((i) => cellKind[i] & CELL.stair && kindOf(i) !== CELL.blocked).length} m²`);
  });
  console.log(`2 階の通路とスロープ ${cellKind.reduce((sum, k) => sum + ((k & 3) === CELL.deck), 0)} m²、くぐれる地面 ${cellKind.reduce((sum, k, i) => sum + ((k & 3) === CELL.ground && wasBlocked[i]), 0)} m²、建物を抜いて空いた縁 ${opened} m²、つながらず入れない所 ${lost} m²`);
}

// ---- PLATEAU の写真を残す所：客席・屋根と、それに囲まれたグラウンド
const NEAR = 2.5; // m。写真を残す所では、写真の面からこれより下にある模型だけを使う（客席の下の柱や天井）
const isPhoto = new Uint8Array(count), isTower = new Uint8Array(count), isBuilding = new Uint8Array(count);
for (let i = 0; i < count; i++) {
  if (crown[i] > 40) isTower[i] = 1; // m。照明塔（43 m）。スコアボードやウィング席は、これより低い
  if (photo[i] === -Infinity) continue;
  isBuilding[i] = 1;
  const isOpenDeck = kindOf(i) === CELL.deck && Math.abs(ground[i] + rise[i] - crown[i]) < 0.3; // 空の見える通路
  isPhoto[i] = !isOpenDeck && photo[i] > DECK_TOP ? 1 : 0;
}
const field = new Uint8Array(count);
{
  // 建物に囲まれた地面のうち、いちばん広い所が、グラウンド
  const seen = new Uint8Array(count);
  let largest = [];
  for (let i = 0; i < count; i++) {
    if (seen[i] || isBuilding[i]) continue;
    const queue = [i];
    let isOpen = false;
    seen[i] = 1;
    for (let k = 0; k < queue.length; k++) {
      if (!hits[queue[k]].length) isOpen = true; // 模型の外まで続いている
      for (const next of around(queue[k])) if (!seen[next] && !isBuilding[next]) { seen[next] = 1; queue.push(next); }
    }
    if (!isOpen && queue.length > largest.length) largest = queue;
  }
  for (const cell of largest) field[cell] = 1;
}
// グラウンドぎわの低い客席。グラウンドからつながっている所だけで、外の通路は入れない
{
  const queue = [];
  for (let i = 0; i < count; i++) if (field[i]) queue.push(i);
  for (let k = 0; k < queue.length; k++) for (const next of around(queue[k])) if (isBuilding[next] && !isPhoto[next] && !isTower[next] && kindOf(next) !== CELL.deck) { isPhoto[next] = 1; queue.push(next); }
}
// 縁の 2 m は模型にする（PLATEAU の外の壁は、縁の真上に立っている）。照明塔の根もとも模型のまま
for (let i = 0; i < count; i++) if (isTower[i]) isPhoto[i] = 0;
for (let round = 0; round < 2; round++) {
  const before = isPhoto.slice();
  for (let i = 0; i < count; i++) if (isPhoto[i] && [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1].some((step) => !before[i + step] && !field[i + step])) isPhoto[i] = 0;
}
const cellOf = (x, z) => { const i = Math.floor(x - left), j = Math.floor(z - top); return i < 0 || j < 0 || i >= width || j >= height ? -1 : j * width + i; };
for (let i = 0; i < count; i++) {
  if (isPhoto[i] || field[i]) cellKind[i] |= CELL.photo;
  else if (isBuilding[i] || around(i).some((n) => isBuilding[n])) cellKind[i] |= CELL.cut;
}

// ---- 使う三角形
const beside = field.slice(); // グラウンドと、そのまわり 4 m。フェンスは写真の付いた PLATEAU だけにする
for (let round = 0; round < 4; round++) {
  const before = beside.slice();
  for (let i = 0; i < count; i++) if (!before[i] && around(i).some((n) => before[n])) beside[i] = 1;
}
const middleOf = (t) => [0, 1, 2].map((axis) => (t[0][axis] + t[1][axis] + t[2][axis]) / 3);
function isUsed([x, y, z]) {
  const cell = cellOf(x, z);
  if (cell < 0 || y < BASE - 0.3 && !body[cell]) return false;
  if (!body[cell] && !around(cell).some((n) => body[n])) return false;
  if (beside[cell]) return false;
  return !(isPhoto[cell] && y > photo[cell] - NEAR);
}
const kept = [];
function keep(t, depth = 0) {
  const middle = middleOf(t), uses = [middle, ...t.map((p) => p.map((v, axis) => v * 0.85 + middle[axis] * 0.15))].map(isUsed);
  const lengths = t.map((p, k) => Math.hypot(...p.map((v, axis) => v - t[(k + 1) % 3][axis])));
  const longest = lengths.indexOf(Math.max(...lengths));
  if (depth < 12 && lengths[longest] > 1 && uses.some((used) => used !== uses[0])) { // 使う所と使わない所にまたがる三角形は、割って決める
    const a = t[longest], b = t[(longest + 1) % 3], c = t[(longest + 2) % 3], m = a.map((v, axis) => (v + b[axis]) / 2);
    keep([a, m, c], depth + 1);
    keep([m, b, c], depth + 1);
  } else if (uses[0]) kept.push(t);
}
const upOf = ([a, b, c]) => {
  const u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return n[1] / (Math.hypot(...n) || 1);
};
// 模型の粗い段は使わない
const isOldStep = (t) => stairs.some((stair) => t.every(([x, y, z]) => isInStair(stair, x, z, 0.6) && y < stair.high - 0.2));
for (const t of triangles) if (!isOldStep(t) && !(upOf(t) > 0.99 && middleOf(t)[1] < BASE)) keep(t); // 模型の地面は使わない
for (const stair of stairs) kept.push(...buildStair(stair));
const positions = [], looks = [], index = [], known = new Map();
const { top: lowTop, center, from: brickFrom, to: brickTo, floor: [floorFrom, floorTo] } = walk.model.brick;
// 低い壁の境目が水平になるよう、壁を lowTop の高さで切り分ける。塔や高い柱（TALL より上まで続く面）は、写真のとおり下まで白いので切らない
const TALL = 18; // m
// 中心から見て、北から時計回りの度
const turnOf = (x, z) => (Math.atan2(x - center[0], center[1] - z) * 180 / Math.PI + 360) % 360;
// 上の縁の帯：band は { depth: 帯の高さ m, radius: [中心からの近い方, 遠い方] m, line: [[度, 縁の高さ m], …] }。度は 360 を越えてもよい
function bandAt(x, z) {
  for (const { depth, radius, line } of walk.model.band ?? []) {
    const turn = turnOf(x, z) + (turnOf(x, z) < line[0][0] ? 360 : 0), far = Math.hypot(x - center[0], z - center[1]), next = line.findIndex(([at]) => at >= turn);
    if (next < 1 || far < radius[0] || far > radius[1]) continue;
    const [a, low] = line[next - 1], [b, high] = line[next], top = low + (high - low) * (turn - a) / (b - a);
    return { top, low: top - depth };
  }
  return null;
}
// 壁を、帯の下の線で切り分ける
function splitBand(t) {
  const lines = t.map(([x, , z]) => bandAt(x, z)), above = t.map((p, i) => p[1] - (lines[i]?.low ?? Infinity));
  if (lines.includes(null) || Math.abs(upOf(t)) > 0.7 || Math.max(...above) < 0.05 || Math.min(...above) > -0.05) return [t];
  const parts = [[], []];
  t.forEach((p, i) => {
    const q = t[(i + 1) % 3], from = above[i], to = above[(i + 1) % 3];
    parts[from > 0 ? 1 : 0].push(p);
    if (from > 0 === to > 0) return;
    const cut = p.map((v, k) => v + (q[k] - v) * from / (from - to));
    parts[0].push(cut);
    parts[1].push(cut);
  });
  return parts.flatMap((part) => part.slice(2).map((p, i) => [part[0], part[i + 1], p]));
}
function splitWall(t) {
  const high = Math.max(...t.map((p) => p[1])), low = Math.min(...t.map((p) => p[1]));
  if (low > lowTop - 0.05 || high < lowTop + 0.05 || high > TALL || Math.abs(upOf(t)) > 0.5) return [t];
  const parts = [[], []];
  t.forEach((p, i) => {
    const q = t[(i + 1) % 3], side = p[1] > lowTop ? 1 : 0;
    parts[side].push(p);
    if (side === (q[1] > lowTop ? 1 : 0)) return;
    const share = (lowTop - p[1]) / (q[1] - p[1]), cut = [p[0] + (q[0] - p[0]) * share, lowTop, p[2] + (q[2] - p[2]) * share];
    parts[0].push(cut);
    parts[1].push(cut);
  });
  return parts.flatMap((part) => part.slice(2).map((p, i) => [part[0], part[i + 1], p]));
}
// 写真でれんが色と確かめた向き（中心から見て、北から時計回りの度）にあるか
const isWithin = (x, z, from, to) => turnOf(x, z) >= from && turnOf(x, z) <= to;
const isBrick = (x, z) => isWithin(x, z, brickFrom, brickTo);
for (const t of kept.flatMap(splitWall).flatMap(splitBand)) {
  const up = upOf(t), [x, y, z] = middleOf(t), cell = cellOf(x, z);
  let look = y > (photo[cell] === -Infinity ? 14 : photo[cell] + 0.5) && isTower[cell] ? LOOK.tower : up > 0.5 && cell >= 0 && Math.abs(y - ground[cell] - rise[cell]) < 0.5 ? LOOK.floor : up < -0.5 ? LOOK.ceiling : LOOK.wall;
  if (look === LOOK.wall && y < lowTop && Math.max(...t.map((p) => p[1])) <= lowTop + 0.01) look = isBrick(x, z) ? LOOK.brick : LOOK.base;
  if (look === LOOK.floor && isWithin(x, z, floorFrom, floorTo)) look = LOOK.brickFloor;
  const band = look !== LOOK.floor && Math.abs(up) < 0.95 ? bandAt(x, z) : null;
  if (band && y > band.low - 0.02 && y < band.top + 0.8) look = LOOK.band;
  for (const p of t) {
    const spot = [p[0] - left, p[1] + 5, p[2] - top].map((v) => Math.max(0, Math.round(v * 100))), key = `${spot}/${look}`;
    if (!known.has(key)) { known.set(key, looks.length); positions.push(...spot); looks.push(look); }
    index.push(known.get(key));
  }
}
if (looks.length > 65535) throw new Error(`点が多すぎます：${looks.length}`);
const head = new Int32Array([left, top, width, height, looks.length, index.length]);
const parts = [head, new Uint16Array(positions), new Uint16Array(index), Uint16Array.from(rise, (v) => Math.round(v * 100)), new Uint8Array(looks), cellKind, room];
const file = deflateSync(Buffer.concat(parts.map((part) => Buffer.from(part.buffer, part.byteOffset, part.byteLength))), { level: 9 });
await writeFile(new URL('model.bin', folder), file);
console.log(`模型の三角形 ${triangles.length} 枚のうち ${index.length / 3} 枚、点 ${looks.length} 個、${width}×${height} m、${(file.length / 1024).toFixed(0)} KB`);
