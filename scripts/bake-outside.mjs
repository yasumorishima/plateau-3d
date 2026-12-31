// 街を歩く画面の範囲のすぐ外にある避難先から、範囲の端までの道のりを表にする（「街ぜんたい」の遠さで、端の近くを数えるため）。
// 使い方：node scripts/bake-outside.mjs yokohama/kannai
// 読むもの：areas/<街>/walks/<場所>/ の scene.json・map.json・outside-buildings.json（範囲の外の津波避難施設。手で作った表）と、地理院の道路中心線・指定緊急避難場所
// 書くもの：同じフォルダの outside.json：[{ name, for, open, hours, at: [x, z], gates: [[x, z, 道のり m], …] }]。gates は、範囲の端で道が入ってくる所
//   unsure が付くのは、位置か、開いているかを確かめられなかった施設（範囲の中のものも含む）。案内や近さには使わず、「わからない」道を分けるためだけに使う
// 道のりは中心線をたどって測る。範囲の中で、画面の計算と 1,268 組を比べると平均 13% 長く出る（近く見せすぎない側）。
import { readFile, writeFile } from 'node:fs/promises';
import { createFrame } from '../src/frame.js';
import { decodePng } from '../src/png.js';
import { BLOCKED, KIND } from '../src/walk/kinds.js';

const LIMIT = 330; // m。「街ぜんたい」のいちばん遠い区分（ゆっくり歩いて 10 分＝318 m）より少し先まで
const STEP = 5; // m。中心線を、この長さの点に切る
const OFF = 60; // m。避難先が、これより道から遠いときは使わない
const GSI = 'https://cyberjapandata.gsi.go.jp/xyz';
const [city, place] = process.argv[2].split('/');
const folder = new URL(`../areas/${city}/walks/${place}/`, import.meta.url);
const json = async (name) => JSON.parse(await readFile(new URL(name, folder), 'utf8'));
const walk = await json('scene.json'), town = await json('map.json'), buildings = await json('outside-buildings.json');
const frame = createFrame(walk);
const right = town.left + town.width, bottom = town.top + town.height;
const isInside = (x, z) => x > town.left + 1 && z > town.top + 1 && x < right - 1 && z < bottom - 1;
const edgeTo = (x, z) => Math.hypot(Math.max(town.left - x, 0, x - right), Math.max(town.top - z, 0, z - bottom));
const localOf = (lon, lat) => { const { x, z } = frame.toLocal(lon, lat, 0); return [x, z]; };

async function tiles(zoom, margin, url) {
  const n = 2 ** zoom, { west, east, north, south } = walk.bounds;
  const column = (lon) => Math.floor((lon + 180) / 360 * n), row = (lat) => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
  const jobs = [];
  for (let x = column(west - margin); x <= column(east + margin); x++) for (let y = row(north + margin); y <= row(south - margin); y++) jobs.push([x, y]);
  const found = await Promise.all(jobs.map(async ([x, y]) => {
    const res = await fetch(`${url}/${zoom}/${x}/${y}.geojson`);
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`${res.status} ${url}/${zoom}/${x}/${y}`);
    return (await res.json()).features;
  }));
  return found.flat();
}

// ---- 歩ける道の網
const nodes = [], links = [], known = new Map();
function nodeAt(x, z) {
  const i = Math.round(x), j = Math.round(z);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const node = known.get(`${i + a},${j + b}`);
    if (node !== undefined && Math.hypot(nodes[node][0] - x, nodes[node][1] - z) < 1) return node;
  }
  known.set(`${i},${j}`, nodes.length);
  links.push([]);
  return nodes.push([x, z]) - 1;
}
for (const { geometry, properties } of await tiles(16, 0.005, `${GSI}/experimental_rdcl`)) {
  if (geometry.type !== 'LineString' || properties.motorway === 1 || properties.rdCtg === '高速自動車国道等') continue;
  const points = geometry.coordinates.map(([lon, lat]) => localOf(lon, lat));
  let from = nodeAt(...points[0]);
  for (let i = 1; i < points.length; i++) {
    const [px, pz] = points[i - 1], [qx, qz] = points[i], count = Math.max(1, Math.ceil(Math.hypot(qx - px, qz - pz) / STEP));
    for (let k = 1; k <= count; k++) {
      const to = nodeAt(px + (qx - px) * k / count, pz + (qz - pz) * k / count);
      if (to === from) continue;
      const length = Math.hypot(nodes[to][0] - nodes[from][0], nodes[to][1] - nodes[from][1]);
      links[from].push([to, length]);
      links[to].push([from, length]);
      from = to;
    }
  }
}
// x, z から、範囲の端で道が入ってくる所までの道のり。範囲の中へは広げない
function gatesFrom(x, z) {
  let start = -1, off = Infinity;
  nodes.forEach(([nx, nz], i) => { const far = Math.hypot(nx - x, nz - z); if (far < off) { off = far; start = i; } });
  if (off > OFF) return null;
  const meters = new Map([[start, off]]), waiting = [[off, start]], gates = [];
  while (waiting.length) {
    let first = 0;
    waiting.forEach(([far], i) => { if (far < waiting[first][0]) first = i; });
    const [[far, node]] = waiting.splice(first, 1);
    if (far > meters.get(node)) continue;
    if (isInside(...nodes[node])) { gates.push([+nodes[node][0].toFixed(1), +nodes[node][1].toFixed(1), Math.round(far)]); continue; }
    for (const [to, length] of links[node]) {
      const total = far + length;
      if (total > LIMIT || total >= (meters.get(to) ?? Infinity)) continue;
      meters.set(to, total);
      waiting.push([total, to]);
    }
  }
  return gates;
}

// ---- 範囲の中で、避難先などの旗と歩いてつながっている所。つながらない入り口（海の向こうの島など）は使わない
const joined = new Uint8Array(town.width * town.height);
{
  const file = await readFile(new URL('ground.png', folder)), { data } = await decodePng(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  const heightOf = (cell) => (data[cell * 3] * 256 + data[cell * 3 + 1]) / 100 - 30;
  const canWalk = (cell) => { const kind = data[cell * 3 + 2]; return !(kind & BLOCKED) && kind !== KIND.water && kind !== KIND.motorway; };
  const cellOf = (x, z) => Math.floor(z - town.top) * town.width + Math.floor(x - town.left);
  const queue = [cellOf(town.stamps[0].x, town.stamps[0].z)];
  joined[queue[0]] = 1;
  for (let k = 0; k < queue.length; k++) {
    const cell = queue[k], column = cell % town.width;
    for (const next of [column ? cell - 1 : -1, column < town.width - 1 ? cell + 1 : -1, cell - town.width, cell + town.width]) {
      if (next < 0 || next >= joined.length || joined[next] || !canWalk(next) || Math.abs(heightOf(next) - heightOf(cell)) > 0.6) continue; // 0.6 m は town.js の STEP と同じ
      joined[next] = 1;
      queue.push(next);
    }
  }
}
const NEAR = 4; // m。route.js と同じ。入り口から、歩ける所を探す広さ
function isJoined([x, z]) {
  for (let b = -NEAR; b <= NEAR; b++) for (let a = -NEAR; a <= NEAR; a++) {
    const column = Math.floor(x + a - town.left), row = Math.floor(z + b - town.top);
    if (column >= 0 && row >= 0 && column < town.width && row < town.height && joined[row * town.width + column]) return true;
  }
  return false;
}

// ---- 範囲の外の避難先
const outside = [];
for (const { id: hazard, shelter } of [...walk.water, walk.land]) {
  for (const { geometry, properties } of await tiles(10, 0.005, `${GSI}/${shelter}`)) {
    const [x, z] = localOf(...geometry.coordinates), far = edgeTo(x, z), name = properties.name.split(/\s/)[0];
    if (!far || far > LIMIT) continue;
    const found = outside.find((spot) => spot.name === name);
    if (!found) outside.push({ name, x, z, for: [hazard] });
    else if (!found.for.includes(hazard)) found.for.push(hazard);
  }
}
for (const { name, at, open, hours } of buildings.facilities) {
  const [x, z] = localOf(...at);
  if (!edgeTo(x, z) || edgeTo(x, z) > LIMIT) { console.log(`使わない（範囲の中か、遠い）：${name}`); continue; }
  outside.push({ name, x, z, for: ['tsunami'], open, hours });
}
const rows = outside.map(({ x, z, ...spot }) => ({ ...spot, at: [Math.round(x), Math.round(z)], gates: gatesFrom(x, z) }));
for (const { name, points, open } of buildings.unsure) rows.push({ name, for: ['tsunami'], open, unsure: true, gates: points.flatMap((at) => gatesFrom(...localOf(...at)) ?? []) });
for (const row of rows) row.gates = row.gates?.filter(isJoined);
for (const { name, gates } of rows) console.log(name, gates ? gates.length ? `入り口 ${gates.length} か所、いちばん近くて ${gates[0][2]} m` : '範囲まで届かない' : '道から遠い');
const used = rows.filter(({ gates }) => gates?.length);
await writeFile(new URL('outside.json', folder), `[\n${used.map((row) => JSON.stringify(row)).join(',\n')}\n]\n`);
console.log(`範囲の外の避難先 ${used.length} か所`);
