// 写真の無い建物の色が、部品の中で 1 つの灰色になっていないタイルを調べ、データの一覧（areas/<街>/datasets_<年度>.json）の
// mixed_colors に書く。ここに無いタイルでは、色を 1 点分だけ受け取る（src/fetchTile.js）。mixed_colors が無いデータでは、色を全部受け取る。
// 使い方：node scripts/find-mixed-colors.mjs yokohama [ほかの街…]（場面で使うデータの、すべてのタイルを調べる）
// データを足したり替えたりしたら、調べ直す。
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fetchPart, plainNumbers, readGray, readLayout } from '../src/fetchTile.js';
import { tileKey } from '../src/hiddenTiles.js';

const AT_ONCE = 16;
const TRIES = 4; // 配信元がまれに受け取りを断るので、頼み直す

for (const area of process.argv.slice(2)) {
  const scenes = await Promise.all((await readdir(`areas/${area}/scenes`)).map((name) => readJson(`areas/${area}/scenes/${name}`)));
  for (const file of new Set(scenes.map((scene) => scene.datasets_file))) {
    const used = new Set(scenes.filter((scene) => scene.datasets_file === file).flatMap((scene) => scene.dataset_ids));
    const path = `areas/${area}/${file}`;
    const catalog = await readJson(path);
    for (const dataset of catalog.datasets) {
      if (!used.has(dataset.id) || dataset.gzip) continue;
      const tiles = (await listTiles(dataset.url)).filter((url) => /\.b3dm$/.test(url));
      if (!tiles.length) continue;
      const mixed = [];
      const work = tiles.values();
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (const url of work) if (!await retry(() => isOneGray(url))) mixed.push(tileKey({ content: { uri: url } }));
      }));
      dataset.mixed_colors = mixed.sort();
      console.log(`${area} ${dataset.id}：タイル ${tiles.length}、1 つの灰色でないもの ${mixed.length}`);
    }
    await writeFile(path, `${JSON.stringify(catalog, null, 2)}\n`);
  }
}

async function isOneGray(url) {
  const layout = await readLayout(url, {});
  for (const part of layout.json.meshes.flatMap((mesh) => mesh.primitives)) {
    const numbers = plainNumbers(part, layout);
    if (!numbers?.onlyColor) continue;
    const { start, count, rest } = numbers;
    // 色は、この範囲のどこかから 12 × count バイト続く。前後がどう分かれていても、間はすべて色
    const from = start + count * 24, size = count * 12;
    const { bytes } = await fetchPart(url, {}, from, from + size + rest);
    const gray = readGray(bytes.slice(size - 12, size));
    if (gray === null) return false;
    // 確かに色である所の全部が、同じ 4 バイトのくり返しか
    for (let i = rest; i < size - 4; i++) if (bytes[i] !== bytes[i + 4]) return false;
    // はみ出す所も含めて、同じくり返しが 12 × count バイト続いているか
    let first = rest, last = Math.min(rest, size - 4);
    while (first > 0 && bytes[first - 1] === bytes[first + 3]) first--;
    while (last + 4 < bytes.length && bytes[last] === bytes[last + 4]) last++;
    if (last + 4 - first < size) return false;
  }
  return true;
}

async function listTiles(url) {
  const found = [];
  const visit = async (address) => {
    const waiting = [(await readJson(address)).root];
    for (const tile of waiting) {
      const uri = tile.content?.uri ?? tile.content?.url;
      if (uri) {
        const target = new URL(uri, address).href;
        if (/\.json$/.test(target)) await visit(target);
        else found.push(target);
      }
      waiting.push(...tile.children ?? []);
    }
  };
  await visit(url);
  return found;
}

function readJson(place) {
  if (!/^https/.test(place)) return readFile(place, 'utf8').then(JSON.parse);
  return retry(async () => {
    const response = await fetch(place);
    if (!response.ok) throw new Error(`${place} を読めない（${response.status}）`);
    return response.json();
  });
}

async function retry(run) {
  for (let count = 1; ; count++) {
    try {
      return await run();
    } catch (error) {
      if (count === TRIES) throw error;
      await new Promise((resolve) => { setTimeout(resolve, 1000 * count); });
    }
  }
}
