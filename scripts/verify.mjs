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
  // 地図の部分だけを比べる（左上の枠と下の出典を避ける）
  const { width, height } = page.viewportSize();
  const clip = { x: 0, y: Math.round(height * 0.4), width, height: Math.round(height * 0.4) };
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
  const { loadSeconds } = await values();
  check('最初の読み込み', loadSeconds !== null && loadSeconds <= LIMITS.loadSeconds, `${loadSeconds} 秒（上限 ${LIMITS.loadSeconds} 秒）`);
  check('出典が見える', /PLATEAU.*地理院タイル/.test(await page.locator('#credit').textContent()) && await page.locator('#credit').isVisible());

  // 開いた直後は 1 つ目の視点なので、それは最後に回して、毎回ちがう景色と比べる
  const [initial, ...others] = await page.locator('#views button:not(#fly, #look, #place)').all();
  let before = await picture();
  let peak = 0;
  for (const button of [...others, initial]) {
    const name = await button.textContent();
    await button.click();
    await settle();
    const now = await picture();
    check(`視点「${name}」：景色が変わる`, now !== before);
    before = now;
    await healthy(`視点「${name}」`);
    await shoot(`view-${name}`);
    peak = Math.max(peak, (await values()).memoryGB);
  }

  const look = page.locator('#look');
  // 昼に戻る手前まで順に押す。飛行は最後の時間帯のまま続ける
  for (let n = 1; !(await look.textContent()).startsWith('昼'); n++) {
    const label = await look.textContent();
    const previous = await picture();
    await look.click();
    await settle();
    check(`時間帯「${label}」：景色とボタンが変わる`, await picture() !== previous && await look.textContent() !== label);
    await shoot(`look-${n}`);
  }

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

  const point = [Math.round(width / 2), Math.round(height * 0.6)];
  if (device === 'phone') await page.touchscreen.tap(...point);
  else await page.mouse.click(...point);
  check('触れて止まる：ボタンが戻る', await fly.textContent() === '空を飛ぶ');
  await settle();
  const still = await picture();
  await page.waitForTimeout(2000);
  check('触れて止まる：景色が止まる', await picture() === still);
  await healthy('止まったあと');
  await shoot('stopped');

  check('建物のメモリ', peak <= LIMITS.memoryGB, `最大 ${peak} GB（上限 ${LIMITS.memoryGB} GB）`);
  const readbacks = await page.evaluate(() => globalThis.readbacks);
  check('画素の読み返しを使っていない', readbacks === 0, `${readbacks} 回`);

  // ほかの場所へ移る。題名が変わり、時間帯は引き継がれる
  const title = await page.title();
  const nextLook = await look.textContent();
  const place = page.locator('#place');
  const current = await place.inputValue();
  await place.selectOption(await place.evaluate(({ options }, now) => [...options].find((o) => o.value !== now).value, current));
  await page.waitForFunction((old) => document.title && document.title !== old, title);
  await page.waitForFunction(() => document.querySelector('#look'));
  check('場所の切り替え：題名が変わり、時間帯を引き継ぐ', await look.textContent() === nextLook, await page.title());

  check('画面のエラーが無い', errors.length === 0, errors.join(' / '));

  const failed = checks.filter(({ ok }) => !ok).length;
  await writeFile(`${output}/${device}-result.json`, JSON.stringify({ url, device, loadSeconds, ...flight, memoryGB: peak, checks }, null, 2));
  console.log(failed ? `不合格 ${failed} 件 / ${checks.length} 件` : `すべて合格（${checks.length} 件）`);
  if (failed) process.exitCode = 1;
} finally {
  await browser.close();
}
