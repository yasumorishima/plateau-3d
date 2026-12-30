// 行き先までの道すじ：表をたどって折れ線にし、地面に矢印を並べる
import { BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { BLOCKED } from './kinds.js';
import { UNREACHED, WAYS, weightOf } from './field.js';

const NEAR = 4; // マス。旗の上や壁ぎわなど、表に無い所にいるときに探す広さ
const MOST = 700; // 矢印の数の上限
const PULL = 60; // マス。まっすぐに直すとき、先を見る長さ

export function createRoute(town, onChange) {
  const { left, top, width, height, heights, kinds } = town;
  const worker = new Worker(new URL('./field-worker.js', import.meta.url), { type: 'module' });
  worker.postMessage({ town: { width, height, heights, kinds } });
  let next = null, asked = 0;
  worker.onmessage = ({ data }) => {
    if (data.id !== asked) return;
    next = data.next;
    onChange();
  };
  worker.onerror = () => { next = null; };

  const xOf = (cell) => left + cell % width + 0.5, zOf = (cell) => top + Math.floor(cell / width) + 0.5;
  function startCell(x, z) {
    let best = -1, nearest = Infinity;
    for (let b = -NEAR; b <= NEAR; b++) for (let a = -NEAR; a <= NEAR; a++) {
      const cell = town.cellAt(x + a, z + b), far = Math.hypot(a, b);
      if (cell >= 0 && next[cell] !== UNREACHED && far < nearest) { nearest = far; best = cell; }
    }
    return best;
  }
  // from から to まで、もとの道すじ（重さの合計が limit）より車道などを長く通らずに、まっすぐ行けるか
  function isStraight(from, to, limit) {
    const x = from % width, z = Math.floor(from / width), dx = to % width - x, dz = Math.floor(to / width) - z;
    const steps = Math.ceil(Math.hypot(dx, dz) * 2);
    const stride = Math.hypot(dx, dz) / steps;
    let before = from, sum = 0;
    for (let i = 1; i <= steps; i++) {
      const cell = Math.round(z + dz * i / steps) * width + Math.round(x + dx * i / steps);
      const weight = kinds[cell] & BLOCKED ? 0 : weightOf(kinds[cell]);
      sum += weight * stride;
      if (!weight || sum > limit || Math.abs(heights[cell] - heights[before]) > 0.6) return false;
      before = cell;
    }
    return true;
  }
  // いまの所から行き先までの点 [x, z] の並び。着けないときは null
  function trace(x, z) {
    if (!next) return null;
    let cell = startCell(x, z);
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
        sum += weightOf(kinds[cells[j]]) * (gap === 1 || gap === width ? 1 : Math.SQRT2);
        if (j > i + 1 && isStraight(cells[i], cells[j], sum)) far = j;
      }
      corners.push(cells[far]);
      i = far;
    }
    return corners.map((c) => [xOf(c), zOf(c)]);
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
    // 行き先を決め直す。前の道すじは、新しい表が届くまで消しておく
    setGoals(spots) {
      next = null;
      mesh.count = 0;
      worker.postMessage({ id: ++asked, goals: spots.map(({ x, z }) => town.cellAt(x, z)) });
    },
    // 道すじをたどって { points, meters, ahead } を返す。ahead は少し先の点（矢印の向きに使う）
    find(x, z, lookAhead) {
      const points = trace(x, z);
      if (!points) return null;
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
      return { points, meters, ahead };
    },
    // 矢印を spacing m ごとに置く。heightOf は、その場所で矢印を置く高さ
    draw(route, { size, spacing, heightOf }) {
      let count = 0, rest = spacing;
      for (let i = 1; route && i < route.points.length; i++) {
        const [px, pz] = route.points[i - 1], [qx, qz] = route.points[i], length = Math.hypot(qx - px, qz - pz);
        for (; rest < length && count < MOST; rest += spacing) {
          const x = px + (qx - px) * rest / length, z = pz + (qz - pz) * rest / length;
          mesh.setMatrixAt(count++, matrix.makeRotationY(Math.atan2(-(qx - px), -(qz - pz))).scale({ x: size, y: 1, z: size }).setPosition(x, heightOf(x, z), z));
        }
        rest -= length;
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
