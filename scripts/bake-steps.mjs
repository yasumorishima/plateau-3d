// 街を歩く画面の道すじで避ける階段を、OpenStreetMap から表にする。
//   node scripts/bake-steps.mjs yokohama/kannai
// 出力：areas/<街>/walks/<場所>/steps.json：[{ id: OSM の番号, wide: 幅 m, line: [[x, z], …] }]。このファイルは ODbL（© OpenStreetMap contributors）
//
// 使うのは地面の高さの階段だけ。地下・屋内・歩道橋の階段は、画面の地面には無いので外す。
// 幅が書かれていない階段は 3 m とみなす。書かれていない階段や、縁石などの小さな段差は分からない
import { readFile, writeFile } from 'node:fs/promises';
import { createFrame } from '../src/frame.js';
import { decodePng } from '../src/png.js';
import { createSteps, STEPS } from '../src/walk/steps.js';
import { BLOCKED } from '../src/walk/kinds.js';

const SERVER = 'https://overpass.kumi.systems/api/interpreter';
const WIDE = 3; // m
const [city, place] = process.argv[2].split('/');
const folder = new URL(`../areas/${city}/walks/${place}/`, import.meta.url);
const json = async (name) => JSON.parse(await readFile(new URL(name, folder), 'utf8'));
const walk = await json('scene.json'), town = await json('map.json'), frame = createFrame(walk);
const { south, west, north, east } = walk.bounds;
const res = await fetch(`${SERVER}?data=${encodeURIComponent(`[out:json];way[highway=steps](${south},${west},${north},${east});out geom;`)}`, { headers: { 'User-Agent': 'plateau-3d bake-steps' } });
if (!res.ok) throw new Error(`${res.status} ${SERVER}`);
const { elements, osm3s } = await res.json();
const file = await readFile(new URL('ground.png', folder)), { data } = await decodePng(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const isGround = ({ tunnel, bridge, indoor, layer = '0' }) => !tunnel && !bridge && !indoor && Number(layer) === 0;
const round = (v) => Math.round(v * 10) / 10;
const steps = elements.filter(({ tags }) => isGround(tags)).map(({ id, tags, geometry }) => ({
  id,
  wide: Number.parseFloat(tags.width) || WIDE,
  line: geometry.map(({ lon, lat }) => { const { x, z } = frame.toLocal(lon, lat, 0); return [round(x), round(z)]; }),
})).filter((stair) => createSteps(town, [stair]).some((on, cell) => on === STEPS && !(data[cell * 3 + 2] & BLOCKED))); // 建物の中のものは外す
await writeFile(new URL('steps.json', folder), `[\n${steps.map((stair) => JSON.stringify(stair)).join(',\n')}\n]\n`);
console.log(`階段 ${elements.length} 本のうち ${steps.length} 本（${osm3s.timestamp_osm_base} 時点）`);
