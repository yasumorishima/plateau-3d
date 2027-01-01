// scripts/bake-walk.mjs で作った表（1 マス 1 m）を読み、地面・歩ける所・水の深さを答える
import { decodePng } from '../png.js';
import { BLOCKED, KIND } from './kinds.js';
import { describeLand } from './land.js';
import { NEAR_WALL, OVER_WATER } from './width.js';
import { createSteps, createSlopes, STEPS, CURB } from './steps.js';
import { climbOf, findCarriage, INSIDE, STAIR } from './field.js';

const EDGE = 1.2; // m。となりのマスとの差がこれより大きければ、床の端とみなす

async function loadPng(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return decodePng(await res.arrayBuffer());
}

export async function loadTown({ groundUrl, waterUrl, landUrl, map, stairs, curbs, slopes = [] }) {
  const [ground, water, land] = await Promise.all([loadPng(groundUrl), loadPng(waterUrl), loadPng(landUrl)]);
  const { left, top, width, height } = map;
  const count = width * height;
  const heights = new Float32Array(count);
  const kinds = new Uint8Array(count);
  const nearWall = new Uint8Array(count); // 建物の高さの半分より近い所か
  const overWater = new Uint8Array(count); // 川や海の上を渡る道か
  const onDeck = new Uint8Array(count); // 2 階の通路や、建物の下をくぐる所か。階段の上は STAIR（model.js が入れる）
  const ceilings = new Float32Array(count); // 頭の上の空き m。0 は天井なし
  const widths = new Uint8Array(count); // 面した道の幅の区分（width.js の番号）
  for (let i = 0; i < count; i++) {
    heights[i] = (ground.data[i * 3] * 256 + ground.data[i * 3 + 1]) / 100 - 30;
    kinds[i] = ground.data[i * 3 + 2];
    widths[i] = land.data[i * 3 + 2] & ~(NEAR_WALL | OVER_WATER);
    nearWall[i] = land.data[i * 3 + 2] & NEAR_WALL;
    overWater[i] = land.data[i * 3 + 2] & OVER_WATER;
  }

  const steps = createSteps(map, stairs, curbs);
  const cellAt = (x, z) => {
    const column = Math.floor(x - left), row = Math.floor(z - top);
    return column < 0 || row < 0 || column >= width || row >= height ? -1 : row * width + column;
  };
  // まわりの 4 マスをつないだ高さ
  function heightAt(x, z) {
    const u = Math.min(Math.max(x - left - 0.5, 0), width - 1.001), v = Math.min(Math.max(z - top - 0.5, 0), height - 1.001);
    const i = Math.floor(u), j = Math.floor(v), at = j * width + i;
    // いるマスと大きく違うとなり（2 階の通路の端など）とは、つながない
    const own = heights[Math.round(v) * width + Math.round(u)];
    const join = (cell) => (Math.abs(heights[cell] - own) > EDGE ? own : heights[cell]);
    const near = join(at) + (join(at + 1) - join(at)) * (u - i);
    const far = join(at + width) + (join(at + width + 1) - join(at + width)) * (u - i);
    return near + (far - near) * (v - j);
  }
  const isBuilding = (x, z) => {
    const cell = cellAt(x, z);
    return cell >= 0 && (kinds[cell] & BLOCKED) !== 0;
  };

  return {
    left, top, width, height, heights, kinds, widths, nearWall, overWater, onDeck, ceilings,
    slopes: createSlopes(map, slopes), // 続いた坂か
    steps, // 街の階段と縁石（steps.js）。道すじで避ける
    carriage: findCarriage({ width, height, kinds }),
    depths: water.data, // 3 つずつ並ぶ。値 ÷ 25 が m
    lands: land.data, // 3 つずつ並ぶ。元の地形・人が手を加えた地形（land.js の番号）・道の幅
    cellAt,
    heightAt,
    isBuilding,
    isOnSteps(x, z) { const cell = cellAt(x, z); return cell >= 0 && steps[cell] === STEPS; }, // 街の階段の上か
    isOnCurb(x, z) { const cell = cellAt(x, z); return cell >= 0 && steps[cell] === CURB; }, // 5 cm 以上の縁石の所か
    isStair: (x, z) => onDeck[cellAt(x, z)] === STAIR,
    isArena: (x, z) => onDeck[cellAt(x, z)] === INSIDE, // 球場の中か
    isInside: (x, z) => cellAt(x, z) >= 0,
    // from から to へ踏み出せるか
    canStep(from, x, z) {
      const cell = cellAt(x, z);
      if (cell < 0 || kinds[cell] & BLOCKED || [KIND.water, KIND.motorway].includes(kinds[cell])) return false;
      const start = cellAt(from.x, from.z);
      return Math.abs(heights[cell] - heights[start]) <= climbOf({ onDeck }, start, cell) * Math.max(1, Math.hypot(x - from.x, z - from.z));
    },
    landAt(x, z) {
      const cell = cellAt(x, z);
      return cell < 0 ? null : describeLand(land.data[cell * 3], land.data[cell * 3 + 1]);
    },
    isNearWall(x, z) {
      const cell = cellAt(x, z);
      return cell >= 0 && nearWall[cell] > 0;
    },
    // いる道の幅の区分。道の上でなければ 0
    widthAt(x, z) {
      const cell = cellAt(x, z);
      return cell < 0 || [KIND.land, KIND.water, KIND.motorway, KIND.rail].includes(kinds[cell] & ~BLOCKED) ? 0 : widths[cell];
    },
    // 想定される水の深さ m。index は水の種類の番号
    depthAt(x, z, index) {
      const cell = cellAt(x, z);
      return cell < 0 || index < 0 ? 0 : water.data[cell * 3 + index] / 25;
    },
  };
}
