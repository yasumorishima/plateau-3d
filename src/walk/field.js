// 行き先から逆向きに広げて、どのマスからでも「次にどちらへ進めば近いか」が分かる表を作る
import { BLOCKED, KIND } from './kinds.js';
import { WIDTHS } from './width.js';

const STEP = 0.6; // m。town.js と同じ
export const UNREACHED = 255;
// 8 つの向き [列, 行]。0〜3 が縦横、4〜7 が斜め
export const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
const BACK = [2, 3, 0, 1, 6, 7, 4, 5];
// 1 m 進む重さ。歩道を通り、車道は短く横切り、建物のまわりの敷地や植え込みは避ける
const WEIGHT = { [KIND.sidewalk]: 10, [KIND.street]: 12, [KIND.road]: 30, [KIND.land]: 26, [KIND.planting]: 34 };
const BESIDE_WALL = 5;

export const weightOf = (kind) => WEIGHT[kind] ?? 0; // 0 は通れない
const DEEPEST = 3; // m。これより深い水は、同じ重さにする
// 避けたいものがある所の重さの倍率を、マスの番号から答える関数。avoid は { water: 水の種類の番号, strength }（深い水）か { narrow: true, strength }（狭い道）。無ければ 1 倍
// depths は 3 つずつ並ぶ深さ（値 ÷ 25 が m）
export function burdenOf({ depths, widths }, avoid) {
  if (!avoid) return () => 1;
  if (avoid.narrow) return (cell) => 1 + avoid.strength * WIDTHS[widths[cell]].clog;
  return (cell) => 1 + avoid.strength * Math.min(depths[cell * 3 + avoid.water] / 25, DEEPEST);
}

// goals はマスの番号の並び。返すのは、マスごとの WAYS の番号（行き先の上は 254、着けない所は UNREACHED）
export function buildField(town, goals, avoid) {
  const { width, height, heights, kinds } = town, burden = burdenOf(town, avoid);
  const count = width * height;
  const next = new Uint8Array(count).fill(UNREACHED);
  const cost = new Uint32Array(count).fill(0xffffffff);
  const weights = new Uint16Array(count);
  let heaviest = 0;
  for (let i = 0; i < count; i++) {
    if (kinds[i] & BLOCKED) continue;
    const weight = weightOf(kinds[i]), column = i % width;
    if (!weight) continue;
    const wall = (column && kinds[i - 1] & BLOCKED) || (column < width - 1 && kinds[i + 1] & BLOCKED) || (i >= width && kinds[i - width] & BLOCKED) || (i < count - width && kinds[i + width] & BLOCKED);
    weights[i] = Math.round((weight + (wall ? BESIDE_WALL : 0)) * burden(i));
    heaviest = Math.max(heaviest, weights[i]);
  }
  const buckets = Array.from({ length: Math.ceil(heaviest * Math.SQRT2) + 2 }, () => []);
  for (const goal of goals) { cost[goal] = 0; next[goal] = 254; buckets[0].push(goal); }
  let waiting = goals.length;
  for (let now = 0; waiting; now++) {
    const bucket = buckets[now % buckets.length];
    while (bucket.length) {
      const cell = bucket.pop();
      waiting--;
      if (cost[cell] !== now) continue;
      const column = cell % width, row = (cell - column) / width;
      for (let way = 0; way < 8; way++) {
        const [dx, dz] = WAYS[way];
        const c = column + dx, r = row + dz;
        if (c < 0 || r < 0 || c >= width || r >= height) continue;
        const other = r * width + c;
        if (!weights[other] || Math.abs(heights[other] - heights[cell]) > STEP) continue;
        if (way > 3 && (!weights[row * width + c] || !weights[r * width + column])) continue; // 角は斜めに通らない
        const total = now + Math.round((weights[cell] + weights[other]) / 2 * (way > 3 ? Math.SQRT2 : 1));
        if (total >= cost[other]) continue;
        cost[other] = total;
        next[other] = BACK[way];
        buckets[total % buckets.length].push(other);
        waiting++;
      }
    }
  }
  return next;
}
