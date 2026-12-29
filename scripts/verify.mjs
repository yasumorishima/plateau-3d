// 画面を実際に操作して確かめる。手順と合格の条件は .claude/skills/verify/SKILL.md。
// 使い方：node scripts/verify.mjs <URL> <出力フォルダ> [pc|phone]
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright-core';

const [url, output, device = 'pc'] = process.argv.slice(2);
// GPU の無い環境（ソフトウェア描画）での上限。実機の目標とは別
const LIMITS = {
  pc: { loadSeconds: 150, memoryGB: 1.5 },
  phone: { loadSeconds: 150, memoryGB: 0.5 },
}[device];
if (!LIMITS) throw new Error('3 つ目は pc か phone');

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? '合格' : '不合格'}  ${name}${detail === '' ? '' : `：${detail}`}`);
};

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  await mkdir(output, { recursive: true });
  const context = await browser.newContext(device === 'phone'
    ? { ...devices['Pixel 7'], deviceScaleFactor: 1 }
    : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(240_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // 画素の読み返しは Brave で値が変わる。使っていないことを数える
  await page.addInitScript(() => {
    globalThis.readbacks = 0;
    for (const { prototype } of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) {
      const original = prototype.getImageData;
      prototype.getImageData = function getImageData(...args) {
        globalThis.readbacks++;
        return original.apply(this, args);
      };
    }
  });

  const status = () => page.locator('#status').textContent();
  const values = async () => JSON.parse(await page.locator('#measure').getAttribute('data-values') ?? '{}');
  const settle = async () => {
    await page.evaluate(() => { globalThis.idleSince = undefined; });
    await page.waitForFunction(() => {
      if (document.getElementById('status').textContent.startsWith('読み込み中')) globalThis.idleSince = undefined;
      else globalThis.idleSince ??= performance.now();
      return globalThis.idleSince !== undefined && performance.now() - globalThis.idleSince > 3000;
    }, null, { polling: 250 });
  };
  const shoot = (name) => page.screenshot({ path: `${output}/${device}-${name}.jpg`, type: 'jpeg', quality: 85 });
  // 3D の枠の中だけを比べる（一覧とボタン、下に出る読み込みの文を避ける）
  let clip;
  const picture = async () => (await page.screenshot({ clip })).toString('base64');
  const healthy = async (name) => {
    const text = await status();
    check(`${name}：建物も地面も欠けていない`, !/読み込めなかった|省いて/.test(text), text);
  };

  const target = new URL(url);
  target.searchParams.set('measure', '');
  await page.goto(target.href);
  await page.locator('#fly').waitFor();
  await settle();
  const stage = await page.locator('#stage').boundingBox();
  clip = { x: Math.round(stage.x), y: Math.round(stage.y), width: Math.floor(stage.width), height: Math.floor(stage.height * 0.75) };
  check('3D の枠が、画面の 3 分の 1 より大きい', stage.width * stage.height > page.viewportSize().width * page.viewportSize().height / 3, `${Math.round(stage.width)}×${Math.round(stage.height)}`);
  const { loadSeconds } = await values();
  check('最初の読み込み', loadSeconds !== null && loadSeconds <= LIMITS.loadSeconds, `${loadSeconds} 秒（上限 ${LIMITS.loadSeconds} 秒）`);
  check('出典が見える', /PLATEAU.*地理院タイル/.test(await page.locator('#credit').textContent()) && await page.locator('#credit').isVisible());

  // 開いた直後は 1 つ目の視点なので、それは最後に回して、毎回ちがう景色と比べる
  const [initial, ...others] = await page.locator('#views button').all();
  let before = await picture();
  let peak = 0;
  for (const button of [...others, initial]) {
    const name = await button.textContent();
    await button.click();
    await settle();
    const now = await picture();
    check(`視点「${name}」：景色が変わり、ボタンが選ばれる`, now !== before && await button.getAttribute('aria-pressed') === 'true');
    before = now;
    await healthy(`視点「${name}」`);
    await shoot(`view-${name}`);
    peak = Math.max(peak, (await values()).memoryGB);
  }

  const chosenLook = () => page.locator('#looks button[aria-pressed=true]').textContent();
  // いまの時間帯のほかを順に押す。飛行は最後の時間帯のまま続ける
  let n = 0;
  for (const button of await page.locator('#looks button[aria-pressed=false]').allTextContents()) {
    const previous = await picture();
    await page.locator('#looks').getByRole('button', { name: button, exact: true }).click();
    await settle();
    check(`時間帯「${button}」：景色とボタンが変わる`, await picture() !== previous && await chosenLook() === button);
    await shoot(`look-${++n}`);
  }
  check('時間帯が 2 つ以上ある', n >= 1, `${n + 1} つ`);

  const fly = page.locator('#fly');
  await fly.click();
  check('「空を飛ぶ」：ボタンが「止まる」に変わる', await fly.textContent() === '止まる');
  await page.waitForFunction(() => JSON.parse(document.getElementById('measure').dataset.values).fps !== null);
  const first = await picture();
  await page.waitForTimeout(2000);
  check('「空を飛ぶ」：景色が動く', await picture() !== first);
  await shoot('flight');
  const flight = await values();
  peak = Math.max(peak, flight.memoryGB);
  check('「空を飛ぶ」：コマ数を測れた', flight.fps > 0, `${flight.fps} コマ/秒、いちばん遅いコマ ${flight.slowestMs} ms`);

  const point = [Math.round(stage.x + stage.width / 2), Math.round(stage.y + stage.height * 0.6)];
  if (device === 'phone') await page.touchscreen.tap(...point);
  else await page.mouse.click(...point);
  check('触れて止まる：ボタンが戻る', await fly.textContent() === '空を飛ぶ');
  await settle();
  const still = await picture();
  await page.waitForTimeout(2000);
  check('触れて止まる：景色が止まる', await picture() === still);
  await healthy('止まったあと');
  await shoot('stopped');

  // 上から見て端まで動かし、そこで地面に寄る。端でも拡大できることと、行けないときの案内を確かめる
  await page.locator('#views button').last().click();
  await settle();
  const notice = () => page.locator('#notice').textContent();
  const [x, top, bottom] = [stage.x + stage.width / 2, stage.y + stage.height * 0.15, stage.y + stage.height * 0.85];
  const cdp = await context.newCDPSession(page);
  // 指 2 本を、それぞれ from から to へ動かす
  const swipe = async (from, to) => {
    const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((point, id) => ({ ...point, id })) });
    await send('touchStart', from);
    for (let i = 1; i <= 5; i++) await send('touchMove', from.map((f, k) => ({ x: f.x + (to[k].x - f.x) * i / 5, y: f.y + (to[k].y - f.y) * i / 5 })));
    await send('touchEnd', []);
  };
  const fingers = (gap, y) => [{ x: x - gap, y }, { x: x + gap, y }];
  const move = {
    phone: () => swipe(fingers(40, top), fingers(40, bottom)),
    async pc() {
      await page.mouse.move(x, top);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(x, bottom, { steps: 5 });
      await page.mouse.up({ button: 'right' });
    },
  }[device];
  const zoomIn = {
    phone: () => swipe(fingers(20, (top + bottom) / 2), fingers(150, (top + bottom) / 2)),
    async pc() {
      await page.mouse.move(x, (top + bottom) / 2);
      await page.mouse.wheel(0, -400);
    },
  }[device];
  // 案内が出るまで繰り返し、かかった回数を返す
  const until = async (action, message, most) => {
    for (let count = 1; count <= most; count++) {
      await action();
      await page.waitForTimeout(400);
      if ((await notice()).startsWith(message)) return count;
    }
    return null;
  };
  const moves = await until(move, 'ここが端です', 20);
  check('端まで動かすと、行けないと案内が出る', moves !== null, `${moves} 回`);
  const zooms = await until(zoomIn, 'これ以上は近づけません', 40);
  check('端でも地面の近くまで拡大でき、限界で案内が出る', zooms !== null, `${zooms} 回`);
  await settle();
  await shoot('edge');
  peak = Math.max(peak, (await values()).memoryGB);

  check('建物のメモリ', peak <= LIMITS.memoryGB, `最大 ${peak} GB（上限 ${LIMITS.memoryGB} GB）`);
  const readbacks = await page.evaluate(() => globalThis.readbacks);
  check('画素の読み返しを使っていない', readbacks === 0, `${readbacks} 回`);

  // ほかの場所へ移る。題名が変わり、時間帯は引き継がれる
  const title = await page.title();
  const look = await chosenLook();
  if (device === 'phone') await page.locator('#change').click();
  const placeLinks = page.locator('#regions a');
  check('場所の一覧：地方ごとに並び、いまの場所が 1 つ選ばれている', await page.locator('#regions h2').count() > 1
    && await page.locator('#regions a[aria-current]').count() === 1, `${await placeLinks.count()} か所`);
  await shoot('places');
  await page.locator('#regions a:not([aria-current])').first().click();
  await page.waitForFunction((old) => document.title && document.title !== 'plateau-3d' && document.title !== old, title);
  await page.locator('#looks button[aria-pressed=true]').waitFor();
  check('場所の切り替え：題名が変わり、時間帯を引き継ぐ', await chosenLook() === look, await page.title());

  check('画面のエラーが無い', errors.length === 0, errors.join(' / '));

  const failed = checks.filter(({ ok }) => !ok).length;
  await writeFile(`${output}/${device}-result.json`, JSON.stringify({ url, device, loadSeconds, ...flight, memoryGB: peak, checks }, null, 2));
  console.log(failed ? `不合格 ${failed} 件 / ${checks.length} 件` : `すべて合格（${checks.length} 件）`);
  if (failed) process.exitCode = 1;
} finally {
  await browser.close();
}
