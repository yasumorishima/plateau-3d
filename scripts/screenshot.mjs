// ビルドした画面を画面なしブラウザで開き、読み込みが終わるのを待って撮る。
// 使い方：node scripts/screenshot.mjs <URL> <出力先.jpg> [視点の名前]
// playwright-core と Google Chrome が要る（GitHub Actions では .github/workflows/pages.yml が用意する）。
import { chromium } from 'playwright-core';

const [url, output, view] = process.argv.slice(2);
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(300_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url, { waitUntil: 'load' });
  if (view) await page.getByRole('button', { name: view, exact: true }).click();
  // 読み込みが 5 秒続けて止まっているのを待つ
  await page.waitForFunction(() => {
    const text = document.getElementById('status').textContent;
    if (!text || text.startsWith('読み込み中')) globalThis.idleSince = undefined;
    else globalThis.idleSince ??= performance.now();
    return globalThis.idleSince !== undefined && performance.now() - globalThis.idleSince > 5000;
  }, null, { polling: 500 });
  const status = await page.locator('#status').textContent();
  await page.screenshot({ path: output, type: 'jpeg', quality: 85 });
  console.log(`${output}: ${status}`);
  if (errors.length || status.includes('読み込めなかった') || status.includes('省いて')) {
    throw new Error(`画面に問題があります：${[status, ...errors].join(' / ')}`);
  }
} finally {
  await browser.close();
}
