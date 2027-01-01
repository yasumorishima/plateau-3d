// 3D プリント用に作った模型（STL）から、街を歩く画面に重ねる形と、歩ける床の表を作る。
//   node scripts/bake-model.mjs yokohama/kannai
// 出力：areas/<街>/walks/<場所>/model.bin（deflate で縮めたもの。中身の並びは src/walk/model.js）
//
// PLATEAU の建物は、屋根をまっすぐ下ろした塊で、下をくぐる通路や外側のスロープが無い。
// 屋根や客席は写真の付いた PLATEAU を残し、外側だけを模型の形に替える。
// scene.json の model：file は STL、scale は 1 mm が何 m か、turn は上から見て時計回りの角度（度）、at は [x, 高さ, z] のずれ（m）、building は替える建物の gml:id
// bowl は球場の中（客席・グラウンド）。center は客席の弧の中心、first はいちばん内側の段の始まり（中心からの m）、ring は横の通路、gates は客席から 2 階の通路へ抜ける口の向き（北から時計回りの度）、stairs は客席からグラウンドへ降りる階段の向きと長さ、home は本塁、axis は本塁から二塁への向き
// stairs は作り直す階段。from（上がり口）から to（上の端）まで [x, z]、wide は幅、low と high は下と上の高さ（m）。模型の段は 1 段 0.8 m ほどと粗いので、位置・幅・高さだけを使い、段と踊り場は src/walk/stairs.js の決まりで並べる
import { readFile, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { createFrame } from '../src/frame.js';
import { decodePng } from '../src/png.js';
import { BLOCKED, KIND } from '../src/walk/kinds.js';
import { CLIMB } from '../src/walk/field.js';
import { createBowl, FLOOR, PITCH, TURNS } from '../src/walk/bowl.js';
import { CELL, LOOK } from '../src/walk/model.js';
import { createStair, isInStair } from '../src/walk/stairs.js';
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
function paint([a, b, c], set, fine = 1) {
  if (fine > 1) [a, b, c] = [a, b, c].map(([x, y, z]) => [(x - left) * fine + left, y, (z - top) * fine + top]);
  const columns = width * fine;
  const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
  if (Math.abs(area) < 1e-7) return;
  const range = (axis, from, size) => [Math.max(0, Math.floor(Math.min(a[axis], b[axis], c[axis]) - from - 0.5)), Math.min(size - 1, Math.ceil(Math.max(a[axis], b[axis], c[axis]) - from - 0.5))];
  const [i0, i1] = range(0, left, columns), [j0, j1] = range(2, top, height * fine);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const x = left + i + 0.5013 - a[0], z = top + j + 0.5017 - a[2];
      const p = (x * (c[2] - a[2]) - (c[0] - a[0]) * z) / area, q = ((b[0] - a[0]) * z - x * (b[2] - a[2])) / area;
      if (p >= 0 && q >= 0 && p + q <= 1) set(j * columns + i, a[1] + p * (b[1] - a[1]) + q * (c[1] - a[1]));
    }
  }
}

// ---- 階段
const stairs = (model.stairs ?? []).map(createStair);
const NOSING = 0.05; // m。段の角の滑り止めの幅
const isNosing = ({ locate, treads }, t) => t.every(([x, y, z]) => { const [along] = locate(x, z); return treads.some((one) => Math.abs(one.y - y) < 0.01 && along > one.near - 0.01 && along < one.near + NOSING + 0.01); });
function buildStair({ wide, low, riser, treads, spot }) {
  const out = [], half = wide / 2, foot = low - 0.6;
  const quad = (a, b, c, d) => out.push([a, b, c], [a, c, d]);
  for (const { near, far, y } of treads) {
    for (const [a, b] of [[near, near + NOSING], [near + NOSING, far]]) quad(spot(a, -half, y), spot(a, half, y), spot(b, half, y), spot(b, -half, y));
    quad(spot(near, -half, y - riser), spot(near, half, y - riser), spot(near, half, y), spot(near, -half, y));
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
const FINE = 4; // 球場の中の端を細かく読むための、1 m あたりのマスの数
const shell = new Float32Array(count * FINE * FINE).fill(-Infinity);
for (const dataset of walk.footprints) {
  await eachTriangle(dataset, (a, b, c, table, batch) => {
    if ((table['gml:id']?.[batch] ?? table.attributes?.[batch]?.['gml:id']) !== model.building) return;
    found++;
    paint([a, b, c].map((p) => p.toArray()), (cell, y) => { photo[cell] = Math.max(photo[cell], y); });
    paint([a, b, c].map((p) => p.toArray()), (cell, y) => { shell[cell] = Math.max(shell[cell], y); }, FINE);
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
  // 階段の上がり口は、模型の段が低くて形に入らない。地面のまま残すと、次の段との差が大きくなる
  for (let i = 0; i < count; i++) if (stairs.some((stair) => isInStair(stair, left + i % width + 0.5, top + Math.floor(i / width) + 0.5))) body[i] = 1;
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
  // 階段の上は、模型の段のかわりに、踊り場だけ平らな坂として歩く。上がり口では地面と同じ高さから始める
  const x = left + cell % width + 0.5, z = top + Math.floor(cell / width) + 0.5, stair = stairs.find((one) => isInStair(one, x, z));
  if (!stair) return out;
  const [along] = stair.locate(x, z), y = stair.noseAt(along) - stair.riser * (1 - along / stair.length), above = list.find((v) => v > stair.high + 0.5);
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
    console.log(`階段 ${stair.from} → ${stair.to}：${stair.steps} 段（奥行き ${(stair.tread * 100).toFixed(0)} cm）、踊り場 ${stair.landings}、${cells.length} m² のうち歩ける所 ${cells.filter((i) => cellKind[i] & CELL.stair && kindOf(i) !== CELL.blocked).length} m²`);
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

// ---- 球場の中：客席の面の高さを向きと段ごとに読み、歩ける床にする
const bowl = walk.model.bowl && bakeBowl(walk.model.bowl);
function bakeBowl(plan) {
  const { center, first, ring } = plan, FAR = 116, rows = Math.ceil((FAR - first) / PITCH), step = Math.PI * 2 / TURNS;
  const edge = new Float32Array(TURNS), rise_ = new Float32Array(TURNS * rows);
  const place = (i, far) => [center[0] + Math.sin(i * step) * far, center[1] - Math.cos(i * step) * far];
  const readShell = (x, z) => { const i = Math.floor((x - left) * FINE), j = Math.floor((z - top) * FINE); return i < 0 || j < 0 || i >= width * FINE || j >= height * FINE ? -Infinity : shell[j * width * FINE + i]; };
  const middle = (list) => { const sorted = list.filter((v) => v > 0).sort((a, b) => a - b); return sorted.length > list.length / 2 ? sorted[sorted.length >> 1] : 0; };
  const raw = new Float32Array(TURNS * rows);
  for (let i = 0; i < TURNS; i++) {
    let far = 30;
    while (far < 100 && readShell(...place(i, far)) === -Infinity) far += 0.1;
    edge[i] = far;
    for (let k = 0, last = 0; k < rows; k++) {
      const q = first + (k + 0.5) * PITCH, [x, z] = place(i, q), y = readShell(x, z), cell = cellOf(x, z);
      if (q < far) continue;
      if (cell < 0 || !isPhoto[cell] || last && Math.abs(y - last) > 2) { if (last && !(cell >= 0 && isTower[cell])) break; continue; }
      raw[i * rows + k] = last = y;
    }
  }
  // となりの向きとならして、面の継ぎ目の段をなくす。通路（ring）は平らにする
  const at = (i, k) => raw[(i + TURNS) % TURNS * rows + k];
  const ringRows = [...Array(rows).keys()].filter((k) => first + (k + 0.5) * PITCH > ring[0] && first + (k + 0.5) * PITCH < ring[1]);
  for (let i = 0; i < TURNS; i++) {
    for (let k = 0; k < rows; k++) rise_[i * rows + k] = at(i, k) ? middle([-2, -1, 0, 1, 2].map((d) => at(i + d, k))) || at(i, k) : 0;
    const flat = ringRows.map((k) => rise_[i * rows + k]).filter(Boolean);
    for (const k of ringRows) if (rise_[i * rows + k]) rise_[i * rows + k] = flat.reduce((a, b) => a + b) / flat.length;
    for (let k = 1; k < rows; k++) if (rise_[i * rows + k] && rise_[i * rows + k - 1]) rise_[i * rows + k] = Math.max(rise_[i * rows + k], rise_[i * rows + k - 1]);
  }
  // グラウンドの端より内側も、いちばん前の段の高さで埋める（となりの向きと端の位置が違っても、つながるように）
  for (let i = 0; i < TURNS; i++) {
    const front = rise_.subarray(i * rows, (i + 1) * rows).findIndex(Boolean);
    for (let k = 0; k < front; k++) rise_[i * rows + k] = rise_[i * rows + front];
  }
  const smooth = edge.map((v, i) => (edge[(i + TURNS - 1) % TURNS] + v * 2 + edge[(i + 1) % TURNS]) / 4);
  // 口が、2 階の通路に出る所
  const gates = plan.gates.map((turn) => {
    const way = turn * DEG;
    for (let far = ring[1] + 2; far < 112; far += 0.25) {
      const cell = cellOf(center[0] + Math.sin(way) * far, center[1] - Math.cos(way) * far);
      if (cell < 0 || kindOf(cell) !== CELL.deck) continue;
      const high = ground[cell] + rise[cell], isSolid = (q) => { const c = cellOf(center[0] + Math.sin(way) * q, center[1] - Math.cos(way) * q); return hits[c].filter((y) => y < high + 1).length % 2 === 1; };
      let wall = far + 0.5; // 客席の裏の壁が終わる所
      while (wall > ring[1] + 4 && !isSolid(wall)) wall -= 0.1;
      return { turn, to: far + 0.5, high, wall: wall > ring[1] + 4 ? wall + 0.1 : far + 0.5 };
    }
    throw new Error(`口が通路に着きません：${turn} 度`);
  });
  const shape = createBowl({ ...plan, gates }, { rows, edge: smooth, rise: rise_ });
  const isDeckBefore = cellKind.map((k) => ((k & 3) === CELL.deck || (k & 3) === CELL.ground ? 1 : 0));
  const above = new Map(); // 2 つめの床の高さ
  let seats = 0;
  for (let i = 0; i < count; i++) {
    const x = left + i % width + 0.5, z = top + Math.floor(i / width) + 0.5, far = shape.farOf(x, z), turn = shape.turnOf(x, z), cut = shape.cutAt(turn, far, 0.35);
    if (far > FAR) continue;
    const isField = far < shape.edgeAt(turn), y = cut ? shape.floorOf(cut, far) : isField ? FLOOR : isTower[i] ? 0 : shape.heightAt(turn, far);
    if (!y) continue;
    cellKind[i] = cellKind[i] & ~CELL.photo | CELL.cut; // 写真の客席は、作り直した形に替える
    if (isDeckBefore[i] && !isField && !(cut && far < cut.to - 1)) { // 下が 2 階の通路になっている客席は、2 つめの床にする
      if (!cut && y - ground[i] - rise[i] > 2.5) above.set(i, y);
      continue;
    }
    cellKind[i] = cellKind[i] & ~3 | CELL.deck | CELL.inside;
    rise[i] = Math.max(0, y - ground[i]);
    room[i] = cut && shape.isCovered(cut, turn, far) ? Math.round(shape.HEAD * 10) : 255;
    seats += !isField && !cut;
  }
  // 外の通路から、口・客席・階段を通って、グラウンドまで歩けるか
  const climb = (a, b) => CLIMB[[a, b].filter((i) => cellKind[i] & (CELL.stair | CELL.inside)).length], seen = new Uint8Array(count), queue = [];
  for (let i = 0; i < count; i++) if (isDeckBefore[i] && !(cellKind[i] & CELL.inside)) { seen[i] = 1; queue.push(i); }
  for (let k = 0; k < queue.length; k++) for (const next of around(queue[k])) if (!seen[next] && cellKind[next] & CELL.inside && Math.abs(ground[next] + rise[next] - ground[queue[k]] - rise[queue[k]]) <= climb(next, queue[k])) { seen[next] = 1; queue.push(next); }
  // 通路の上の席に囲まれて、下の床からは行けない席も、2 つめの床として扱う
  for (let i = 0; i < count; i++) if (cellKind[i] & CELL.inside && !seen[i]) above.set(i, ground[i] + rise[i]);
  // いちばん外側の 2 m は歩けない縁にする（カメラがうしろの壁の外へ出ないように）
  const isSeat = (i) => above.has(i) || cellKind[i] & CELL.inside && seen[i];
  const rim = [...above.keys()].filter((i) => { const x = left + i % width + 0.5, z = top + Math.floor(i / width) + 0.5, far = shape.farOf(x, z); return [1, 2].some((more) => { const c = cellOf(x + (x - center[0]) / far * more, z + (z - center[1]) / far * more); return c < 0 || !isSeat(c); }); });
  for (const i of rim) above.delete(i);
  // 下の方の客席から、段を上って行ける所だけを、2 つめの床にする
  const high = (i) => above.get(i) ?? ground[i] + rise[i], reached = [...cellKind.keys()].filter((i) => cellKind[i] & CELL.inside && seen[i] && room[i] === 255);
  for (let k = 0; k < reached.length; k++) for (const next of around(reached[k])) if (above.has(next) && !(cellKind[next] & CELL.upper) && Math.abs(high(next) - high(reached[k])) <= CLIMB[2]) { cellKind[next] |= CELL.upper; reached.push(next); }
  // 照明塔などの根もとから 2 m も、同じ理由で縁にする
  for (let i = 0; i < count; i++) {
    const x = left + i % width + 0.5, z = top + Math.floor(i / width) + 0.5, far = shape.farOf(x, z), turn = shape.turnOf(x, z);
    if (cellKind[i] & CELL.inside && seen[i] && far > shape.edgeAt(turn) + 3 && !shape.cutAt(turn, far, 0.35) && [1, 2].some((more) => !shape.heightAt(turn, far + more))) rim.push(i);
  }
  for (const i of rim) cellKind[i] |= CELL.upper | CELL.rim;
  const uppers = cellKind.filter((k) => k & CELL.upper && !(k & CELL.rim)).length;
  console.log(`通路の上の客席 ${uppers} m²、歩けない縁 ${rim.length} m²（つながらない所 ${above.size - uppers} m²）`);
  let lost = 0, grass = 0;
  for (let i = 0; i < count; i++) if (cellKind[i] & CELL.inside) { if (!seen[i] && !(cellKind[i] & CELL.upper)) { cellKind[i] = cellKind[i] & ~(3 | CELL.inside) | CELL.blocked; lost++; } else if (field[i]) grass++; }
  console.log(`球場の中：客席 ${seats} m²、グラウンド ${grass} m²、つながらず入れない所 ${lost} m²`);
  for (const gate of gates) console.log(`口 ${gate.turn} 度：${ring[1]} → ${gate.to.toFixed(1)} m（壁は ${gate.wall.toFixed(1)} m まで）、高さ ${shape.heightAt(gate.turn, (ring[0] + ring[1]) / 2).toFixed(1)} → ${gate.high.toFixed(1)} m`);
  return { shape, rows, edge: smooth, rise: rise_, gates };
}
// 口の中にかかる模型の面は使わない
function isInGate([x, y, z]) {
  if (!bowl) return false;
  const far = bowl.shape.farOf(x, z), cut = bowl.shape.cutAt(bowl.shape.turnOf(x, z), far, 0.1);
  return Boolean(cut) && !cut.isStair && y > bowl.shape.floorOf(cut, far) - 0.3 && y < bowl.shape.floorOf(cut, far) + bowl.shape.HEAD;
}

// 三角形のどこかが口の中にかかるか
function touchesGate([a, b, c]) {
  if (!bowl) return false;
  const N = Math.min(24, Math.ceil(Math.max(Math.hypot(...a.map((v, k) => v - b[k])), Math.hypot(...b.map((v, k) => v - c[k])), Math.hypot(...c.map((v, k) => v - a[k]))) / 0.5));
  let inside = 0, all = 0;
  for (let i = 0; i <= N; i++) for (let j = 0; i + j <= N; j++) { all++; inside += isInGate(a.map((v, k) => (v * i + b[k] * j + c[k] * (N - i - j)) / N)); }
  return inside > 0 && inside < all;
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
  if (beside[cell] || isInGate([x, y, z])) return false;
  return !(isPhoto[cell] && y > photo[cell] - NEAR);
}
const kept = [];
function keep(t, depth = 0) {
  const middle = middleOf(t), uses = [middle, ...t.map((p) => p.map((v, axis) => v * 0.85 + middle[axis] * 0.15))].map(isUsed);
  const lengths = t.map((p, k) => Math.hypot(...p.map((v, axis) => v - t[(k + 1) % 3][axis])));
  const longest = lengths.indexOf(Math.max(...lengths));
  const isGate = touchesGate(t);
  if (depth < 16 && lengths[longest] > (isGate ? 0.3 : 1) && (isGate || uses.some((used) => used !== uses[0]))) { // 使う所と使わない所にまたがる三角形は、割って決める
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
  const stair = up > 0.9 && stairs.find((one) => isInStair(one, x, z));
  if (stair && isNosing(stair, t)) look = LOOK.nosing;
  const band = look !== LOOK.floor && look !== LOOK.nosing && Math.abs(up) < 0.95 ? bandAt(x, z) : null;
  if (band && y > band.low - 0.02 && y < band.top + 0.8) look = LOOK.band;
  for (const p of t) {
    const spot = [p[0] - left, p[1] + 5, p[2] - top].map((v) => Math.max(0, Math.round(v * 100))), key = `${spot}/${look}`;
    if (!known.has(key)) { known.set(key, looks.length); positions.push(...spot); looks.push(look); }
    index.push(known.get(key));
  }
}
if (looks.length > 65535) throw new Error(`点が多すぎます：${looks.length}`);
const head = new Int32Array([left, top, width, height, looks.length, index.length, bowl?.rows ?? 0, bowl?.gates.length ?? 0]);
const parts = [head, new Uint16Array(positions), new Uint16Array(index), Uint16Array.from(rise, (v) => Math.round(v * 100)),
  ...(bowl ? [Uint16Array.from(bowl.edge, (v) => Math.round(v * 100)), Uint16Array.from(bowl.rise, (v) => Math.round(v * 100)), Uint16Array.from(bowl.gates.flatMap(({ to, high, wall }) => [to, high, wall]), (v) => Math.round(v * 100))] : []), new Uint8Array(looks), cellKind, room];
const file = deflateSync(Buffer.concat(parts.map((part) => Buffer.from(part.buffer, part.byteOffset, part.byteLength))), { level: 9 });
await writeFile(new URL('model.bin', folder), file);
console.log(`模型の三角形 ${triangles.length} 枚のうち ${index.length / 3} 枚、点 ${looks.length} 個、${width}×${height} m、${(file.length / 1024).toFixed(0)} KB`);
