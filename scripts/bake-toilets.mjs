// 市の公衆トイレの一覧に無い、公園のトイレの位置を、OpenStreetMap から表にする。
//   node scripts/bake-toilets.mjs yokohama/kannai
// 入力：scene.json の toilet.parks（OSM の番号・名前・車いす対応の根拠）
// 出力：areas/<街>/walks/<場所>/toilets.json。このファイルは ODbL（© OpenStreetMap contributors）
//
// 位置は、トイレにいちばん近い、歩けるマスにする。建物の中のもの（開いている時間が施設しだい）は入れない
import { readFile, writeFile } from 'node:fs/promises';
import { createFrame } from '../src/frame.js';
import { decodePng } from '../src/png.js';
import { BLOCKED } from '../src/walk/kinds.js';

const NEAR = 10; // m。これより遠いと、別の所へ案内してしまうので止める
const [city, place] = process.argv[2].split('/');
const folder = new URL(`../areas/${city}/walks/${place}/`, import.meta.url);
const json = async (name) => JSON.parse(await readFile(new URL(name, folder), 'utf8'));
const walk = await json('scene.json'), { left, top, width, height } = await json('map.json'), frame = createFrame(walk);
const file = await readFile(new URL('ground.png', folder)), { data } = await decodePng(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const toilets = [];
for (const { osm, ...rest } of walk.toilet.parks) {
  const res = await fetch(`https://api.openstreetmap.org/api/0.6/${osm}${osm.startsWith('way') ? '/full' : ''}.json`, { headers: { 'User-Agent': 'plateau-3d bake-toilets' } });
  if (!res.ok) throw new Error(`${res.status} ${osm}`);
  const { elements } = await res.json();
  const { tags } = elements.find(({ type, id }) => `${type}/${id}` === osm);
  if (tags.amenity !== 'toilets' || tags.wheelchair !== 'yes') throw new Error(`車いす対応のトイレではなくなっています：${osm}`);
  const points = elements.filter(({ type }) => type === 'node').map(({ lon, lat }) => frame.toLocal(lon, lat, 0));
  const x = points.reduce((sum, point) => sum + point.x, 0) / points.length, z = points.reduce((sum, point) => sum + point.z, 0) / points.length;
  let best = null, away = NEAR;
  for (let row = Math.max(0, Math.floor(z - top - NEAR)); row < Math.min(height, z - top + NEAR); row++) for (let column = Math.max(0, Math.floor(x - left - NEAR)); column < Math.min(width, x - left + NEAR); column++) {
    const far = Math.hypot(left + column + 0.5 - x, top + row + 0.5 - z);
    if (far < away && !(data[(row * width + column) * 3 + 2] & BLOCKED)) { away = far; best = { x: left + column + 0.5, z: top + row + 0.5 }; }
  }
  if (!best) throw new Error(`近くに歩ける所がありません：${osm}`);
  toilets.push({ ...rest, ...best, wheelchair: true });
  console.log(`${rest.name}：トイレから ${away.toFixed(1)} m`);
}
await writeFile(new URL('toilets.json', folder), `[\n${toilets.map((toilet) => JSON.stringify(toilet)).join(',\n')}\n]\n`);
