// 行き先から逆向きに広げて、どのマスからでも「次にどちらへ進めば近いか」が分かる表を作る
import { BLOCKED, KIND } from './kinds.js';
import { isNarrow, WIDTHS } from './width.js';

// 1 マスで上り下りできる段差 m。どちらも階段の外・片方が階段・両方が階段のとき（bake-walk.mjs の STEP は、はじめの値と合わせる）
export const CLIMB = [0.6, 0.95, 1.15];
export const STAIR = 2; // onDeck の値。階段の上
export const INSIDE = 3; // 球場の中。客席の段は階段と同じように上り下りできる
export const climbOf = ({ onDeck }, from, to) => CLIMB[(onDeck[from] >= STAIR) + (onDeck[to] >= STAIR)];
// 斜めに進むとき、両どなりのマスとも段差なく行き来できるか（段差の角をまたがない）。from と to は斜めどなりのマス
export function isCornerOpen(town, from, to) {
  if (!(town.onDeck[from] >= STAIR || town.onDeck[to] >= STAIR)) return true;
  const column = to % town.width - from % town.width, sides = [from + column, to - column];
  return sides.every((side) => [from, to].every((cell) => Math.abs(town.heights[side] - town.heights[cell]) <= climbOf(town, cell, side)));
}
export const UNREACHED = 255;
// 8 つの向き [列, 行]。0〜3 が縦横、4〜7 が斜め
export const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
const BACK = [2, 3, 0, 1, 6, 7, 4, 5];
// 1 m 進む重さ。歩道を通り、車道は短く横切り、建物のまわりの敷地や植え込みは避ける
const WEIGHT = { [KIND.sidewalk]: 10, [KIND.street]: 12, [KIND.road]: 30, [KIND.land]: 26, [KIND.planting]: 34, [KIND.rail]: 60 };
const BESIDE_WALL = 5;

const OUTSIDE = WEIGHT[KIND.street]; // 範囲の外の道を 1 m 進む重さ。範囲の中の道すじは、平均で歩道の 1.22 倍だった
const YARD = 60; // 建物に近い土地（建物の敷地）を 1 m 進む重さ。公園の中ほどなど、建物から離れた土地は WEIGHT のまま
// 2 階の通路や建物の下（onDeck）も同じ重さ。催しのときに入れないことがあるので、近道には使わない
const INDOORS = 600; // 球場の中を 1 m 進む重さ。ふだんは入れないので、外から外へ通り抜ける道には使わない。中にいるときは、外へ出る道を案内する
const LOTS = [KIND.land, KIND.planting, KIND.rail];
// town のマスを 1 m 進む重さ。0 は通れない
const ON_STEPS = [1, 8, 2, 8]; // 段差の無い所・階段の上・そのまわり・縁石（steps.js）に掛ける重さ。まわりも階段と同じ重さにすると、脇を回っても得にならず階段を通る。効き目は docs/how-it-works.md
export const weightAt = ({ kinds, nearWall, onDeck, steps }, cell) => (onDeck[cell] === INSIDE ? INDOORS : onDeck[cell] || nearWall[cell] && LOTS.includes(kinds[cell]) ? YARD : WEIGHT[kinds[cell]] ?? 0) * ON_STEPS[steps[cell]];
export const DEEP = 0.5; // m。ひざの上。これより深い水を「深い水」とする
const DEEPEST = 3; // m。これより深い水は、同じ重さにする
// 避けたいものがある所の重さの倍率を、マスの番号から答える関数。avoid は { water: 水の種類の番号, strength }（深い水）か { narrow: true, strength }（狭い道）か { wall: true, strength }（建物に近い所。strength 倍）。無ければ 1 倍
// depths は 3 つずつ並ぶ深さ（値 ÷ 25 が m）
// 車道と、車道らしい所か。歩道と車道の区別が無い道（関内では道の 8 割）では、端から MIDDLE m より内側を車道らしい所とみなす
const MIDDLE = 4;
const OFF_CARRIAGE = 3; // 道の上の 400 か所から測って、車道らしい所を歩く長さが近い道より増える所が無くなる強さ
const OFF_WAY = 2; // 水の浅い道と広い道で、車道らしい所と道でない土地に掛ける重さ。避けるもののために、そこへ出ないようにする
export const isOffRoad = (kind) => LOTS.includes(kind);
export function findCarriage({ width, height, kinds }) {
  const count = width * height, far = new Float32Array(count), carriage = new Uint8Array(count);
  for (let i = 0; i < count; i++) far[i] = kinds[i] === KIND.street || kinds[i] === KIND.road ? Infinity : 0;
  const pass = (from, to, step) => {
    for (let i = from; i !== to; i += step) {
      if (far[i]) far[i] = Math.min(far[i], far[i - step] + 1, far[i - step * width] + 1, far[i - step * (width + 1)] + Math.SQRT2, far[i - step * (width - 1)] + Math.SQRT2);
    }
  };
  pass(width + 1, count, 1);
  pass(count - width - 2, -1, -1);
  for (let i = 0; i < count; i++) carriage[i] = kinds[i] === KIND.road || kinds[i] === KIND.street && far[i] > MIDDLE ? 1 : 0;
  return carriage;
}

// avoid.gentle があれば、続いた坂にも gentle 倍の重さを掛ける
export function burdenOf(town, avoid) {
  if (!avoid) return () => 1;
  const { kinds, depths, widths, nearWall, slopes, carriage } = town;
  if (avoid.gentle) {
    const { gentle, ...rest } = avoid, burden = burdenOf(town, rest);
    return (cell) => burden(cell) * (slopes[cell] ? gentle : 1);
  }
  if (avoid.slope) return (cell) => (slopes[cell] ? avoid.strength : 1);
  // 建物から離れるかわりに、車道や、道でない土地（敷地や線路の脇など）へ出ないようにする
  if (avoid.wall) return (cell) => (carriage[cell] ? avoid.strength * OFF_CARRIAGE : nearWall[cell] || isOffRoad(kinds[cell]) ? avoid.strength : 1);
  const spill = (cell) => (carriage[cell] || isOffRoad(kinds[cell]) ? OFF_WAY : 1);
  if (avoid.narrow) return (cell) => (1 + avoid.strength * WIDTHS[widths[cell]].clog) * spill(cell);
  return (cell) => (1 + avoid.strength * Math.min(depths[cell * 3 + avoid.water] / 25, DEEPEST)) * spill(cell);
}

export const RIVER = 4; // offRiver のとき、水の上を渡る道に掛ける重さ。津波のとき、無理なく避けられるなら川を渡らないようにする

// マスごとの、1 m 進む重さ。0 は通れない
// closed(マスの番号) が true の所は、通れないことにする
function weigh(town, burden, offRiver, closed = () => false) {
  const { width, height, kinds } = town, count = width * height, weights = new Uint16Array(count);
  let heaviest = 0;
  for (let i = 0; i < count; i++) {
    if (kinds[i] & BLOCKED || closed(i)) continue;
    const weight = weightAt(town, i), column = i % width;
    if (!weight) continue;
    const wall = (column && kinds[i - 1] & BLOCKED) || (column < width - 1 && kinds[i + 1] & BLOCKED) || (i >= width && kinds[i - width] & BLOCKED) || (i < count - width && kinds[i + width] & BLOCKED);
    weights[i] = Math.round((weight + (wall ? BESIDE_WALL : 0)) * burden(i) * (offRiver && town.overWater[i] ? RIVER : 1));
    heaviest = Math.max(heaviest, weights[i]);
  }
  return { weights, heaviest };
}

// starts（[マスの番号, 初めの重さ] の並び）から、重さの小さい順に広げる。begin(マス) は、そこから広げ始めるときに呼ぶ。reached(先のマス, 元のマス, 向き) が false を返した所へは広げない
function spread({ width, height, heights, onDeck }, { weights, heaviest }, starts, reached, begin) {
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
        if (!weights[other] || Math.abs(heights[other] - heights[cell]) > climbOf({ onDeck }, cell, other)) continue;
        if (way > 3 && (!weights[row * width + c] || !weights[r * width + column])) continue; // 角は斜めに通らない
        if (way > 3 && !isCornerOpen({ width, heights, onDeck }, cell, other)) continue;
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
export function buildReach(town, starts, limit, closed, gates = [], offRiver = false) {
  const meters = new Float32Array(town.width * town.height).fill(Infinity);
  const before = new Map(starts.map((start) => [start, 0]));
  for (const [cell, far] of gates) before.set(cell, Math.min(far, before.get(cell) ?? Infinity));
  spread(town, weigh(town, () => 1, offRiver, closed), [...before].map(([cell, far]) => [cell, Math.round(far * OUTSIDE)]), (other, cell, way) => {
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

// 2 階の通路の上にある客席から、床が 1 つの客席や通路まで下りる向きの表（WAYS の番号）。道すじの表は下の床だけで作るので、上にいるときは、先にこれで下りる
export function buildDescent({ width, height, heights, upper, rims, onDeck }) {
  const next = new Uint8Array(width * height).fill(UNREACHED), weights = new Uint16Array(width * height), floors = heights.slice(), starts = [];
  upper.forEach((floor, cell) => {
    if (rims[cell]) return;
    if (floor) floors[cell] = floor;
    else if (onDeck[cell] !== INSIDE) return; // 屋根のある通路へ、階段で直接下りる所もある
    else starts.push([cell, 0]);
    weights[cell] = 10;
  });
  if (!starts.length) return next;
  spread({ width, height, heights: floors, onDeck: new Uint8Array(width * height).fill(INSIDE) }, { weights, heaviest: 10 }, starts, (other, _, way) => { next[other] = BACK[way]; }, () => {});
  return next;
}

// goals はマスの番号の並び。gates（[マス, そこまでの長さ m] の並び）は、範囲の外の行き先から道が入ってくる所。返すのは、マスごとの WAYS の番号（行き先の上は 254、着けない所は UNREACHED）
export function buildField(town, goals, avoid, gates = [], offRiver = false) {
  const next = new Uint8Array(town.width * town.height).fill(UNREACHED);
  spread(town, weigh(town, burdenOf(town, avoid), offRiver), [...goals.map((goal) => [goal, 0]), ...gates.map(([cell, far]) => [cell, Math.round(far * OUTSIDE)])], (other, _, way) => { next[other] = BACK[way]; }, (goal) => { next[goal] = 254; });
  return next;
}
