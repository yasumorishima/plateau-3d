// 街を歩く画面（walk.html）を実際に操作して確かめる。手順と合格の条件は .claude/skills/verify/SKILL.md。
// 使い方：node scripts/verify-walk.mjs <URL（walk.html まで）> <出力フォルダ> [pc|phone]
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright-core';

const [url, output, device = 'phone'] = process.argv.slice(2);
// 歩き出せるまでの秒数と通信量の上限（GPU の無いクラウド）
const LIMITS = { phone: { seconds: 60, megabytes: 20 }, pc: { seconds: 60, megabytes: 50 } }[device];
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
  const context = await browser.newContext(device === 'phone' ? { ...devices['Pixel 7'], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const errors = [];
  let bytes = 0, wholes = 0; // wholes は、要る所だけでなく、丸ごと受け取ったタイル
  const sizes = []; // 数え終わっていない通信。数える前に待たないと、終わりぎわの分が抜ける
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`${message.text().slice(0, 200)} ${message.location().url}`); });
  context.on('requestfinished', (request) => { if (/\.b3dm/.test(request.url()) && !request.headers().range) wholes++; sizes.push(request.sizes().then(({ responseBodySize }) => { bytes += responseBodySize; }, () => { /* 閉じた後 */ })); });
  await page.addInitScript(() => {
    globalThis.readbacks = 0;
    for (const { prototype } of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) {
      const original = prototype.getImageData;
      prototype.getImageData = function getImageData(...args) { globalThis.readbacks++; return original.apply(this, args); };
    }
  });
  const shot = (name) => page.screenshot({ path: `${output}/walk-${device}-${name}.jpg`, quality: 85 });
  const state = () => page.evaluate(() => globalThis.capture.state());
  const settle = async () => {
    await page.waitForTimeout(500);
    await page.waitForFunction(() => !globalThis.capture.isLoading(), null, { timeout: 30_000 }).catch(() => console.log('（まだ読み込み中のまま進む）'));
    await page.waitForTimeout(500);
  };
  // スマホでは、選ぶたびに枠が閉じる。枠の中を使う前に開く
  const reveal = async () => { if (device === 'phone' && !await page.locator('#bottom').isVisible()) await page.click('#menu'); };
  const press = async (name) => { await reveal(); await page.getByRole('button', { name, exact: true }).click(); };
  const tab = async (name) => { await reveal(); await page.getByRole('tab', { name }).click(); };
  const sheet = async () => { await reveal(); return page.locator('#bottom').boundingBox(); };

  // 1. 歩き出せるまで
  const opened = Date.now();
  const link = new URL(url);
  link.searchParams.set('capture', '');
  await page.goto(link.href);
  await page.waitForFunction(() => !document.getElementById('start').disabled);
  const seconds = (Date.now() - opened) / 1000, left = await page.evaluate(() => globalThis.capture.countWaiting(300));
  await Promise.all(sizes);
  const megabytes = bytes / 1e6;
  check('歩き出せるまでの時間', seconds <= LIMITS.seconds, `${seconds.toFixed(1)} 秒（上限 ${LIMITS.seconds}）`);
  check('歩き出せるまでの通信量', megabytes <= LIMITS.megabytes, `${megabytes.toFixed(1)} MB（上限 ${LIMITS.megabytes}）`);
  check('建物のタイルは、要る所だけを受け取る', wholes <= 12, `丸ごと受け取ったタイル ${wholes}（道は、いつも丸ごと）`);
  check('歩き出せるとき、300 m 以内がそろっている', left === 0, `まだのタイル ${left}`);
  check('始める前に「あくまで参考」が出る', (await page.locator('#intro-reference').innerText()).includes('避難の判断には使わず'));
  // ふりがな：何も選ばなければ付いていて、消せる。画面の漢字には、どれも付いている（出典の行は除く）
  const bare = () => page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), found = [];
    while (walker.nextNode()) if (/[一-龠々]/.test(walker.currentNode.data) && !walker.currentNode.parentElement.closest('ruby, script, style, [data-plain]')) found.push(walker.currentNode.data.trim());
    return found;
  });
  const readingSeen = () => page.evaluate(() => getComputedStyle(document.querySelector('#intro rt')).display !== 'none');
  const shownFirst = await readingSeen();
  await page.click('#intro .furigana');
  const hidden = !await readingSeen();
  await page.click('#intro .furigana');
  check('ふりがなが始めから付いていて、消したり付けたりできる', shownFirst && hidden && await readingSeen());
  const plainWords = await bare();
  check('始める前の画面の漢字に、ふりがながある', !plainWords.length, plainWords.slice(0, 3).join('、'));
  if (device === 'phone') {
    const size = page.viewportSize();
    await page.setViewportSize({ width: 360, height: 640 });
    const button = await page.locator('#start').boundingBox(), words = await page.locator('#intro-reference').boundingBox();
    check('小さいスマホでも、始めるボタンと注意書きがそのまま見える', button.y + button.height <= 640 && words.y >= 0 && words.y + words.height <= button.y, `ボタンの下端 ${Math.round(button.y + button.height)} px（画面 640 px）`);
    await page.setViewportSize(size);
  }
  await page.click('#start');
  await settle();
  await page.waitForFunction(() => globalThis.capture.route()?.arrows > 0, null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const firstArrow = await page.evaluate(() => {
    const { points } = globalThis.capture.route();
    let rest = 8, [x, z] = points[0];
    for (const [nx, nz] of points.slice(1)) {
      const length = Math.hypot(nx - x, nz - z), far = Math.min(rest, length);
      if (length) [x, z] = [x + (nx - x) * far / length, z + (nz - z) * far / length];
      rest -= far;
      if (rest <= 0) break;
    }
    return globalThis.capture.onScreen(x, z);
  });
  const middle = page.viewportSize().width / 2;
  check('歩きはじめから、道すじの方を向いている', firstArrow && Math.abs(firstArrow.x - middle) < middle * 0.6, firstArrow && `8 m 先 ${firstArrow.x.toFixed(0)}, ${firstArrow.y.toFixed(0)} px`);
  await shot('start');

  // 2. 歩く（スマホは、いちばん下の帯に親指を置く）
  const topOf = (id) => page.locator(id).evaluate((element) => element.getBoundingClientRect().top);
  const heroAt = () => page.evaluate(() => { const { x, z } = globalThis.capture.state(); return globalThis.capture.onScreen(x, z); });
  const before = await state();
  if (device === 'phone') {
    const session = await context.newCDPSession(page);
    const touch = (type, x, y) => session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const pad = await page.locator('#pad').boundingBox();
    const thumb = { x: pad.x + pad.width / 2, y: pad.y + pad.height / 2 };
    await touch('touchStart', thumb.x, thumb.y);
    await touch('touchMove', thumb.x, thumb.y - 40);
    await page.waitForTimeout(4000);
    await shot('walking');
    check('歩く指が、主人公より下の帯に収まる', await topOf('#dock') > (await heroAt()).y + 60 && !(await page.locator('#bottom').isVisible()), `指 ${(thumb.y - 40).toFixed(0)}～${thumb.y.toFixed(0)} px、主人公 ${(await heroAt()).y.toFixed(0)} px、画面の高さ ${page.viewportSize().height} px`);
    check('歩く間も、「あくまで参考」が見えている', await page.locator('#reference').isVisible());
    check('歩く間も、出典が見えている', await page.locator('#credit').isVisible());
    await touch('touchEnd');
  } else {
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(4000);
    await page.keyboard.up('ArrowUp');
  }
  const after = await state();
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  check('操作すると歩く', moved > 3, `${moved.toFixed(1)} m`);
  await page.waitForTimeout(600);
  const rest = await state();
  check('手を離すと止まる', Math.hypot(rest.x - after.x, rest.z - after.z) < 1.5);

  if (device === 'phone') await page.click('#menu');

  // 3. 水の想定：同じ場所で 3 種類を出し、深さの表示が、元の表の値と合うか
  await tab('災害の想定');
  const facts = await page.evaluate(({ x, z }) => globalThis.capture.facts(x, z), rest);
  for (const [name, depth, button] of facts) {
    await press(button);
    await page.waitForFunction(() => globalThis.capture.state().rise >= 1);
    await page.waitForTimeout(400);
    const text = await page.locator('#depth-value').textContent();
    const words = await page.locator('#depth-words').textContent();
    check(`${name}の深さの表示`, Math.abs(parseFloat(text) - depth) <= 0.051, `${text}（${words}）`);
    if (name === facts[0][0]) await shot('water');
  }
  await press(facts[0][2]);
  check('水を出すと、行き先が避難場所になる', await page.locator('#goal-shelter').getAttribute('aria-pressed') === 'true', await page.locator('#goal-name').textContent());

  if (device === 'phone') {
    const size = page.viewportSize();
    await page.setViewportSize({ width: 360, height: 640 });
    await page.waitForTimeout(1500);
    const open = await topOf('#dock') - await page.locator('#goal').evaluate((element) => element.getBoundingClientRect().bottom);
    check('小さいスマホでも、津波を選んだあとに街が見える', open >= 180, `枠の間 ${Math.round(open)} px（180 px 以上）`);
    await shot('small');
    await page.setViewportSize(size);
    await page.waitForTimeout(800);
  }

  // 避難先までの道すじ：矢印が出て、建物を通らず、途中まで進むと短くなる
  await page.waitForFunction(() => globalThis.capture.route()?.arrows > 0);
  const route = await page.evaluate(() => globalThis.capture.route());
  const straight = Math.hypot(route.points.at(-1)[0] - route.points[0][0], route.points.at(-1)[1] - route.points[0][1]);
  check('避難先までの道すじが出る', route.meters >= straight - 1 && route.meters < straight * 4, `${route.goal} まで ${route.meters.toFixed(0)} m（まっすぐ ${straight.toFixed(0)} m）、矢印 ${route.arrows} 個、途中の水 最大 ${route.deepest.toFixed(1)} m`);
  const label = `${await page.locator('#goal-far').textContent()}・途中の最大 ${await page.locator('#way-value').textContent()}`;
  check('道のりと途中の水の深さが出る', /^\d+ m・約 \d+ 分/.test(label) && /最大 [\d.]+ m/.test(label) && await page.locator('#way').isVisible(), label);
  check('避難経路ではないことが、下の帯に出る', await page.locator('#reference').isVisible() && (await page.locator('#reference').innerText()).includes('市の避難経路ではありません'));
  const cautions = await page.evaluate(() => [...document.querySelectorAll('#hud *')].filter((element) => element.checkVisibility() && [...element.childNodes].some((node) => node.nodeType === 3 && node.data.includes('あくまで'))).length);
  check('「あくまで参考」は、画面に 1 回だけ出る', cautions === 1, `${cautions} 回`);
  if (device === 'phone') check('災害を選ぶと、枠が閉じて街が見える', !await page.locator('#bottom').isVisible() && await page.locator('#menu').innerText() === 'えらぶ');
  // 行き先を選ぶと、道すじの進む方を向く：いったん後ろを向けてから、選び直す
  await page.evaluate(({ x, z, ahead }) => globalThis.capture.place(x, z, Math.atan2(-(ahead[0] - x), -(ahead[1] - z)) + Math.PI), { ...rest, ahead: route.points[1] });
  await press(facts[0][2]);
  await page.waitForTimeout(3000);
  const ahead = await page.evaluate(() => {
    // 道なりに 8 m 先。角がすぐ先にあると、最初の区切りの端では横にずれる
    const { points } = globalThis.capture.route();
    let rest = 8, [x, z] = points[0];
    for (const [nx, nz] of points.slice(1)) {
      const length = Math.hypot(nx - x, nz - z), far = Math.min(rest, length);
      if (length) [x, z] = [x + (nx - x) * far / length, z + (nz - z) * far / length];
      rest -= far;
      if (rest <= 0) break;
    }
    return globalThis.capture.onScreen(x, z);
  });
  const free = [await page.locator('#goal').evaluate((element) => element.getBoundingClientRect().bottom), await topOf('#dock')];
  check('行き先を選ぶと、道すじが前に見える', ahead && ahead.x > 0 && ahead.x < page.viewportSize().width && ahead.y > free[0] && ahead.y < (await heroAt()).y, ahead && `8 m 先の矢印 ${ahead.x.toFixed(0)}, ${ahead.y.toFixed(0)} px（枠の間 ${free.map((value) => value.toFixed(0)).join('～')}）`);
  check('道すじが建物を通らない', await page.evaluate((points) => points.slice(1).every(([x, z], i) => {
    const [px, pz] = points[i], steps = Math.ceil(Math.hypot(x - px, z - pz) * 2);
    return Array.from({ length: steps }, (_, k) => (k + 1) / steps).every((t) => !globalThis.capture.isBuilding(px + (x - px) * t, pz + (z - pz) * t));
  }), route.points.slice(1)));
  await shot('route');

  // 4. 上から見る
  await page.waitForTimeout(6500);
  await page.click('#bird');
  await settle();
  await shot('above');
  await page.click('#bird');

  const spots = await page.evaluate(() => globalThis.capture.spots);
  // 高速道路（KIND.motorway）は歩けない所にしてある。行き先の旗も、その上に立たない
  const onMotorway = await page.evaluate((all) => all.filter(({ x, z }) => globalThis.capture.kindAt(x, z) === 6).map(({ name }) => name), spots);
  check('行き先の旗が、高速道路の上に立っていない', spots.length > 20 && !onMotorway.length, onMotorway.join('、') || `${spots.length} か所`);
  const go = (spot) => page.evaluate(({ x, z }) => globalThis.capture.place(x, z, 0), spot);

  // 津波：最大の波は後から来ることと、ゆっくり歩く時間
  await tab('災害の想定');
  await press(facts[0][2]);
  await page.waitForTimeout(1500);
  const warning = await page.locator('#water-warning').innerText(), far = await page.locator('#goal-far').innerText();
  const [quick, slow] = (far.match(/約 (\d+) 分（ゆっくり (\d+) 分/) ?? []).slice(1).map(Number);
  check('津波では、最大の波は後から来ることを出す', warning.includes('後から来ます') && (device !== 'phone' || (await page.locator('#notice').innerText()).includes('後から来ます')), warning);
  check('避難先まで、ゆっくり歩く時間も出る', slow > quick, far);
  await shot('warning');
  if (device === 'phone') {
    const box = await sheet();
    check('津波でも、下の枠が高すぎない', box.height <= 230, `${Math.round(box.height)} px（上限 230）`);
  }

  // 模型から作った球場の外側：地面からスロープを上って、2 階の通路まで歩ける。道すじは、通路を近道に使わない
  const climbed = await page.evaluate(() => {
    const { capture } = globalThis, before = capture.state(), height = (x, z) => { capture.place(x, z, 0); return capture.state().y; };
    const spots = [[74, 380], [87, 386], [103, 394], [120, 403], [150, 419]];
    const heights = spots.map(([x, z]) => height(x, z));
    capture.place(before.x, before.z, 0); // この先の検査は、元の場所から続ける
    return { decks: spots.map(([x, z]) => capture.isOnDeck(x, z)), heights };
  });
  check('球場のスロープを上ると、2 階の通路に着く', climbed.decks.slice(1).every(Boolean) && climbed.heights[0] < 2.5 && climbed.heights.at(-1) > 7.5 && climbed.heights.every((y, i, all) => !i || y >= all[i - 1] - 0.1), climbed.heights.map((y) => y.toFixed(1)).join(' → '));

  // 球場の階段：どれも、下から上の端まで 1 歩ずつ上れる。階段の外の段差は、いままでどおり越えない
  const stairs = await page.evaluate(() => (globalThis.capture.stairs ?? []).map(({ from, to, high }) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]), steps = Math.ceil((length + 3) / 0.25);
    const at = (k) => { const far = -1.5 + k * 0.25; return { x: from[0] + (to[0] - from[0]) * far / length, z: from[1] + (to[1] - from[1]) * far / length }; };
    let stuck = null;
    for (let k = 1; k <= steps && stuck === null; k++) if (!globalThis.capture.canStep(at(k - 1), at(k).x, at(k).z)) stuck = k * 0.25 - 1.5;
    return { stuck, top: globalThis.capture.heightAt(at(steps).x, at(steps).z), high };
  }));
  check('球場の階段を、下から上まで上れる', stairs.length === 7 && stairs.every(({ stuck, top, high }) => stuck === null && Math.abs(top - high) < 1.2), stairs.map(({ stuck, top }) => (stuck === null ? `${top.toFixed(1)} m` : `${stuck} m で止まる`)).join('、'));

  // 階段の決まり（高さ 3 m 以内ごとの踊り場など。長さの足りない 1 本は踊り場が 1 つ）と、途中に立ったときの足もと。真ん中の手すりに体が重ならない
  const shapes = await page.evaluate(() => globalThis.capture.stairShapes.map(({ low, high, riser, tread, landings, hasMiddle }) => ({ flight: (high - low) / (landings + 1), riser, tread, hasMiddle })));
  check('球場の階段に、踊り場と手すりがある', shapes.length === 9 && shapes.filter(({ flight }) => flight <= 3).length === 8 && shapes.every(({ riser, tread, flight }) => riser <= 0.1801 && tread >= 0.21 && flight < 4) && shapes.filter(({ hasMiddle }) => hasMiddle).length === 4, shapes.map(({ flight }) => `${flight.toFixed(1)} m`).join('・'));
  const footings = [];
  for (let i = 0; i < shapes.length; i++) {
    await page.evaluate((i) => { const { spot, length } = globalThis.capture.stairShapes[i], [x, , z] = spot(length * 0.45, 0.1, 0); globalThis.capture.place(x, z, 0); }, i);
    await page.waitForTimeout(1200);
    footings.push(await page.evaluate((i) => { const { locate, noseAt } = globalThis.capture.stairShapes[i], { x, y, z } = globalThis.capture.footAt(), [along, side] = locate(x, z); return { gap: y - noseAt(along), side: Math.abs(side) }; }, i));
  }
  // 通れるかは、いまいる床（客席は上の床）で変わるので、球場の外に戻してから調べる
  await page.evaluate(() => { const [x, , z] = globalThis.capture.stairShapes[0].spot(-2, 0, 0); globalThis.capture.place(x, z, 0); });
  const besides = await page.evaluate(() => globalThis.capture.stairShapes.flatMap(({ length, spot }, i) => [-0.8, 0.8].filter((side) => {
    const at = (along) => { const [x, , z] = spot(along, side, 0); return { x, z }; };
    for (let along = -1; along < length + 1.5; along += 0.25) { const to = at(along + 0.25); if (!globalThis.capture.canStep(at(along), to.x, to.z)) return true; }
    return false;
  }).map((side) => `${i + 1} 本目の ${side} m`)));
  check('階段の左右の端も、下から上まで上れる', !besides.length, besides.join('・') || `${shapes.length} 本`);
  check('階段で足もとが段に合い、真ん中の手すりをよける', footings.every(({ gap, side }, i) => Math.abs(gap) < 0.05 && (!shapes[i].hasMiddle || side > 0.35)), footings.map(({ gap, side }) => `${(gap * 100).toFixed(0)} cm・横 ${side.toFixed(2)} m`).join('、'));

  // 球場の中：2 階の通路からどの口を通っても客席に出られ、階段でグラウンドへ降りられる。外の道すじは、中を通り抜けない
  const arena = await page.evaluate(async () => {
    const { capture } = globalThis, { bowl } = capture, before = capture.state();
    const at = (turn, far) => { const way = turn * Math.PI / 180; return { x: bowl.center[0] + Math.sin(way) * far, z: bowl.center[1] - Math.cos(way) * far }; };
    const walk = (spots) => spots.every(({ x, z }, i) => !i || capture.canStep(spots[i - 1], x, z));
    const line = (turn, from, to) => Array.from({ length: Math.ceil(Math.abs(to - from) / 0.25) + 1 }, (_, i, all) => at(turn, from + (to - from) * i / (Math.ceil(Math.abs(to - from) / 0.25))));
    const ring = (bowl.ring[0] + bowl.ring[1]) / 2, gates = bowl.cuts.filter((cut) => !cut.isStair), stairs = bowl.cuts.filter((cut) => cut.isStair);
    const shut = gates.filter((gate) => !walk(line(gate.turn, gate.to + 0.5, ring))).map(({ turn }) => turn);
    const steep = stairs.filter((stair) => !walk(line(stair.turn, ring, 30))).map(({ turn }) => turn);
    const beside = stairs.map((stair) => { const near = gates.reduce((a, b) => (Math.abs(b.turn - stair.turn) < Math.abs(a.turn - stair.turn) ? b : a)), step = Math.sign(near.turn - stair.turn) / 8; return walk(Array.from({ length: Math.round((near.turn - stair.turn) / step) + 1 }, (_, i) => at(stair.turn + step * i, ring))); });
    const through = [];
    let tried = 0;
    for (let turn = 0; turn < 360; turn += 20) {
      const { x, z } = at(turn, 118);
      // 旗に着くと案内のカードが開くので、旗の近くには立たない
      if (capture.isBuilding(x, z) || [...capture.spots, ...capture.exits].some((spot) => Math.hypot(spot.x - x, spot.z - z) < 30)) continue;
      tried++;
      capture.place(x, z, 0);
      await new Promise((resolve) => { setTimeout(resolve, 250); });
      if (capture.route()?.points.slice(1).some(([px, pz]) => capture.isArena(px, pz))) through.push(turn);
    }
    capture.place(before.x, before.z, 0);
    return { gates: gates.length, shut, steep, beside, through, tried, before };
  });
  check('球場の口を通って客席に出て、グラウンドへ降りられる', arena.gates === 10 && !arena.shut.length && !arena.steep.length && arena.beside.every(Boolean), `口 ${arena.gates} か所（通れない口 ${arena.shut.length}、降りられない階段 ${arena.steep.length}）`);
  // ウィング席など、2 階の通路の上にある客席：上まで登れて、道すじどおりに外まで下りられる。真下の通路は、いままでどおり
  const wings = [];
  for (const turn of [50, 75, 250, 270]) {
    const climbed = await page.evaluate((turn) => {
      const { capture } = globalThis, { bowl } = capture, way = turn * Math.PI / 180, at = (far) => [bowl.center[0] + Math.sin(way) * far, bowl.center[1] - Math.cos(way) * far];
      let far = (bowl.ring[0] + bowl.ring[1]) / 2, [x, z] = at(far);
      capture.place(x, z, 0);
      for (; far < 120; far += 0.5) {
        const [nx, nz] = at(far + 0.5);
        if (!capture.canStep({ x, z }, nx, nz)) break;
        [x, z] = [nx, nz];
        capture.settle(x, z);
      }
      capture.place(x, z, Math.PI - way, 0.25, 7, true);
      return { top: capture.state().y, under: capture.heightAt(x, z, false), isTwo: capture.hasUpper(x, z) };
    }, turn);
    await page.waitForFunction(() => globalThis.capture.route()?.lead > 0, null, { timeout: 15000 }).catch(() => {});
    wings.push({ turn, ...climbed, ...await page.evaluate(() => ({ lead: globalThis.capture.route()?.lead, rise: globalThis.capture.cameraRise() })) });
    if (turn === 75) await shot('wing');
  }
  check('球場の上の方の客席まで登れて、真下の通路もそのまま残る', wings.every(({ top, under, isTwo, lead }) => top > 28 && isTwo && under < 10 && lead > 0), wings.map(({ turn, top, under }) => `${turn} 度 ${top.toFixed(0)} m（真下の床 ${under.toFixed(1)} m）`).join('、'));
  // 壁ぎわの席と、客席へ抜ける口の中で、いろいろな向きを見る
  const behindWall = await page.evaluate(async () => {
    const { bowl, state } = globalThis.capture, back = state(), found = [], spots = [[245, 73.7], [245, 84], [280, 83.5], [282, 82]];
    for (const [turn, far] of spots) {
      for (const aside of [0, 1.6, 3.1, 4.7]) {
        const way = turn * Math.PI / 180;
        globalThis.capture.place(bowl.center[0] + Math.sin(way) * far, bowl.center[1] - Math.cos(way) * far, Math.PI - way + aside, 0.25, 7);
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
        if (!globalThis.capture.isSeen()) found.push(`${turn} 度 ${far} m 向き ${aside}`);
      }
    }
    globalThis.capture.place(back.x, back.z, 0, 0.25, 7, true);
    return found;
  });
  // 客席では、後ろに下がれない所でも、カモメが画面をふさがず、歩く丸にも重ならない
  if (device === 'phone' && await page.locator('#bottom').isVisible()) await page.click('#menu');
  const crowded = await page.evaluate(async (isPhone) => {
    const { bowl, state } = globalThis.capture, back = state(), found = [], limit = isPhone ? document.getElementById('pad').getBoundingClientRect().top : innerHeight; // 歩く丸は、指で使うときだけ出る
    for (const [turn, far] of [[75, 110], [245, 84], [41, 73.7], [280, 83.5], [130, 65], [320, 84]]) {
      for (const aside of [0, 1.6, 3.1]) {
        const way = turn * Math.PI / 180;
        globalThis.capture.place(bowl.center[0] + Math.sin(way) * far, bowl.center[1] - Math.cos(way) * far, Math.PI - way + aside, 0.25, 8, true);
        await new Promise((resolve) => { setTimeout(resolve, 1200); }); // カメラがゆっくり動き終わるまで
        await new Promise(requestAnimationFrame);
        const { top, bottom, isSeen } = globalThis.capture.heroBox();
        if (!(bottom - top < innerHeight * 0.3) || bottom > limit + 10 || !isSeen) found.push(`${turn} 度 ${far} m 向き ${aside}：${Math.round(top)}～${Math.round(bottom)} px`);
      }
    }
    globalThis.capture.place(back.x, back.z, 0, 0.25, 7, true);
    return found;
  }, device === 'phone');
  check('客席で、カモメが画面をふさがず、歩く丸に重ならない', crowded.length === 0, crowded.join('、') || '18 の向き');
  check('球場の壁ぎわや口の中で、カモメが壁に隠れない', behindWall.length === 0, behindWall.join('、') || '16 の向き');
  await page.waitForFunction(() => globalThis.capture.route()?.lead > 0, null, { timeout: 15000 }).catch(() => {});
  await page.click('#auto');
  const isOut = await page.waitForFunction(() => { const { x, z } = globalThis.capture.state(); return !globalThis.capture.isArena(x, z); }, null, { timeout: 90000 }).then(() => true, () => false);
  check('いちばん上の席でも、カメラが壁の外や下の通路へ落ちない', wings.every(({ rise }) => rise > 1.5 && rise < 9), wings.map(({ turn, rise }) => `${turn} 度 足もとの ${rise.toFixed(1)} m 上`).join('、'));
  check('上の方の客席から、自動で歩いて球場の外の通路まで出られる', isOut, `高さ ${(await state()).y.toFixed(1)} m`);
  if (await page.locator('#auto').getAttribute('aria-pressed') === 'true') await page.click('#auto');
  if (device === 'phone' && !await page.locator('#tab-goal').isVisible()) await page.click('#menu'); // 歩き出すと、下の枠が閉じる
  await page.evaluate(({ x, z }) => globalThis.capture.place(x, z, 0), arena.before);
  check('外の道すじは、球場の中を通り抜けない', !arena.through.length && arena.tried >= 8, arena.through.length ? `通り抜けた向き ${arena.through.join('・')} 度` : `${arena.tried} の向きから確かめた`);

  // 川の橋：歩いて渡れる。津波のときは、無理なく避けられるなら渡らない（橋を避けないと、ここからは大岡川を渡る）
  const bridges = await page.evaluate(() => [[-539, -160], [-526, -192], [-475, -245], [-439, -309], [-425, -386]].filter(([x, z]) => globalThis.capture.isOverWater(x, z) && [2, 3, 4].includes(globalThis.capture.kindAt(x, z))).length);
  check('川の橋が、歩ける道になっている', bridges === 5, `${bridges} 本（5 本）`);
  const offBridge = await page.evaluate(() => { const { x, z } = globalThis.capture.state(); return { x, z }; });
  await go({ x: -389.5, z: -356.5 });
  await page.waitForFunction(() => { const route = globalThis.capture.route(); return route && Math.hypot(route.points[0][0] + 389.5, route.points[0][1] + 356.5) < 3; }, null, { timeout: 15000 });
  const crossing = await page.evaluate(() => {
    const { points, goal, meters } = globalThis.capture.route();
    let wet = 0;
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], [bx, bz] = points[i], long = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d < long; d++) if (globalThis.capture.isOverWater(ax + (bx - ax) * d / long, az + (bz - az) * d / long)) wet++;
    }
    return { wet, goal, meters };
  });
  check('津波のとき、避けられる橋を渡らない', crossing.wet < 5, `${crossing.goal} まで ${crossing.meters.toFixed(0)} m、水の上 ${crossing.wet} m`);
  await go(offBridge);

  // ゆっくり歩いて着ける範囲：地図のように見え、近い避難場所が範囲に入り、道すじの長さと食い違わない
  await tab('行き先');
  await reveal(); await page.click('#range-here');
  await page.waitForFunction(() => document.querySelectorAll('#range-legend li').length === 3 && globalThis.capture.reachTo(globalThis.capture.state().x, globalThis.capture.state().z) < 5, null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const reach = await page.evaluate(() => {
    const { spots, route, reachTo, reachLimits, state } = globalThis.capture, { goal, meters } = route(), { x, z } = state();
    const goalAt = spots.find(({ name, kind }) => name === goal && kind === 'shelter');
    const all = spots.map((spot) => ({ far: reachTo(spot.x, spot.z), straight: Math.hypot(spot.x - x, spot.z - z) }));
    return { goal, meters, table: reachTo(goalAt.x, goalAt.z), limits: reachLimits, shorter: all.filter(({ far, straight }) => far < straight - 9).length, inside: all.filter(({ far }) => far < Infinity).length };
  });
  const legend = await page.locator('#range-legend').innerText(), counts = [...legend.matchAll(/避難場所 (\d+) か所/g)].map(([, count]) => Number(count));
  check('歩いて着ける範囲の表が、道すじの長さと合う', reach.table >= reach.meters * 0.93 - 5 && reach.table <= reach.meters * 1.1 + 5, `${reach.goal}：道すじ ${reach.meters.toFixed(0)} m・表 ${reach.table.toFixed(0)} m`);
  check('範囲に、まっすぐの距離より短く着ける所が無い', reach.inside > 0 && reach.shorter === 0, `範囲の中の旗 ${reach.inside} か所`);
  check('範囲に入る避難場所の数が出る', counts.length === 2 && counts[1] >= counts[0] && counts[1] + Number(legend.match(/を通る：(\d+) か所/)?.[1]) >= (reach.meters < reach.limits[1] * 0.9 ? 1 : 0), legend.replace(/\n/g, '、'));
  check('範囲は、安全という意味ではないことを出す', (await page.locator('#range-box').innerText()).includes('安全、という意味ではありません'));
  await shot('range');
  if (device === 'phone') {
    const box = await sheet();
    check('範囲を見るときも、下の枠が高すぎない', box.height <= 230, `${Math.round(box.height)} px（上限 230）`);
  }
  // 高潮の想定で、水の浅い所から：深い水を通らない範囲は全体より狭く、深い水の中へは届かない
  await tab('災害の想定');
  await press(facts[1][2]);
  await tab('行き先');
  const shallow = await page.evaluate(() => {
    const isDeep = ({ x, z }) => [-5, 0, 5].every((a) => [-5, 0, 5].every((b) => globalThis.capture.facts(x + a, z + b)[1][1] >= 0.5));
    const { spots } = globalThis.capture, near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    // まわりに深い水の中の旗がある、浅い所の旗
    return spots.filter(({ x, z }) => globalThis.capture.facts(x, z)[1][1] < 0.3).map((spot) => ({ x: spot.x, z: spot.z, name: spot.name, deep: spots.filter((other) => near(spot, other) < 230 && isDeep(other)) })).sort((a, b) => b.deep.length - a.deep.length)[0];
  });
  await go(shallow);
  await page.waitForFunction(({ x, z }) => globalThis.capture.reachTo(x, z) < 5 && globalThis.capture.reachTo(x, z, 'clean') < 5, shallow, { timeout: 15000 });
  await page.waitForTimeout(800);
  if (await page.locator('#card[open]').count()) await page.click('#card-close');
  const split = await page.evaluate(({ spots, deep }) => ({
    leaked: deep.filter(({ x, z }) => globalThis.capture.reachTo(x, z, 'clean') < Infinity).length, deep: deep.filter(({ x, z }) => globalThis.capture.reachTo(x, z) < Infinity).length,
    clean: spots.filter(({ x, z }) => globalThis.capture.reachTo(x, z, 'clean') < Infinity).length, shorter: spots.filter(({ x, z }) => globalThis.capture.reachTo(x, z, 'clean') < globalThis.capture.reachTo(x, z) - 6).length,
  }), { spots, deep: shallow.deep });
  check('深い水を通らない範囲は、深い水の中へ届かない', split.deep > 0 && split.leaked === 0 && split.clean > 0 && split.shorter === 0, `${shallow.name}から：深い水の中の旗 ${split.deep} か所、深い水を通らずに着ける旗 ${split.clean} か所`);
  const [badge, here] = [await page.locator('#goal-tag').boundingBox(), await page.locator('#here').boundingBox()];
  check('行き先の札が、いまいる所の印に重ならない', !badge || badge.y + badge.height <= here.y + here.height / 2 - 20 || badge.y >= here.y + here.height / 2 + 20 || badge.x + badge.width <= here.x || badge.x >= here.x + here.width, badge && `札 ${badge.y.toFixed(0)}～${(badge.y + badge.height).toFixed(0)} px、印の中心 ${(here.y + here.height / 2).toFixed(0)} px`);
  await shot('range-split');
  await reveal(); await page.click('#range-here');
  check('範囲を消すと、歩く画面に戻る', await page.locator('#bird').getAttribute('aria-pressed') === 'false' && await page.locator('#range-box').isHidden());
  // いまいる所の旗のカードを閉じて、もう一度範囲を出し入れしても、同じカードは開かない
  await page.waitForTimeout(500);
  if (await page.locator('#card[open]').count()) await page.click('#card-close');
  await reveal(); await page.click('#range-here');
  await page.waitForTimeout(500);
  await reveal(); await page.click('#range-here');
  await page.waitForTimeout(700);
  check('範囲を出し入れしても、見たカードがまた開かない', !await page.locator('#card[open]').count());
  await tab('災害の想定');

  const setHour = async (hour) => { await tab('時刻と車'); await page.locator('#hour').fill(String(hour)); };
  // 街ぜんたい：道ごとに、いちばん近い避難場所までの遠さ。夜は閉まる建物があるので、近い所が減る
  await press(facts[0][2]);
  await tab('行き先');
  const readTown = async () => {
    await page.waitForTimeout(2500);
    const text = `${await page.locator('#range-legend').innerText()} ${await page.locator('#range-note').innerText()}`.replace(/\n/g, '、');
    return { text, shares: [...text.matchAll(/(\d+)%/g)].map(([, share]) => Number(share)) };
  };
  await reveal(); await page.click('#range-town');
  const byDayTown = await readTown();
  await shot('town');
  const sum = byDayTown.shares.reduce((a, b) => a + b, 0);
  check('街ぜんたいの割合が、わからない所があればそれも入れて 100% になる', byDayTown.shares.length === (byDayTown.text.includes('わからない所') ? 4 : 3) && Math.abs(sum - 100) <= 2, byDayTown.text);
  check('遠さの地図は、危険の度合いではないことを出す', byDayTown.text.includes('危険の度合いではありません') && !byDayTown.text.includes('地図の端で'));
  check('地図のすぐ外の避難先も数える', /すぐ外の [1-9]\d* か所も/.test(byDayTown.text));
  const reached = await page.evaluate(() => globalThis.capture.spots.filter(({ kind, name }) => kind === 'shelter' && name === globalThis.capture.route()?.goal).map(({ x, z }) => globalThis.capture.reachTo(x, z)));
  check('行き先の所では、遠さが 0 m になる', reached.length > 0 && Math.min(...reached) < 1, `${reached.map((far) => far.toFixed(1)).join('・')} m`);
  if (device === 'phone') {
    const box = await sheet();
    check('街ぜんたいでも、下の枠が高すぎない', box.height <= 230, `${Math.round(box.height)} px（上限 230）`);
  }
  await setHour(23);
  await tab('行き先');
  const byNightTown = await readTown();
  check('夜は、近い避難先が減る', byNightTown.shares[0] < byDayTown.shares[0], `5 分以内の道：10 時 ${byDayTown.shares[0]}% → 23 時 ${byNightTown.shares[0]}%`);
  // 地図の道をさわると、そこに立って、行き先までの道すじが出る。海の上など、道の無い所では立たない
  const touch = async (x, z) => {
    const at = await page.evaluate(([px, pz]) => globalThis.capture.onScreen(px, pz), [x, z]);
    await (device === 'phone' ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
    await page.waitForTimeout(900);
    return state();
  };
  const stoodAt = await state(), box = await page.evaluate(() => globalThis.capture.townBox);
  const missed = await touch(box.left - 80, box.top + box.height / 2);
  check('道の無い所をさわっても動かず、そう伝える', Math.hypot(missed.x - stoodAt.x, missed.z - stoodAt.z) < 1 && (await page.locator('#notice').innerText()).includes('歩ける道がありません'));
  const [endX, endZ] = await page.evaluate(() => globalThis.capture.route().points.at(-2));
  const stood = await touch(endX, endZ);
  await page.waitForTimeout(1500);
  const seenRoute = await page.evaluate(() => globalThis.capture.route()?.meters);
  check('地図の道をさわると、そこに立って道すじが出る', Math.hypot(stood.x - endX, stood.z - endZ) < 15 && await page.locator('#range-town').getAttribute('aria-pressed') === 'false' && await page.locator('#bird').getAttribute('aria-pressed') === 'true' && seenRoute >= 0, `ずれ ${Math.hypot(stood.x - endX, stood.z - endZ).toFixed(1)} m、行き先まで ${seenRoute?.toFixed(0)} m`);
  await shot('stand');
  if (await page.locator('#card[open]').count()) await page.click('#card-close');
  await setHour(10);
  await tab('行き先');
  await page.click('#bird');
  await page.waitForTimeout(700);
  if (await page.locator('#card[open]').count()) await page.click('#card-close');
  await tab('災害の想定');

  // いちばん近い避難先が地図の外のとき：地図の端まで案内し、着いたら、この先は地図の外だと伝える
  let outer = null;
  for (const exit of (await page.evaluate(() => globalThis.capture.exits)).sort((a, b) => a.beyond - b.beyond)) {
    await go(exit);
    await page.waitForTimeout(700);
    outer = await page.evaluate(() => globalThis.capture.route());
    if (outer?.beyond) break;
  }
  check('地図の外の避難先が近い所では、そこを案内する', outer?.beyond > 0 && outer.meters >= outer.beyond && (await page.locator('#goal-name').textContent()).includes('地図の外'), outer && `${outer.goal} ${outer.meters.toFixed(0)} m（うち地図の外 ${outer.beyond} m）`);
  await page.waitForSelector('#card[open]', { timeout: 10000 }).catch(() => {});
  const edgeCard = await page.locator('#card').textContent();
  check('地図の端の案内', ['この先です', '地図の外なので、歩けません', '水の深さ', 'あくまで参考'].every((word) => edgeCard.includes(word)), edgeCard.split('\n').filter(Boolean)[1]);
  await page.waitForFunction(() => globalThis.capture.hasAround(), null, { timeout: 20000 }).catch(() => {});
  check('範囲の端では、外にも地面が続き、そこに水を出していないと伝える', await page.evaluate(() => globalThis.capture.hasAround()) && (await page.locator('#reference').innerText()).includes('水を出しているのは地図の範囲だけ'));
  await shot('edge');
  if (await page.locator('#card[open]').count()) await page.click('#card-close');

  // 近い道と水の浅い道：高潮の想定で、差のはっきり出る所を選んで見くらべる
  await press(facts[1][2]);
  let routes = null;
  for (const spot of spots.filter(({ kind }) => kind === 'stamp')) {
    await go({ x: spot.x + 9, z: spot.z });
    await page.waitForTimeout(700);
    routes = await page.evaluate(() => globalThis.capture.routes());
    if (routes?.near.deep - routes?.careful.deep >= 20) break;
  }
  if (await page.locator('#card[open]').count()) await page.click('#card-close');
  const words = ({ goal, meters, deep, deepest }) => `${goal} ${meters.toFixed(0)} m・深い水 ${deep.toFixed(0)} m・最大 ${deepest.toFixed(1)} m`;
  check('水の浅い道は、深い水を歩く長さが短い', routes?.near.deep - routes?.careful.deep >= 20, routes && `近い道 ${words(routes.near)} → 浅い道 ${words(routes.careful)}`);
  check('水の浅い道でも、車道らしい所や道でない土地を歩く長さは増えない', routes?.careful.road <= routes?.near.road + 15 && routes?.careful.off <= routes?.near.off + 15, routes && `車道らしい所 ${Math.round(routes.near.road)}→${Math.round(routes.careful.road)} m、道でない土地 ${Math.round(routes.near.off)}→${Math.round(routes.careful.off)} m`);
  await reveal(); await page.getByRole('button', { name: '水の浅い道' }).click();
  await page.waitForTimeout(700);
  const chosen = await page.evaluate(() => [globalThis.capture.route().meters, globalThis.capture.routes().careful.meters]);
  check('水の浅い道を選ぶと、矢印が変わる', Math.abs(chosen[0] - chosen[1]) < 1 && await page.getByRole('button', { name: '水の浅い道', includeHidden: true }).getAttribute('aria-pressed') === 'true', await page.locator('#routes-buttons').innerText().then((text) => text.replace(/\n+/g, ' ')));
  await page.click('#bird');
  await settle();
  await shot('careful');
  const tag = await page.locator('#goal-tag').boundingBox();
  const between = [await page.locator('#goal').evaluate((element) => element.getBoundingClientRect().bottom), (await heroAt()).y];
  check('上から見ると、遠い行き先の名前と道のりが上の側に出る', tag && tag.x >= 0 && tag.x + tag.width <= page.viewportSize().width && tag.y >= between[0] && tag.y + tag.height < between[1], `${(await page.locator('#goal-tag').innerText()).replace(/\s+/g, ' ')}（${tag?.y.toFixed(0)} px、主人公 ${between[1].toFixed(0)} px）`);
  await page.click('#bird');
  await reveal(); await page.getByRole('button', { name: '近い道' }).click();

  // 自動で歩く：何も触らずに道すじを進み、押すと止まる
  const readRoute = () => page.evaluate(() => globalThis.capture.route()?.meters);
  await page.waitForTimeout(700);
  const lengthBefore = await readRoute();
  await page.click('#auto');
  await page.waitForTimeout(8000);
  await shot('auto');
  const lengthAfter = await readRoute();
  check('自動で歩くと、道のりが短くなる', lengthBefore - lengthAfter > 8, `${lengthBefore.toFixed(0)} → ${lengthAfter.toFixed(0)} m`);
  await page.click('#auto');
  const stopped = await state();
  await page.waitForTimeout(800);
  const still = await state();
  check('もう一度押すと止まる', Math.hypot(still.x - stopped.x, still.z - stopped.z) < 1.5 && await page.locator('#auto').getAttribute('aria-pressed') === 'false');

  // 街の中を移っても、読み込みが止まったあとに、近くの建物が欠けたままにならない（前は、PC で記憶の上限に達し、目の前の街区が更地のままだった）
  const spotBefore = await state(), missing = [];
  for (const [x, z, way] of [[40, 200, 0], [200, -50, 1.5], [-300, 0, -0.8], [spotBefore.x, spotBefore.z, spotBefore.heading]]) {
    await page.evaluate((spot) => globalThis.capture.place(...spot), [x, z, way]);
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => globalThis.capture.missingBuildings(300) === 0, null, { timeout: 60000, polling: 500 }).catch(() => {});
    missing.push(await page.evaluate(() => globalThis.capture.missingBuildings(300)));
  }
  check('移った先の 300 m 以内で、建物が欠けない', missing.every((count) => count === 0), `欠け ${missing.join('・')}`);

  // 見えたまま近づいた建物の写真が、細かいものに替わる（遠くで読んだ粗い写真のままにならない）
  const coarse = [];
  for (const z of [320, 260, 200]) {
    await page.evaluate((at) => globalThis.capture.place(40, at, 0), z);
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => globalThis.capture.missingBuildings(300) === 0, null, { timeout: 60000, polling: 500 }).catch(() => {});
    coarse.push(await page.evaluate(() => globalThis.capture.coarseBuildings(80)));
  }
  await page.waitForFunction(() => globalThis.capture.coarseBuildings(80) === 0, null, { timeout: 60000, polling: 500 }).catch(() => {});
  coarse.push(await page.evaluate(() => globalThis.capture.coarseBuildings(80)));
  check('見えたまま近づいた建物の写真が、細かいものに替わる', coarse.at(-1) === 0, `80 m 以内の粗いタイル ${coarse.join(' → ')}`);
  await shot('near');
  // バス停の屋根の後ろに入っても、主人公が見える（前に何も無い所と比べる）
  const bodies = [await page.evaluate(() => globalThis.capture.heroPixels())];
  await page.evaluate(() => globalThis.capture.place(40, 210, 0));
  await page.waitForTimeout(3000);
  bodies.push(await page.evaluate(() => globalThis.capture.heroPixels()));
  check('バス停の後ろに入っても、カモメが見える', bodies[0] > bodies[1] * 0.6, `写っている画素 ${bodies.join('、前に何も無い所 ')}`);
  await page.evaluate((spot) => globalThis.capture.place(...spot), [spotBefore.x, spotBefore.z, spotBefore.heading]);
  await page.waitForTimeout(1500);

  // 空を飛ぶ：歩いている所から飛び立ち、屋根より上を進み、曲がり、道に降りて、また歩ける
  const flying = () => page.evaluate(() => globalThis.capture.flight());
  const from = await state();
  await page.click('#fly');
  await page.waitForTimeout(700);
  const lift = await flying();
  check('歩いている所から飛び立つ', lift.isFlying && Math.hypot(lift.x - from.x, lift.z - from.z) < 25, `${Math.hypot(lift.x - from.x, lift.z - from.z).toFixed(0)} m 進んだ所、高さ ${lift.y.toFixed(0)} m`);
  await page.keyboard.down('ArrowRight');
  const track = [];
  for (let i = 0; i < 16; i++) {
    await page.waitForTimeout(500);
    track.push(await flying());
    if (i === 5) await page.keyboard.up('ArrowRight');
  }
  const turned = Math.abs(Math.atan2(Math.sin(track[5].heading - lift.heading), Math.cos(track[5].heading - lift.heading)));
  check('飛びながら曲がれる', turned > 0.3, `${Math.round(turned * 57.3)} 度`);
  check('飛んでいて、建物の中に入らない', track.every(({ isInWall }) => !isInWall) && track.at(-1).y > 15, `高さ ${Math.round(Math.min(...track.map(({ y }) => y)))}〜${Math.round(Math.max(...track.map(({ y }) => y)))} m`);
  check('飛んでいる間も、「あくまで参考」と出典が見えている', await page.locator('#reference').isVisible() && await page.locator('#credit').isVisible());
  check('水の想定を出して飛ぶと、範囲の外に水を出していないと伝える', (await page.locator('#reference').innerText()).includes('水を出しているのは地図の範囲だけ'));
  check('飛ぶと、範囲の外の地面が出て、写真の無い建物にも 1 つずつ色が付く', await page.evaluate(() => globalThis.capture.hasAround() && globalThis.capture.plainKinds() > 30), `${await page.evaluate(() => globalThis.capture.plainKinds())} 種類`);
  check('範囲の外にも木が並ぶ', await page.evaluate(() => globalThis.capture.farTreeCount()) > 1000, `${await page.evaluate(() => globalThis.capture.farTreeCount())} 本`);
  check('遠くにも街が続く', await page.evaluate(() => globalThis.capture.boxCount()) > 10000 && await page.evaluate(() => globalThis.capture.fogFar()) > 1200, `箱 ${await page.evaluate(() => globalThis.capture.boxCount())} 個`);
  const painted = await page.evaluate(() => globalThis.capture.paintedCount());
  check('遠くの建物に、写真の色が付く', painted > 5000, `${painted} 個`);
  // その場にとどめて待ち、150 m 先のまわり 60 m の箱が、届いた建物と入れ替わって無くなるのを見る
  const hover = await flying(), boxesAhead = [];
  for (let i = 0; i < 90 && boxesAhead.at(-1) !== 0; i++) {
    boxesAhead.push(await page.evaluate(({ x, y, z, heading }) => { globalThis.capture.putFlight({ x, y, z, heading }); return globalThis.capture.boxesNear(x - Math.sin(heading) * 150, z - Math.cos(heading) * 150, 60); }, hover));
    await page.waitForTimeout(1000);
  }
  check('本物の建物が届いた所から、箱と入れ替わる', boxesAhead.at(-1) === 0 && await page.evaluate(() => globalThis.capture.boxesNear(0, 0, 1e5)) > 0, `150 m 先の箱 ${boxesAhead[0]} → ${boxesAhead.at(-1)} 個（${boxesAhead.length} 秒）`);
  // 本物は点々で濃くなる。終わった建物が、点々のまま残らないことも見る
  const fades = () => page.evaluate(() => globalThis.capture.fades().reduce((sum, { now, all }) => ({ now: sum.now + now, all: sum.all + all }), { now: 0, all: 0 }));
  await page.waitForFunction(() => globalThis.capture.fades().every(({ now }) => now === 0), null, { timeout: 60000 }).catch(() => {});
  const faded = await fades();
  check('箱から本物に、少しずつ替わり、途中で残らない', faded.all > 0 && faded.now === 0, `替わった数 ${faded.all}、途中 ${faded.now}`);
  await shot('fly');
  await page.click('#auto');
  await page.waitForFunction(() => !globalThis.capture.flight().isFlying, null, { timeout: 90000 }).catch(() => {});
  const landed = await state();
  check('道に降りて、歩く画面に戻る', !(await flying()).isFlying && !await page.evaluate(({ x, z }) => globalThis.capture.isBuilding(x, z), landed) && await page.locator('#bird').isVisible() && (await page.locator('#fly').innerText()) === '空を飛ぶ');
  await page.waitForTimeout(700);
  if (await page.locator('#card[open]').count()) await page.click('#card-close');
  // 建物の角のすぐ前に降りることもあるので、前へ進めなければ後ろへ歩く
  let strolled = 0;
  for (const key of ['ArrowUp', 'ArrowDown']) {
    if (strolled > 1.5) break;
    const from = await state();
    await page.keyboard.down(key);
    await page.waitForTimeout(2500);
    await page.keyboard.up(key);
    const to = await state();
    strolled = Math.hypot(to.x - from.x, to.z - from.z);
  }
  check('降りたあと、また歩ける', strolled > 1.5, `${strolled.toFixed(1)} m（${landed.x.toFixed(1)}, ${landed.z.toFixed(1)} から）`);
  if (await page.locator('#card[open]').count()) await page.click('#card-close');
  if (device === 'phone') await page.click('#menu');
  await press(facts[0][2]);

  // 5. 避難場所とスタンプに着く
  const stampsBefore = (await state()).stamps;
  for (const [kind, seal] of [['shelter', '避難場所'], ['stamp', 'スタンプ！']]) {
    await go(spots.find((spot) => spot.kind === kind));
    await page.waitForSelector('#card[open]');
    const text = await page.locator('#card-body').textContent();
    check(`${seal}の案内`, text.includes(seal) && facts.every(([name]) => text.includes(name)), text.split('\n')[1] || text.split('\n')[0]);
    await shot(kind);
    await page.click('#card-close');
  }
  // 津波避難施設は、選んだ時刻に受け入れている所だけを案内する
  const limited = spots.find((spot) => spot.open && !spot.open.weekend);
  const goalName = () => page.locator('#goal-name').textContent();
  await setHour(10);
  await go(limited);
  await page.waitForSelector('#card[open]');
  const building = await page.locator('#card-body').textContent();
  check('津波避難施設の案内（受け入れの時間・市の一覧）', ['津波避難施設', '時間内です', '市の一覧'].every((word) => building.includes(word)), limited.name);
  await shot('building');
  await page.click('#card-close');
  await page.waitForTimeout(400);
  const byDay = await goalName();
  await setHour(3);
  await page.waitForTimeout(800);
  check('時間外の施設は案内しない', byDay === limited.name && await goalName() !== limited.name, `10 時 ${byDay} → 3 時 ${await goalName()}`);
  await setHour(10);
  await tab('行き先');
  await press('給水所');
  await go(spots.find((spot) => spot.kind === 'supply'));
  await page.waitForSelector('#card[open]');
  const supply = await page.locator('#card-body').textContent();
  check('給水所の案内', ['災害時給水所', '容器', '3 日分'].every((word) => supply.includes(word)), await page.locator('#card-body h2').textContent());
  await shot('supply');
  await page.click('#card-close');
  await tab('行き先');
  check('スタンプの数が 1 個増える', await page.locator('#stamp-count').textContent().then((text) => parseInt(text, 10) === stampsBefore + 1), `${stampsBefore} → ${await page.locator('#stamp-count').textContent()}`);

  await press('トイレ');
  await go(spots.find((spot) => spot.kind === 'toilet'));
  await page.waitForSelector('#card[open]');
  const toilet = await page.locator('#card-body').textContent();
  check('トイレの案内', ['車いす', '携帯トイレ', '公衆トイレ一覧'].every((word) => toilet.includes(word)), await page.locator('#card-body h2').textContent());
  await shot('toilet');
  await page.click('#card-close');

  // 公園のトイレ：車いす対応のほかは「なし」と書かず、市の一覧に無いことと出どころを出す
  for (const spot of spots.filter(({ kind, name }) => kind === 'toilet' && name.endsWith('のトイレ'))) {
    await go(spot);
    await page.waitForSelector('#card[open]');
    const park = await page.locator('#card').textContent(); // 「あくまで参考」は、どのカードにも共通の所にある
    check('公園のトイレの案内', [spot.name, '車いす：あり', '市の一覧に無い', 'OpenStreetMap', 'あくまで参考', '携帯トイレ'].every((word) => park.includes(word)) && !park.includes('：なし'), spot.name);
    await shot('toilet-park');
    await page.click('#card-close');
  }

  // 街の階段：避けないと階段を通る 5 か所から、階段を通らずに案内する。階段の途中から始めたときは、そう出す
  const onSteps = [];
  for (const [x, z] of [[-131.5, 86.5], [-125.5, -371.5], [-550.5, -489.5], [-183.5, 143.5], [259.5, 439.5]]) {
    await page.evaluate(([a, b]) => globalThis.capture.place(a, b, 0), [x, z]);
    await page.waitForFunction(([a, b]) => { const found = globalThis.capture.route(); return found && Math.hypot(found.points[0][0] - a, found.points[0][1] - b) < 3; }, [x, z], { timeout: 15000 });
    onSteps.push(await page.evaluate(() => {
      const { points } = globalThis.capture.route();
      let cells = 0;
      for (let i = 1; i < points.length; i++) for (let k = 0; k <= 1; k += 0.02) if (globalThis.capture.isOnSteps(points[i - 1][0] + (points[i][0] - points[i - 1][0]) * k, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * k)) cells++;
      return cells;
    }));
  }
  check('街の階段を避けて案内する', onSteps.every((cells) => cells === 0), `階段の上の点 ${onSteps.join('・')}`);
  // 縁石：避けないと 5 cm 以上の縁石にかかる 5 か所から、かからずに案内する（角を 0.5 m 未満かすめるのは数えない）
  const onCurbs = [];
  for (const [x, z] of [[-563, -544], [-167, -8], [30, -316], [88, 9], [238, -40]]) {
    await page.evaluate(([a, b]) => globalThis.capture.place(a, b, 0), [x, z]);
    await page.waitForFunction(([a, b]) => { const found = globalThis.capture.route(); return found && Math.hypot(found.points[0][0] - a, found.points[0][1] - b) < 3; }, [x, z], { timeout: 15000 });
    onCurbs.push(await page.evaluate(() => {
      const { points } = globalThis.capture.route();
      let times = 0, run = 0;
      for (let i = 1; i < points.length; i++) {
        const [px, pz] = points[i - 1], [qx, qz] = points[i], length = Math.hypot(qx - px, qz - pz);
        for (let s = 0; s < length; s += 0.1) {
          run = globalThis.capture.isOnCurb(px + (qx - px) * s / length, pz + (qz - pz) * s / length) ? run + 1 : 0;
          if (run === 5) times++;
        }
      }
      return times;
    }));
  }
  check('縁石を避けて案内する', onCurbs.every((times) => times === 0), `縁石にかかる回数 ${onCurbs.join('・')}`);
  // 坂：災害の想定を選んでいないとき、避けられる所（横浜公園の北）では「坂の少ない道」を選べる。選ぶと、坂を通る長さが減る
  check('災害の想定を選んでいる間は、坂の少ない道を出さない', await page.getByRole('button', { name: '坂の少ない道' }).count() === 0);
  // 水の浅い道は、水の中を歩く長さが増えないなら、坂も少ない方になる（洪水のとき）
  await tab('災害の想定');
  await press('洪水');
  await page.evaluate(() => globalThis.capture.place(-331, -398, 0));
  await page.waitForFunction(() => globalThis.capture.routes()?.careful.plain, null, { timeout: 15000 }).catch(() => {});
  const gentle = await page.evaluate(() => globalThis.capture.routes()?.careful);
  check('水の浅い道は、水の中が長くならない範囲で坂を減らす', gentle?.plain && gentle.plain.slope - gentle.slope >= 20 && gentle.deep <= gentle.plain.deep + 1 && gentle.deepest <= gentle.plain.deepest + 0.05 && gentle.meters <= gentle.plain.meters + 50,
    gentle?.plain ? `坂 ${Math.round(gentle.plain.slope)}→${Math.round(gentle.slope)} m、深い水 ${Math.round(gentle.plain.deep)}→${Math.round(gentle.deep)} m、道のり ${Math.round(gentle.plain.meters)}→${Math.round(gentle.meters)} m` : '替わらない');
  await tab('災害の想定');
  await press('なし');
  await tab('行き先');
  await press('トイレ');
  await page.evaluate(() => globalThis.capture.place(238, -40, 0));
  await reveal(); await page.getByRole('button', { name: '坂の少ない道' }).click();
  await page.waitForTimeout(1500);
  const slopes = await page.evaluate(() => ({ ...globalThis.capture.routes(), now: globalThis.capture.route().meters }));
  check('坂の少ない道を選ぶと、坂を通る長さが減る', slopes.near.slope - slopes.careful.slope >= 20 && Math.abs(slopes.now - slopes.careful.meters) < 1, `坂 ${Math.round(slopes.near.slope)}→${Math.round(slopes.careful.slope)} m（道のり ${Math.round(slopes.near.meters)}→${Math.round(slopes.careful.meters)} m）`);
  const slopesNote = await page.locator('#routes-note').innerText();
  check('坂の少ない道は、遠回りの長さと、計算した目安であることを出す', ['遠回り', '目安'].every((word) => slopesNote.includes(word)), slopesNote);
  if (device === 'phone') {
    const box = await sheet();
    check('坂の少ない道が出ても、下の枠が高すぎない', box.height <= 230, `${Math.round(box.height)} px（上限 230）`);
  }
  await shot('slope');
  const isFlat = await page.locator('#goal-slope').isHidden();
  await reveal(); await page.getByRole('button', { name: '近い道' }).click();
  await page.waitForFunction(() => !document.getElementById('goal-slope').hidden, null, { timeout: 15000 }).catch(() => {});
  const steep = await page.locator('#goal-slope').textContent();
  check('坂を通る道でだけ、坂の長さを出す', await page.locator('#goal-slope').isVisible() && /\d+ m/.test(steep) && isFlat, steep);
  await page.evaluate(() => globalThis.capture.place(-96.5, 137.5, 0));
  await page.waitForFunction(() => !document.getElementById('goal-stairs').hidden, null, { timeout: 15000 }).catch(() => {});
  check('階段を通る道では、そう出す', await page.locator('#goal-stairs').isVisible());

  // 揺れ：建物に近い所か、離れた広い所への道、着いたときの案内
  await tab('災害の想定');
  await press('揺れ');
  const places = await page.evaluate((all) => all.map(({ x, z }) => globalThis.capture.isNearWall(x, z)), spots);
  check('広い所は、どれも建物から離れている', spots.some(({ kind }) => kind === 'open') && spots.every(({ kind }, i) => kind !== 'open' || !places[i]));
  await page.evaluate(({ x, z }) => globalThis.capture.place(x + 1, z + 1, 0), spots[places.findIndex((isNear, i) => isNear && spots[i].kind === 'stamp')]);
  await page.waitForTimeout(1500);
  if (await page.locator('#card[open]').count()) await page.click('#card-close');
  check('建物に近い所にいると、落ちてくる物への注意が出る', /建物に近い所.*注意/s.test(await page.locator('#land').innerText()));
  const openGoal = await page.evaluate(() => globalThis.capture.route()?.goal);
  check('建物から離れた広い所へ案内する', spots.some(({ kind, name }) => kind === 'open' && name === openGoal), openGoal);
  check('市の避難案内ではないことが出る', (await page.locator('#reference').innerText()).includes('市の避難案内ではありません'));
  await shot('shake');
  // 近い道と、建物から離れて歩く道の見くらべ。スタンプの場所を順に回り、差がいちばん大きい所で道を選ぶ
  await page.waitForFunction(() => globalThis.capture.routes(), null, { timeout: 15000 });
  const apart = [];
  for (const spot of spots.filter(({ kind }) => kind === 'stamp')) {
    await page.evaluate(({ x, z }) => globalThis.capture.place(x + 12, z, 0), spot);
    await page.waitForTimeout(700);
    if (await page.locator('#card[open]').count()) await page.click('#card-close');
    const found = await page.evaluate(() => globalThis.capture.routes());
    if (found) apart.push({ spot, ...found, gain: found.near.wall - found.careful.wall });
  }
  const widest = apart.sort((p, q) => q.gain - p.gain)[0];
  const listed = (key) => apart.map(({ spot, near, careful }) => `${spot.name} ${Math.round(near[key])}→${Math.round(careful[key])} m`).join('、');
  check('離れて歩く道は、建物の近くを歩く長さが短い', apart.length >= 5 && widest.gain >= 20 && apart.every(({ gain, near, careful }) => gain > -10 && careful.meters < near.meters * 1.6), listed('wall'));
  check('離れて歩く道でも、車道らしい所を歩く長さは増えない', apart.every(({ near, careful }) => careful.road <= near.road + 15), listed('road'));
  check('離れて歩く道でも、道でない土地を歩く長さは増えない', apart.every(({ near, careful }) => careful.off <= near.off + 15), listed('off'));
  await page.evaluate(({ x, z }) => globalThis.capture.place(x + 12, z, 0), widest.spot);
  await reveal(); await page.getByRole('button', { name: '離れて歩く道' }).click();
  await page.waitForTimeout(2500);
  check('離れて歩く道を選ぶと、道すじが変わる', Math.abs(await page.evaluate(() => globalThis.capture.route().meters - globalThis.capture.routes().careful.meters)) < 1, (await page.locator('#routes-buttons').innerText()).replace(/\n+/g, ' '));
  check('揺れている間は歩かない、という注意が出る', (await page.locator('#routes-note').innerText()).includes('揺れている間は歩かず'));
  if (device === 'phone') {
    const box = await sheet();
    check('「揺れ」でも、下の枠が高すぎない', box.height <= 230, `${Math.round(box.height)} px（上限 230）`);
  }
  await shot('shake-apart');
  await reveal(); await page.getByRole('button', { name: '近い道' }).click();
  await go(spots.find((spot) => spot.kind === 'open'));
  await page.waitForSelector('#card[open]');
  const wide = await page.locator('#card-body').textContent();
  check('広い所の案内', ['頭を守', '津波', '市が指定した避難場所の案内ではありません'].every((word) => wide.includes(word)), await page.locator('#card-body h2').textContent());
  await shot('open');
  await page.click('#card-close');
  const wet = await page.evaluate(({ x, z }) => globalThis.capture.facts(x, z), spots.find((spot) => spot.kind === 'open'));
  check('広い所の案内に、津波の想定の深さを出す', wet.some(([, depth]) => depth > 0) && wide.includes('水が来る所です') && wet.every(([name]) => wide.includes(name)), wet.map(([name, depth]) => `${name} ${depth.toFixed(1)} m`).join('、'));
  check('離れた所では、表示が変わる', (await page.locator('#land').innerText()).includes('建物から離れた所'));

  // 揺れの後：地面の色、いる所の土地の説明、地震で指定された避難場所
  await tab('災害の想定');
  await page.evaluate(({ x, z }) => globalThis.capture.place(x, z, -0.8), before);
  await press('揺れの後');
  await page.waitForTimeout(2500);
  const land = await page.evaluate(({ x, z }) => globalThis.capture.land(x, z), before);
  const landText = (await page.locator('#land').innerText()).replace(/\s+/g, ' ');
  check('いる所の土地の成り立ちと、液状化の起こりやすさが出る', landText.includes(land.name) && landText.includes(land.tendency), landText);
  check('一般的な傾向だという注意と、市の液状化マップへの案内', /一般的な傾向.*液状化マップ/.test((await page.locator('#land-note').innerText()).replace(/\s+/g, '')));
  check('地震で指定された避難場所を案内する', await page.locator('#goal-shelter').getAttribute('aria-pressed') === 'true' && await page.locator('#goal-arrow').isVisible(), await goalName());
  // スタンプの場所を順に回り、2 つの道を見くらべる。差がいちばん大きい所で、道を選ぶ
  const compared = [];
  for (const spot of spots.filter(({ kind }) => kind === 'stamp')) {
    await page.evaluate(({ x, z }) => globalThis.capture.place(x + 12, z, 0), spot);
    await page.waitForTimeout(700);
    if (await page.locator('#card[open]').count()) await page.click('#card-close');
    const found = await page.evaluate(() => globalThis.capture.routes());
    if (found) compared.push({ spot, near: found.near, careful: found.careful, gain: found.near.narrow - found.careful.narrow });
  }
  const best = compared.sort((p, q) => q.gain - p.gain)[0];
  check('広い道は、狭い道を歩く長さが短い', compared.length >= 5 && best.gain >= 20 && compared.every(({ gain, near, careful }) => gain > -10 && careful.meters < near.meters * 1.6), compared.map(({ spot, near, careful }) => `${spot.name} ${Math.round(near.narrow)}→${Math.round(careful.narrow)} m（道のり ${Math.round(near.meters)}→${Math.round(careful.meters)} m）`).join('、'));
  check('広い道でも、車道らしい所や道でない土地を歩く長さは増えない', compared.every(({ near, careful }) => careful.road <= near.road + 15 && careful.off <= near.off + 15), compared.map(({ spot, near, careful }) => `${spot.name} ${Math.round(near.road)}→${Math.round(careful.road)} m`).join('、'));
  await page.evaluate(({ x, z }) => globalThis.capture.place(x + 12, z, 0), best.spot);
  await reveal(); await page.getByRole('button', { name: '広い道' }).click();
  await page.waitForTimeout(2500);
  check('広い道を選ぶと、道すじが変わる', Math.abs(await page.evaluate(() => globalThis.capture.route().meters - globalThis.capture.routes().careful.meters)) < 1 && await page.getByRole('button', { name: '広い道', includeHidden: true }).getAttribute('aria-pressed') === 'true', (await page.locator('#routes-buttons').innerText()).replace(/\n+/g, ' '));
  if (device === 'phone') {
    const box = await sheet();
    check('「揺れの後」でも、下の枠が高すぎない', box.height <= 230, `${Math.round(box.height)} px（上限 230）`);
  }
  check('道の幅が出る', /道の幅：/.test(await page.locator('#land').innerText()));
  await shot('land');
  await page.click('#bird');
  await settle();
  await shot('land-above');
  await page.click('#bird');
  // 病院は、揺れの後だけの行き先。診療しているとは限らないことを、いつも出す
  await tab('行き先');
  await press('病院');
  await page.waitForFunction(() => globalThis.capture.route(), null, { timeout: 15000 });
  const hospitals = spots.filter(({ kind }) => kind === 'hospital'), hospitalGoal = await goalName();
  check('災害時救急病院へ案内する', hospitals.some(({ name }) => name === hospitalGoal) && (await page.locator('#reference').innerText()).includes('診療しているとは限りません'), hospitalGoal);
  await go(hospitals[0]);
  await page.waitForSelector('#card[open]');
  const hospital = await page.locator('#card-body').textContent();
  check('病院の案内', ['診療中', '旗が無ければ', 'あくまで参考', '災害時救急病院一覧'].every((word) => hospital.includes(word)), await page.locator('#card-body h2').textContent());
  check('ほかの災害時救急病院も、方角と距離で出る', /ほかの災害時救急病院：.+へ、まっすぐ約 .+地図の外/.test(hospital), hospital.split('\n').find((line) => line.startsWith('ほかの')));
  await shot('hospital');
  await page.click('#card-close');
  await tab('災害の想定');

  // 6. 夜
  await press('なし');
  check('病院は、揺れの後だけの行き先', await page.locator('#goal-hospital').isHidden() && await page.locator('#goal-stamp').getAttribute('aria-pressed') === 'true');
  await tab('時刻と車');
  const trafficDay = await page.locator('#traffic').textContent();
  const glow = () => page.evaluate(() => { const { bowl, glow: read } = globalThis.capture; return bowl && read({ x: bowl.center[0], y: 2, z: bowl.center[1] }).g; });
  const glowDay = await glow();
  await page.locator('#hour').fill('20');
  await page.waitForTimeout(500);
  const glowNight = await glow();
  if (glowNight !== undefined) check('夜の球場では、カモメに照明が当たる（昼は当たらない）', glowDay < 0.05 && glowNight > 0.3, `${glowDay.toFixed(2)} → ${glowNight.toFixed(2)}`);
  check('時刻で車の数の目安が変わる', await page.locator('#traffic').textContent() !== trafficDay, await page.locator('#traffic').textContent());
  await page.evaluate(({ x, z }) => globalThis.capture.place(x, z, -0.8), before);
  await settle();
  await shot('night');

  // 7. 説明と出典
  await page.click('#about');
  const about = await page.locator('#card-body').innerText();
  check('注意書き（最大の想定・必ずこうなるのではない・公式の確認先）', about.includes('最大') && about.includes('必ずこうなる') && about.includes('ハザードマップ'));
  check('この画面についての最初に「あくまで参考」が出る', /^この画面について\s*あくまで参考/.test(about) && about.includes('避難の判断には使わない'));
  check('案内のカードに「あくまで参考」が出る', await page.locator('#card-reference').isVisible());
  await shot('about');
  await page.click('#card-close');
  const reference = page.locator('#reference');
  check('「あくまで参考」が、いつも見える所にある', await reference.isVisible() && (await reference.innerText()).includes('市や気象庁の情報'));
  const credit = page.locator('#credit');
  check('出典が見えている', await credit.isVisible() && /PLATEAU.*地理院タイル.*横浜市.*交通量.*OpenStreetMap/.test(await credit.innerText()));
  const inside = await credit.evaluate((element) => { const { bottom, right } = element.getBoundingClientRect(); return bottom <= innerHeight && right <= innerWidth; });
  check('出典が画面からはみ出していない', inside);
  const leftWords = await bare();
  check('ここまでに出た文字の漢字に、ふりがながある', !leftWords.length, leftWords.slice(0, 3).join('、'));
  check('読み込めなかったタイルが無い', !(await page.locator('#notice').textContent()).includes('読み込めなかった'));
  check('画素の読み返しが 0 回', await page.evaluate(() => globalThis.readbacks) === 0);
  check('画面のエラーが無い', !errors.length, errors.join(' / '));
  const end = await state();
  // 滑らかに動く端末では、クラウドより 1 コマの進みが細かい。描かずに時間だけを早送りして、いろいろな席から自動で歩き、引っかからずに外へ出られるか
  if (device === 'phone') {
    await page.goto('about:blank');
    const quick = await context.newPage();
    await quick.addInitScript(() => {
      const draw = requestAnimationFrame.bind(window);
      let isFast = false, queue = [];
      window.requestAnimationFrame = (call) => (isFast ? queue.push(call) : draw(call));
      globalThis.goFast = () => {
        isFast = true;
        for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear']) WebGL2RenderingContext.prototype[name] = () => {};
      };
      globalThis.pump = (now) => { const calls = queue; queue = []; calls.forEach((call) => call(now)); };
    });
    await quick.goto(`${url}${url.includes('?') ? '&' : '?'}capture`);
    await quick.waitForFunction(() => !document.getElementById('start').disabled, null, { timeout: 60000 });
    await quick.click('#start');
    await quick.waitForFunction(() => globalThis.capture.route(), null, { timeout: 15000 });
    const walks = await quick.evaluate(async () => {
      const { bowl, canStep, isArena, state, route, place, pump } = { ...globalThis.capture, pump: globalThis.pump }, auto = document.getElementById('auto'), card = document.getElementById('card'), stuck = [];
      const rest = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }), isOn = () => auto.textContent.includes('とまる');
      globalThis.goFast();
      await rest(500);
      let now = performance.now(), count = 0;
      const until = now + 25000;
      for (let i = 0; performance.now() < until; i++) {
        const turn = i * 137.5 % 360, far = 62 + i * 17.3 % 48, way = turn * Math.PI / 180, x = bowl.center[0] + Math.sin(way) * far, z = bowl.center[1] - Math.cos(way) * far;
        if (!isArena(x, z)) continue;
        place(x, z, 0, 0.25, 7, true);
        if (!canStep({ x, z }, x, z)) continue; // 歩いては入れない、外側の縁
        const gap = [16, 16, 33, 100][i % 4];
        for (let k = 0; k < 4; k++) pump(now += gap);
        if (isOn()) auto.click();
        auto.click();
        let isOut = false;
        for (let spent = 0; spent < 90000 && !isOut && isOn(); spent += gap) {
          pump(now += gap);
          if (card.open) card.close();
          isOut = !isArena(state().x, state().z);
        }
        count++;
        if (!isOut) stuck.push(`${turn.toFixed(0)} 度 ${far.toFixed(0)} m ${gap} ms → ${state().x.toFixed(1)}, ${state().z.toFixed(1)}（${route()?.meters.toFixed(0)} m）`);
        await rest(0);
      }
      return { count, stuck };
    });
    check('滑らかに動く端末でも、客席から自動で歩いて外へ出られる', walks.count >= 15 && !walks.stuck.length, `${walks.count} か所から${walks.stuck.length ? `。止まった所：${walks.stuck.slice(0, 4).join('、')}` : ''}`);
  }
  await writeFile(`${output}/walk-${device}-result.json`, `${JSON.stringify({ seconds, megabytes, total: bytes / 1e6, ...end, checks }, null, 2)}\n`);
  console.log(`通信の合計 ${(bytes / 1e6).toFixed(1)} MB`);
} finally {
  await browser.close();
}
const wrong = checks.filter(({ ok }) => !ok);
console.log(wrong.length ? `不合格 ${wrong.length} 件` : 'すべて合格');
process.exitCode = wrong.length ? 1 : 0;
