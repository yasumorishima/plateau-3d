// 街を歩く画面で車の数の目安にする、1 時間ごとの交通量の平均を作る（数秒）。
// 使い方：node scripts/bake-traffic.mjs yokohama/kannai
// 公開のたびと毎週、pages.yml でも動かす。値がそろわないときは書きかえずに失敗し、前の値を残す
// 元のデータ：https://github.com/yasumorishima/japan-road-traffic （国土交通省の交通量 API を毎日保存したもの）
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const [city, place] = process.argv[2].split('/');
const folder = new URL(`../areas/${city}/walks/${place}/`, import.meta.url);
const { traffic: { counter, days: span } } = JSON.parse(await readFile(new URL('scene.json', folder), 'utf8'));
const RELEASES = 'https://github.com/yasumorishima/japan-road-traffic/releases/download';

const LATE = 7; // 日。保存が遅れていても、この日数まではさかのぼる
const dateOf = (text) => new Date(`${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}T00:00:00Z`);
const dayBefore = (count) => new Date(Date.now() + 9 * 3600e3 - count * 86400e3).toISOString().slice(0, 10).replaceAll('-', ''); // 日本の日付

// 祝日と年末年始は、土日と同じ組に入れる
const holidayFile = await fetch('https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv');
if (!holidayFile.ok) throw new Error(`祝日の一覧：${holidayFile.status}`);
const holidays = new Set(new TextDecoder('shift_jis').decode(await holidayFile.arrayBuffer()).split(/\r?\n/).slice(1).filter(Boolean).map((line) => line.split(',')[0].split('/').map((part) => part.padStart(2, '0')).join('')));
if (holidays.size < 100) throw new Error('祝日の一覧を読めません');
const isRest = (day) => [0, 6].includes(dateOf(day).getUTCDay()) || holidays.has(day) || day.slice(4) >= '1229' || day.slice(4) <= '0103';

const files = (await Promise.all(Array.from({ length: span + LATE }, async (_, i) => {
  const day = dayBefore(i + 1);
  const res = await fetch(`${RELEASES}/raw-${day.slice(0, 6)}/loop_1h_road3_${day}.csv.gz`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${day}`);
  return { day, bytes: Buffer.from(await res.arrayBuffer()) };
}))).filter(Boolean).slice(0, span);
if (files.length < span / 2) throw new Error(`${files.length} 日分しかありません`);
const [to, from] = [files[0].day, files.at(-1).day];

const sums = { weekday: [], weekend: [] };
for (const list of Object.values(sums)) for (let hour = 0; hour < 24; hour++) list.push({ hours: 0, vehicles: 0, large: 0 });
for (const { day, bytes } of files) {
  const [head, ...rows] = gunzipSync(bytes).toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).map((line) => line.split(','));
  const at = (name) => {
    const index = head.indexOf(name);
    if (index < 0) throw new Error(`列がありません：${name}`);
    return index;
  };
  const [time, id] = [at('時間コード'), at('常時観測点コード')];
  const columns = (names) => ['上り', '下り'].flatMap((side) => names.map((name) => at(`${side}・${name}`)));
  const all = columns(['小型交通量', '大型交通量', '車種判別不能交通量']), large = columns(['大型交通量']), faults = columns(['停電', 'ループ異常', '超音波異常', '欠測']);
  const weekend = isRest(day);
  const add = (row, list) => list.reduce((sum, i) => sum + Number(row[i]), 0);
  for (const row of rows) {
    if (row[id] !== counter || faults.some((i) => row[i] !== '0') || all.some((i) => row[i] === '')) continue;
    const sum = sums[weekend ? 'weekend' : 'weekday'][Number(row[time].slice(8, 10))];
    sum.hours++;
    sum.vehicles += add(row, all);
    sum.large += add(row, large);
  }
}
const average = (list) => list.map(({ hours, vehicles, large }, hour) => {
  if (!hours) throw new Error(`${hour} 時の値がありません`);
  return [Math.round(vehicles / hours), Math.round(large / hours)];
});
const result = { from, to, weekday: average(sums.weekday), weekend: average(sums.weekend) }; // [台数, そのうち大型]
await writeFile(new URL('traffic.json', folder), `${JSON.stringify(result)}\n`);
console.log(`${from}〜${to}（${files.length} 日）`, result.weekday.map(([n]) => n).join(' '), '/', result.weekend.map(([n]) => n).join(' '));
