// 手前の建物に隠れて見えないタイルを、決まった視点ごとと飛行の道すじで調べ、一覧にする（1 か所 1〜4 分ほど）。
// 使い方：npm run build && npx vite preview --port 4173 を動かしたまま、
//   CHROME_PATH=... node scripts/find-hidden.mjs tokyo/marunouchi [ほかの場所…]
// 別の URL で動かしているときは、URL=... で渡す。
// 視点・飛行の道すじ・データ・tile_error を変えたら、作り直す（一覧に無いタイルは、ふつうに読まれる）。
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const ids = process.argv.slice(2);
const url = process.env.URL ?? 'http://localhost:4173/';
const MAX_PIXELS = 30; // 高さ 900 の画面で、写るのがこれ以下なら、隠れているとみなす
const FLIGHT_PIXELS = 100; // 飛行では、1 周のどこでもこれ以下しか写らなければ、省く
const FLIGHT_STEP = 2; // 秒。飛行の道すじを、この間隔で調べる
const WAIT = 90_000; // ミリ秒。1 つの視点で建物がそろうのを待つ上限

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  for (const id of ids) await find(id);
} finally {
  await browser.close();
}

async function find(id) {
  const [area, name] = id.split('/');
  // 横に広い画面で調べる（縦の見える範囲は同じなので、スマホの縦長の画面もこの中に入る）。描く細かさは落とす
  const page = await browser.newPage({ viewport: { width: 2400, height: 1200 }, deviceScaleFactor: 0.15 });
  page.setDefaultTimeout(120_000);
  const target = new URL(url);
  for (const [key, value] of [['area', id], ['capture', ''], ['all', '']]) target.searchParams.set(key, value);
  await page.goto(target.href);
  await page.waitForFunction(() => globalThis.capture);
  const { views, seconds, datasets } = await page.evaluate(() => ({ ...globalThis.capture }));

  const hidden = Object.fromEntries(datasets.map((dataset) => [dataset, {}]));
  const counts = [];
  for (let view = 0; view < views; view++) {
    const limit = Date.now() + WAIT;
    while (!await page.evaluate((i) => globalThis.capture.look(i), view)) {
      if (Date.now() > limit) throw new Error(`${id} の ${view + 1} つ目の視点で、建物がそろわない`);
      await page.waitForTimeout(50);
    }
    const seen = await page.evaluate(() => globalThis.capture.countSeen());
    const unseen = seen.filter(([, , pixels]) => pixels <= MAX_PIXELS);
    for (const [i, key] of unseen) hidden[datasets[i]][key] = (hidden[datasets[i]][key] ?? 0) | 1 << view;
    counts.push(`${unseen.length}/${seen.length}`);
  }

  // 飛行：1 周する間に、タイルごとにいちばん大きく写ったときの画素数を調べる
  const largest = new Map();
  for (let time = 0; time < seconds; time += FLIGHT_STEP) {
    const limit = Date.now() + WAIT;
    while (!await page.evaluate((t) => globalThis.capture.draw(t), time)) {
      if (Date.now() > limit) throw new Error(`${id} の飛行の ${time} 秒で、建物がそろわない`);
      await page.waitForTimeout(50);
    }
    for (const [i, key, pixels] of await page.evaluate(() => globalThis.capture.countSeen())) {
      const name = JSON.stringify([i, key]);
      largest.set(name, Math.max(largest.get(name) ?? 0, pixels));
    }
  }
  const small = [...largest].filter(([, pixels]) => pixels <= FLIGHT_PIXELS);
  for (const [name] of small) {
    const [i, key] = JSON.parse(name);
    hidden[datasets[i]][key] = (hidden[datasets[i]][key] ?? 0) | 1 << views;
  }
  counts.push(`飛行 ${small.length}/${largest.size}`);
  await page.close();
  await mkdir(`areas/${area}/hidden`, { recursive: true });
  const found = Object.fromEntries(Object.entries(hidden).filter(([, marks]) => Object.keys(marks).length));
  await writeFile(`areas/${area}/hidden/${name}.json`, `${JSON.stringify(found)}\n`);
  console.log(`${id}：視点ごとの、隠れているタイル／読んだタイル ${counts.join('、')}`);
}
