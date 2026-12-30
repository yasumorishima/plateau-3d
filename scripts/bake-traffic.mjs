// 街を歩く画面で車の数の目安にする、1 時間ごとの交通量の平均を作る（数秒）。
// 使い方：node scripts/bake-traffic.mjs yokohama/kannai
// 元のデータ：https://github.com/yasumorishima/japan-road-traffic （国土交通省の交通量 API を毎日保存したもの）
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const [city, place] = process.argv[2].split('/');
const folder = new URL(`../areas/${city}/walks/${place}/`, import.meta.url);
const { traffic: { counter, days: [from, to] } } = JSON.parse(await readFile(new URL('scene.json', folder), 'utf8'));
const RELEASES = 'https://github.com/yasumorishima/japan-road-traffic/releases/download';

const days = [];
const dateOf = (text) => new Date(`${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}T00:00:00Z`);
for (let day = dateOf(from); day <= dateOf(to); day.setUTCDate(day.getUTCDate() + 1)) days.push(day.toISOString().slice(0, 10).replaceAll('-', ''));

const sums = { weekday: [], weekend: [] };
for (const list of Object.values(sums)) for (let hour = 0; hour < 24; hour++) list.push({ hours: 0, vehicles: 0, large: 0 });
await Promise.all(days.map(async (day) => {
  const res = await fetch(`${RELEASES}/raw-${day.slice(0, 6)}/loop_1h_road3_${day}.csv.gz`);
  if (!res.ok) throw new Error(`${res.status} ${day}`);
  const [head, ...rows] = gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).map((line) => line.split(','));
  const at = (name) => {
    const index = head.indexOf(name);
    if (index < 0) throw new Error(`列がありません：${name}`);
    return index;
  };
  const [time, id] = [at('時間コード'), at('常時観測点コード')];
  const columns = (names) => ['上り', '下り'].flatMap((side) => names.map((name) => at(`${side}・${name}`)));
  const all = columns(['小型交通量', '大型交通量', '車種判別不能交通量']), large = columns(['大型交通量']), faults = columns(['停電', 'ループ異常', '超音波異常', '欠測']);
  const weekend = [0, 6].includes(dateOf(day).getUTCDay());
  const add = (row, list) => list.reduce((sum, i) => sum + Number(row[i]), 0);
  for (const row of rows) {
    if (row[id] !== counter || faults.some((i) => row[i] !== '0') || all.some((i) => row[i] === '')) continue;
    const sum = sums[weekend ? 'weekend' : 'weekday'][Number(row[time].slice(8, 10))];
    sum.hours++;
    sum.vehicles += add(row, all);
    sum.large += add(row, large);
  }
}));
const average = (list) => list.map(({ hours, vehicles, large }, hour) => {
  if (!hours) throw new Error(`${hour} 時の値がありません`);
  return [Math.round(vehicles / hours), Math.round(large / hours)];
});
const result = { from, to, weekday: average(sums.weekday), weekend: average(sums.weekend) }; // [台数, そのうち大型]
await writeFile(new URL('traffic.json', folder), `${JSON.stringify(result)}\n`);
console.log(result.weekday.map(([n]) => n).join(' '), '/', result.weekend.map(([n]) => n).join(' '));
