// 行き先までの道すじ：表をたどって折れ線にし、地面に矢印を並べる
import { BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { BLOCKED, KIND } from './kinds.js';
import { STEPS, CURB } from './steps.js';
import { UNREACHED, WAYS, RIVER, weightAt as groundWeight, burdenOf, climbOf, isCornerOpen, buildDescent, CLIMB, INSIDE } from './field.js';

const STREETS = [KIND.street, KIND.road, KIND.sidewalk];
const NEAR = 4; // マス。旗の上や壁ぎわなど、表に無い所にいるときに探す広さ
const MOST = 700; // 矢印の数の上限
const WET = 3; // 水の浅い道で、水を避ける強さ。高潮で 0.5 m 以上の水を歩く長さが、平均 312 → 99 m になる（道のりは 592 → 744 m）
const NARROW = 8; // 広い道で、狭い道を避ける強さ。13 m 未満の道を歩く長さが、平均 137 → 33 m になる（道のりは 592 → 662 m）
const WALL = 3; // 離れて歩く道で、建物に近い所を避ける強さ。効き目は docs/how-it-works.md
const SLOPE = 8; // 坂の少ない道で、続いた坂を避ける強さ。効き目は docs/how-it-works.md
const GENTLE = 2; // 水の浅い道と広い道で、同じくらい安全なら坂を減らすための重さ。3 倍より強いと、水や狭い道を歩く長さが増えて使えなくなる
const PULL = 60; // マス。まっすぐに直すとき、先を見る長さ

export function createRoute(town, onChange) {
  const { left, top, width, height, heights, kinds, depths, widths, nearWall, overWater, onDeck, steps, slopes, carriage } = town;
  const worker = new Worker(new URL('./field-worker.js', import.meta.url), { type: 'module' });
  worker.postMessage({ town: { width, height, heights, kinds, depths, widths, nearWall, overWater, onDeck, steps, slopes, carriage } });
  const reachWaiting = []; // 頼んだ順に答えが届く
  let fields = {}, asked = 0, burdens = {}, isOffRiver = false;
  worker.onmessage = ({ data }) => {
    if (data.reach) { reachWaiting.shift()?.(data.reach); return; }
    if (data.id !== asked) return;
    fields[data.mode] = data.next;
    onChange();
  };
  worker.onerror = () => { fields = {}; };
  const weightAt = (cell, mode) => (kinds[cell] & BLOCKED ? 0 : groundWeight(town, cell) * (burdens[mode]?.(cell) ?? 1) * (isOffRiver && overWater[cell] ? RIVER : 1));

  const xOf = (cell) => left + cell % width + 0.5, zOf = (cell) => top + Math.floor(cell / width) + 0.5;
  // x, z にいちばん近い、歩けるマス
  function footAt(x, z) {
    let best = -1, nearest = Infinity;
    for (let b = -NEAR; b <= NEAR; b++) for (let a = -NEAR; a <= NEAR; a++) {
      const cell = town.cellAt(x + a, z + b), far = Math.hypot(a, b);
      if (cell >= 0 && weightAt(cell) && far < nearest) { nearest = far; best = cell; }
    }
    return best;
  }
  const gateCells = (gates) => gates.map(([x, z, meters]) => [footAt(x, z), meters]).filter(([cell]) => cell >= 0);
  function startCell(next, x, z) {
    let best = -1, nearest = Infinity;
    for (let b = -NEAR; b <= NEAR; b++) for (let a = -NEAR; a <= NEAR; a++) {
      const cell = town.cellAt(x + a, z + b), far = Math.hypot(a, b);
      if (cell >= 0 && next[cell] !== UNREACHED && far < nearest) { nearest = far; best = cell; }
    }
    return best;
  }
  // from から to まで、もとの道すじ（重さの合計が limit）より車道などを長く通らずに、まっすぐ行けるか
  function isStraight(from, to, limit, mode) {
    const x = from % width, z = Math.floor(from / width), dx = to % width - x, dz = Math.floor(to / width) - z;
    const parts = Math.ceil(Math.hypot(dx, dz) * (onDeck[from] === INSIDE ? 8 : 2)); // 球場の中は段差が多いので、角も細かく見る
    const stride = Math.hypot(dx, dz) / parts;
    let before = from, sum = 0;
    for (let i = 1; i <= parts; i++) {
      const cell = Math.round(z + dz * i / parts) * width + Math.round(x + dx * i / parts);
      const weight = weightAt(cell, mode);
      sum += weight * stride;
      if ((steps[cell] === STEPS || steps[cell] === CURB) && steps[before] !== steps[cell]) return false; // 近道のために階段や縁石へ入らない
      if (!weight || sum > limit || Math.abs(heights[cell] - heights[before]) > climbOf(town, before, cell)) return false;
      if (cell % width !== before % width && Math.abs(cell - before) > 1 && !isCornerOpen(town, before, cell)) return false;
      before = cell;
    }
    return true;
  }
  // 2 階の通路の上の客席にいるとき、床が 1 つの客席まで下りるマスの並び。ほかでは空
  let descent = null;
  function stepDown(x, z) {
    let cell = town.cellAt(x, z);
    if (!town.isUpper || !town.upper[cell]) return [];
    descent ??= buildDescent(town);
    const cells = [cell];
    while (descent[cell] < 8) {
      const [dx, dz] = WAYS[descent[cell]];
      cells.push(cell += dz * width + dx);
      if (!town.upper[cell]) break;
    }
    return cells;
  }
  // 客席の上だけを通って、まっすぐ下りられるか
  function isStraightDown(from, to) {
    const x = from % width, z = Math.floor(from / width), dx = to % width - x, dz = Math.floor(to / width) - z, parts = Math.ceil(Math.hypot(dx, dz) * 2);
    for (let i = 1, before = from; i <= parts; i++) {
      const cell = Math.round(z + dz * i / parts) * width + Math.round(x + dx * i / parts);
      if (cell !== to && !town.upper[cell] || town.rims[cell] || Math.abs((town.upper[cell] || heights[cell]) - (town.upper[before] || heights[before])) > CLIMB[2]) return false;
      before = cell;
    }
    return true;
  }
  // いまの所から行き先までの点 [x, z] の並び。着けないときは null。lead は、上の客席を下りる分の点の数
  function trace(mode, x, z) {
    const next = fields[mode];
    if (!next) return null;
    const down = stepDown(x, z), lead = [];
    for (let i = 0; i < down.length - 1;) {
      let far = i + 1;
      for (let j = i + 2; j < down.length; j++) if (isStraightDown(down[i], down[j])) far = j;
      lead.push([xOf(down[i]), zOf(down[i])]);
      i = far;
    }
    if (down.length) [x, z] = [xOf(down.at(-1)), zOf(down.at(-1))];
    let cell = startCell(next, x, z);
    if (cell < 0) return null;
    const cells = [cell];
    while (next[cell] < 8 && cells.length < width * height) {
      const [dx, dz] = WAYS[next[cell]];
      cells.push(cell += dz * width + dx);
    }
    const corners = [cells[0]];
    for (let i = 0; i < cells.length - 1;) {
      let far = i + 1, sum = 0;
      for (let j = i + 1; j < Math.min(cells.length, i + PULL); j++) {
        const gap = Math.abs(cells[j] - cells[j - 1]);
        sum += weightAt(cells[j], mode) * (gap === 1 || gap === width ? 1 : Math.SQRT2);
        if (j > i + 1 && isStraight(cells[i], cells[j], sum, mode)) far = j;
      }
      corners.push(cells[far]);
      i = far;
    }
    return { points: [...lead, ...corners.map((c) => [xOf(c), zOf(c)])], lead: lead.length };
  }

  const arrow = new BufferGeometry();
  arrow.setAttribute('position', new Float32BufferAttribute([0, 0, -0.55, 0.6, 0, 0.1, 0.6, 0, 0.5, 0, 0, -0.15, -0.6, 0, 0.5, -0.6, 0, 0.1], 3));
  arrow.setIndex([0, 3, 1, 1, 3, 2, 0, 5, 3, 5, 4, 3]);
  const mesh = new InstancedMesh(arrow, new MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.92, depthWrite: false, side: 2, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }), MOST);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.count = 0;
  const matrix = new Matrix4();

  return {
    mesh,
    // x, z から radius m までで、行き先まで歩いて行ける、いちばん近い道 [x, z]。無ければ null
    streetNear(x, z, radius) {
      const next = fields.near;
      let best = -1, nearest = radius;
      for (let b = -radius; next && b <= radius; b++) for (let a = -radius; a <= radius; a++) {
        const cell = town.cellAt(x + a, z + b), far = Math.hypot(a, b);
        if (cell >= 0 && next[cell] !== UNREACHED && STREETS.includes(kinds[cell]) && far < nearest) { nearest = far; best = cell; }
      }
      return best < 0 ? null : [xOf(best), zOf(best)];
    },
    // 行き先を決め直す。hazard が { water: 水の種類の番号 } なら水の浅い道、{ narrow: true } なら広い道、{ wall: true } なら建物から離れて歩く道、{ slope: true } なら坂の少ない道も、careful として作る。水と狭い道では、坂も少し避ける gentle も作る。前の道すじは、新しい表が届くまで消しておく
    // gates（askAround と同じ形）は、近い道だけで使う。範囲の外の水の深さや道の幅は分からないので、careful では選ばない
    // offRiver なら、川を渡る橋をなるべく避ける
    setGoals(spots, hazard, gates, offRiver = false) {
      fields = {};
      const avoid = hazard && { ...hazard, strength: hazard.slope ? SLOPE : hazard.wall ? WALL : hazard.narrow ? NARROW : WET };
      const gentle = avoid && (hazard.narrow || hazard.water >= 0) && { ...avoid, gentle: GENTLE };
      burdens = avoid ? { careful: burdenOf(town, avoid), ...(gentle && { gentle: burdenOf(town, gentle) }) } : {};
      isOffRiver = offRiver;
      mesh.count = 0;
      const goals = spots.map(({ x, z }) => town.cellAt(x, z));
      worker.postMessage({ id: ++asked, mode: 'near', goals, gates: gateCells(gates), offRiver });
      if (avoid) worker.postMessage({ id: asked, mode: 'careful', goals, avoid, offRiver });
      if (gentle) worker.postMessage({ id: asked, mode: 'gentle', goals, avoid: gentle, offRiver });
    },
    // spots のうちいちばん近い所まで、limit m までで歩ける所の表（マスごとの長さ m。着けない所は Infinity）
    // gates は、範囲の外の行き先から道が入ってくる所 [x, z, そこまでの長さ m] の並び
    askAround(spots, limit, gates = [], offRiver = false) {
      const starts = spots.map(({ x, z }) => footAt(x, z)).filter((cell) => cell >= 0);
      return new Promise((resolve) => { reachWaiting.push(resolve); worker.postMessage({ around: { starts, limit, gates: gateCells(gates), offRiver } }); });
    },
    // x, z から limit m までに歩いて着ける所の表（buildReaches の 2 つ。マスごとの長さ m で、着けない所は Infinity）
    askReach(x, z, limit, avoid) {
      const start = stepDown(x, z).at(-1) ?? footAt(x, z);
      if (start < 0) return Promise.resolve(null);
      return new Promise((resolve) => { reachWaiting.push(resolve); worker.postMessage({ reach: { start, limit, avoid } }); });
    },
    // 道すじをたどって { points, lead, meters, ahead } を返す。lead は、2 階の通路の上の客席を下りる分の点の数。ahead は少し先の点（矢印の向きに使う）
    find(mode, x, z, lookAhead) {
      const traced = trace(mode, x, z);
      if (!traced) return null;
      const { points, lead } = traced;
      points[0] = [x, z];
      let meters = 0, ahead = points.at(-1), found = false;
      for (let i = 1; i < points.length; i++) {
        const [px, pz] = points[i - 1], [qx, qz] = points[i], length = Math.hypot(qx - px, qz - pz);
        if (!found && meters + length >= lookAhead) {
          const t = (lookAhead - meters) / length;
          ahead = [px + (qx - px) * t, pz + (qz - pz) * t];
          found = true;
        }
        meters += length;
      }
      return { points, lead, meters, ahead };
    },
    // 矢印を spacing m ごとに置く。heightOf(x, z, 上の床か) は、その場所で矢印を置く高さ
    draw(route, { size, spacing, heightOf }) {
      let count = 0, rest = spacing;
      for (let i = 1; route && i < route.points.length; i++) {
        const [px, pz] = route.points[i - 1], [qx, qz] = route.points[i], length = Math.hypot(qx - px, qz - pz);
        for (; rest < length && count < MOST; rest += spacing) {
          const x = px + (qx - px) * rest / length, z = pz + (qz - pz) * rest / length;
          mesh.setMatrixAt(count++, matrix.makeRotationY(Math.atan2(-(qx - px), -(qz - pz))).scale({ x: size, y: 1, z: size }).setPosition(x, heightOf(x, z, i <= route.lead), z));
        }
        rest -= length;
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
