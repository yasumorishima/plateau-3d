// 街を歩く画面で読む PLATEAU のタイルの一覧（tileset.json）を、縮めて 1 つにまとめる。
//   node scripts/bake-tilesets.mjs yokohama/kannai
// 出力：areas/<街>/walks/<場所>/tilesets.bin（deflate で縮めた JSON。{ 配信 URL: 一覧の中身 }）
//
// 配信元の一覧は圧縮されずに届く（関内の 4 つで 3.45 MB）。中身は変えず、空白だけを除いて縮める。
// 建物の形や写真は入っていない（これまでどおり配信 URL から読む）。配信 URL を変えたら作り直す
import { readFile, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { get } from './readTiles.mjs';

const [city, place] = process.argv[2].split('/');
const root = new URL('../', import.meta.url);
const folder = new URL(`areas/${city}/walks/${place}/`, root);
const json = async (url) => JSON.parse(await readFile(url, 'utf8'));
const walk = await json(new URL('scene.json', folder));
const { datasets } = await json(new URL(`areas/${city}/${walk.datasets_file}`, root));

const lists = {};
let before = 0;
for (const id of [...walk.buildings, walk.roads.fine, walk.furniture]) {
  const { url } = datasets.find((dataset) => dataset.id === id);
  const text = Buffer.from(await get(url));
  before += text.length;
  lists[url] = JSON.parse(text);
}
const file = deflateSync(JSON.stringify(lists), { level: 9 });
await writeFile(new URL('tilesets.bin', folder), file);
console.log(`一覧 ${Object.keys(lists).length} つ、${(before / 1e6).toFixed(2)} MB → ${(file.length / 1e6).toFixed(2)} MB`);
