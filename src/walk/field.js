// 行き先から逆向きに広げて、どのマスからでも「次にどちらへ進めば近いか」が分かる表を作る
import { BLOCKED, KIND } from './kinds.js';
import { isNarrow, WIDTHS } from './width.js';

const STEP = 0.6; // m。town.js と同じ
export const UNREACHED = 255;
// 8 つの向き [列, 行]。0〜3 が縦横、4〜7 が斜め
export const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
const BACK = [2, 3, 0, 1, 6, 7, 4, 5];
// 1 m 進む重さ。歩道を通り、車道は短く横切り、建物のまわりの敷地や植え込みは避ける
const WEIGHT = { [KIND.sidewalk]: 10, [KIND.street]: 12, [KIND.road]: 30, [KIND.land]: 26, [KIND.planting]: 34 };
const BESIDE_WALL = 5;

const OUTSIDE = WEIGHT[KIND.street]; // 範囲の外の道を 1 m 進む重さ。範囲の中の道すじは、平均で歩道の 1.22 倍だった
export const weightOf = (kind) => WEIGHT[kind] ?? 0; // 0 は通れない
export const DEEP = 0.5; // m。ひざの上。これより深い水を「深い水」とする
const DEEPEST = 3; // m。これより深い水は、同じ重さにする
// 避けたいものがある所の重さの倍率を、マスの番号から答える関数。avoid は { water: 水の種類の番号, strength }（深い水）か { narrow: true, strength }（狭い道）。無ければ 1 倍
// depths は 3 つずつ並ぶ深さ（値 ÷ 25 が m）
export function burdenOf({ depths, widths }, avoid) {
  if (!avoid) return () => 1;
  if (avoid.narrow) return (cell) => 1 + avoid.strength * WIDTHS[widths[cell]].clog;
  return (cell) => 1 + avoid.strength * Math.min(depths[cell * 3 + avoid.water] / 25, DEEPEST);
}

// マスごとの、1 m 進む重さ。0 は通れない
// closed(マスの番号) が true の所は、通れないことにする
function weigh({ width, height, kinds }, burden, closed = () => false) {
  const count = width * height, weights = new Uint16Array(count);
  let heaviest = 0;
  for (let i = 0; i < count; i++) {
    if (kinds[i] & BLOCKED || closed(i)) continue;
    const weight = weightOf(kinds[i]), column = i % width;
    if (!weight) continue;
    const wall = (column && kinds[i - 1] & BLOCKED) || (column < width - 1 && kinds[i + 1] & BLOCKED) || (i >= width && kinds[i - width] & BLOCKED) || (i < count - width && kinds[i + width] & BLOCKED);
    weights[i] = Math.round((weight + (wall ? BESIDE_WALL : 0)) * burden(i));
    heaviest = Math.max(heaviest, weights[i]);
  }
  return { weights, heaviest };
}

// starts（[マスの番号, 初めの重さ] の並び）から、重さの小さい順に広げる。begin(マス) は、そこから広げ始めるときに呼ぶ。reached(先のマス, 元のマス, 向き) が false を返した所へは広げない
function spread({ width, height, heights }, { weights, heaviest }, starts, reached, begin) {
  const cost = new Uint32Array(width * height).fill(0xffffffff);
  const buckets = Array.from({ length: Math.ceil(heaviest * Math.SQRT2) + 2 }, () => []);
  const later = [...starts].sort((a, b) => b[1] - a[1]); // 後ろほど軽い
  let waiting = 0;
  for (let now = 0; waiting || later.length; now++) {
    const bucket = buckets[now % buckets.length];
    while (later.length && later.at(-1)[1] <= now) {
      const [start] = later.pop();
      if (cost[start] <= now) continue;
      cost[start] = now;
      begin(start);
      bucket.push(start);
      waiting++;
    }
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
        if (total >= cost[other] || reached(other, cell, way) === false) continue;
        cost[other] = total;
        buckets[total % buckets.length].push(other);
        waiting++;
      }
    }
  }
}

// starts のマス（いちばん近い所）から、道すじと同じ道の選び方で歩いた長さ m の表。limit m より先は Infinity
// gates（[マス, そこまでの長さ m] の並び）は、範囲の外の行き先から道が入ってくる所
// 長さは 8 つの向きだけで測るので、まっすぐ歩くより最大 8% 長く出る（範囲は狭めになる）
export function buildReach(town, starts, limit, closed, gates = []) {
  const meters = new Float32Array(town.width * town.height).fill(Infinity);
  const before = new Map(starts.map((start) => [start, 0]));
  for (const [cell, far] of gates) before.set(cell, Math.min(far, before.get(cell) ?? Infinity));
  spread(town, weigh(town, () => 1, closed), [...before].map(([cell, far]) => [cell, Math.round(far * OUTSIDE)]), (other, cell, way) => {
    const far = meters[cell] + (way > 3 ? Math.SQRT2 : 1);
    if (far > limit) return false;
    meters[other] = far;
  }, (start) => { meters[start] = before.get(start); });
  return meters;
}

// 歩いて着ける範囲の 2 つの表：all はどこを通ってもよいとき、clean は avoid（深い水か狭い道）を通らないとき
export function buildReaches(town, start, limit, avoid) {
  const all = buildReach(town, [start], limit);
  if (!avoid) return { all, clean: all };
  const { kinds, depths, widths } = town;
  if (!avoid.narrow) {
    const isDeep = (cell) => depths[cell * 3 + avoid.water] / 25 >= DEEP;
    return { all, clean: isDeep(start) ? new Float32Array(all.length).fill(Infinity) : buildReach(town, [start], limit, isDeep) };
  }
  // 狭い道の上にいるときは、そこから出るまでの間だけは通ってよいことにする
  const isThin = (cell) => [KIND.street, KIND.road, KIND.sidewalk].includes(kinds[cell]) && isNarrow(widths[cell]);
  let exit = Infinity;
  for (let i = 0; i < all.length; i++) if (all[i] < exit && !isThin(i)) exit = all[i];
  return { all, clean: buildReach(town, [start], limit, (cell) => all[cell] > exit && isThin(cell)) };
}

// goals はマスの番号の並び。gates（[マス, そこまでの長さ m] の並び）は、範囲の外の行き先から道が入ってくる所。返すのは、マスごとの WAYS の番号（行き先の上は 254、着けない所は UNREACHED）
export function buildField(town, goals, avoid, gates = []) {
  const next = new Uint8Array(town.width * town.height).fill(UNREACHED);
  spread(town, weigh(town, burdenOf(town, avoid)), [...goals.map((goal) => [goal, 0]), ...gates.map(([cell, far]) => [cell, Math.round(far * OUTSIDE)])], (other, _, way) => { next[other] = BACK[way]; }, (goal) => { next[goal] = 254; });
  return next;
}
