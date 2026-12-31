// いまいる所から、歩いて着ける範囲：地面と水に混ぜる色の絵を作り、範囲に入る行き先を数える
import { DataTexture, LinearFilter, RGFormat } from 'three';

export const REACH_MINUTES = [5, 10];
export const REACH_COLORS = ['#6d35c9', '#c98af0']; // 近い方・遠い方。安全の意味に見えないよう、緑は使わない
const POWER = 0.62;
const NEAR = 4; // マス。行き先の点が建物の中などにあるときに、まわりを見る広さ（route.js と同じ）

// limits は、範囲の端までの長さ m（近い方・遠い方）
export function createReach(town, uniforms, limits) {
  const pixels = new Uint8Array(town.width * town.height * 2);
  const map = new DataTexture(pixels, town.width, town.height, RGFormat);
  Object.assign(map, { magFilter: LinearFilter, minFilter: LinearFilter, unpackAlignment: 1, needsUpdate: true });
  uniforms.reachMap.value = map;
  let meters = null;
  return {
    show(table) {
      meters = table;
      uniforms.reachPower.value = table ? POWER : 0;
      if (!table) return;
      for (let i = 0; i < table.length; i++) for (let k = 0; k < 2; k++) pixels[i * 2 + k] = table[i] <= limits[k] ? 255 : 0;
      map.needsUpdate = true;
    },
    // その場所まで歩く長さ m。範囲の外は Infinity
    metersTo(x, z) {
      let best = Infinity, nearest = Infinity;
      if (meters) for (let b = -NEAR; b <= NEAR; b++) for (let a = -NEAR; a <= NEAR; a++) {
        const cell = town.cellAt(x + a, z + b), far = Math.hypot(a, b);
        if (cell >= 0 && meters[cell] < Infinity && far < nearest) { nearest = far; best = meters[cell]; }
      }
      return best;
    },
  };
}
