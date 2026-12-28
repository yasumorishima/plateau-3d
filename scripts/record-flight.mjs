// 「空を飛ぶ」の道すじを 1 コマずつ描いて、連番の画像にする（GPU が無くても、なめらかな動画にできる）。
// 使い方：node scripts/record-flight.mjs <URL> <出力フォルダ> [始まり(秒)] [終わり(秒)] [1 秒のコマ数] [早送りの倍率]
// 秒は動画の中の時刻。始まりと終わりを分けて同時に動かせる（メモリ 16 GB で 2 本まで。4 本では途中で落ちた）。
// 1 周 60 秒ぶん（24 コマ/秒・2.5 倍）で、クラウドでは約 30 分かかる。つなぐ例：
//   ffmpeg -framerate 24 -i work/flight/%05d.jpg -c:v libx264 -crf 21 -pix_fmt yuv420p -movflags +faststart work/flight.mp4
// playwright-core（または playwright）と Chrome / Chromium が要る。CHROME_PATH で場所を指定できる。
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const [url, output, start = '0', end, fps = '24', rate = '1'] = process.argv.slice(2);
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(300_000);
  const target = new URL(url);
  target.searchParams.set('capture', '');
  await page.goto(target.href);
  await page.waitForFunction(() => globalThis.capture);
  // 場所の一覧とボタンは動画に要らない。題名と出典は残す
  await page.addStyleTag({ content: '#places, #status, #fly, .group { display: none !important; }' });
  // 3D の枠が広がり、描く大きさが変わるのを待つ
  await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));

  const loop = await page.evaluate(() => globalThis.capture.seconds) / rate;
  const last = Math.round(Math.min(end ?? loop, loop) * fps);
  for (let frame = Math.round(start * fps); frame < last; frame++) {
    const waited = await page.evaluate(async (seconds) => {
      const { draw } = globalThis.capture;
      const began = performance.now();
      let done = draw(seconds);
      while (!done && performance.now() - began < 240_000) {
        await new Promise((resolve) => { setTimeout(resolve, 50); });
        done = draw(seconds);
      }
      return { ms: Math.round(performance.now() - began), done };
    }, frame / fps * rate);
    if (!waited.done) throw new Error(`コマ ${frame} の読み込みが終わりません`);
    await page.screenshot({ path: `${output}/${String(frame).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 });
    if (frame % 48 === 0) console.log(`${frame} / ${last}（${waited.ms} ms）`);
  }
  const status = await page.locator('#status').textContent();
  console.log(status);
  if (status.includes('読み込めなかった')) throw new Error(status);
} finally {
  await browser.close();
}
