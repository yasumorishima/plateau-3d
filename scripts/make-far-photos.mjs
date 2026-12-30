// 決まった視点からも飛行の道すじからも遠い建物の写真を、小さく縮めて 1 つのファイルにまとめる（1 か所 1 分ほど）。
// 使い方：npm run build && npx vite preview --port 4173 を動かしたまま、
//   CHROME_PATH=... node scripts/make-far-photos.mjs tokyo/marunouchi [ほかの場所…]
// 別の URL で動かしているときは、URL=... で渡す。
// 視点・飛行の道すじ・データ・tile_error を変えたら、作り直す（一覧に無いタイルは、写真もふつうに読まれる）。
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const ids = process.argv.slice(2);
const url = process.env.URL ?? 'http://localhost:4173/';
// いちばん近づいたときの距離（m）ごとの、縮めた写真の長い辺（画素）。どれよりも近い建物は、対象にしない
const SIZES = [[1200, 128], [600, 512]];
const QUALITY = 0.6;
const WORTH = 100_000; // バイト。1 枚で減るのがこれ以下なら、入れない
const WORTH_TIMES = 20; // 減るのが、縮めた写真の大きさのこの倍数より小さければ、入れない
const WORTH_ALL = 10_000_000; // バイト。1 か所で減るのがこれ以下なら、ファイルを作らない

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  for (const id of ids) await make(id);
} finally {
  await browser.close();
}

async function make(id) {
  const [area, name] = id.split('/');
  // 大きい画面ほど細かいタイルを使うので、大きめの画面で調べる。描く細かさは落とす
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 0.15 });
  page.setDefaultTimeout(120_000);
  const target = new URL(url);
  for (const [key, value] of [['area', id], ['capture', ''], ['all', '']]) target.searchParams.set(key, value);
  // どのタイルを使うかは、建物そのものを受け取らなくても分かる
  await page.route(/\.b3dm$/, (route) => route.abort());
  await page.goto(target.href);
  await page.waitForFunction(() => globalThis.capture);
  const tiles = await page.evaluate(async () => {
    const { capture } = globalThis;
    const found = new Map();
    const look = async (draw, times) => {
      for (let i = 0; i < times; i++) {
        draw();
        await new Promise((resolve) => { setTimeout(resolve, 60); });
      }
      for (const [dataset, key, address, distance] of await capture.tilesInUse()) {
        const known = found.get(address);
        found.set(address, { dataset: capture.datasets[dataset], key, address, nearest: Math.min(distance, known?.nearest ?? Infinity) });
      }
    };
    for (let i = 0; i < capture.views; i++) await look(() => capture.look(i), 40);
    for (let t = 0; t < capture.seconds; t++) await look(() => capture.draw(t), 3);
    return [...found.values()];
  });
  await page.unrouteAll();

  const sizeAt = (nearest) => SIZES.find(([distance]) => nearest >= distance)?.[1];
  const far = tiles.filter(({ nearest }) => sizeAt(nearest));
  const index = {}, photos = [];
  let at = 0, saved = 0;
  const work = far.values();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (const tile of work) {
      const result = await shrink(page, tile.address, sizeAt(tile.nearest));
      if (!result) continue;
      const photo = Buffer.from(result.photo, 'base64');
      if (result.saved < Math.max(WORTH, photo.length * WORTH_TIMES)) continue;
      (index[tile.dataset] ??= {})[tile.key] = [...result.place, at, at + photo.length, Math.floor(tile.nearest)];
      photos.push(photo);
      at += photo.length;
      saved += result.saved;
    }
  }));
  await page.close();
  const result = `${id}：使うタイル ${tiles.length}、遠いもの ${far.length}、縮めた写真 ${photos.length} 枚 ${Math.round(at / 1000)} KB、減る通信量 ${Math.round(saved / 1e6)} MB`;
  if (saved < WORTH_ALL) {
    console.log(`${result}（少ないので作らない）`);
    return;
  }
  const text = Buffer.from(JSON.stringify(index));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(text.length);
  await mkdir(`areas/${area}/far`, { recursive: true });
  await writeFile(`areas/${area}/far/${name}.bin`, Buffer.concat([size, text, ...photos]));
  console.log(result);
}

// 配信元がまれに受け取りを断るので、頼み直す。それでもだめなら、この写真は入れない
async function shrink(page, address, longest) {
  for (let count = 1; ; count++) {
    try {
      return await page.evaluate((values) => globalThis.capture.shrinkPhoto(...values), [address, longest, QUALITY]);
    } catch (error) {
      if (count === 3) {
        console.warn(`入れなかった写真：${address}（${error.message.split('\n')[0]}）`);
        return null;
      }
      await page.waitForTimeout(1000 * count);
    }
  }
}
