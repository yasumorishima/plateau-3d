// いまいる所から、歩いて着ける範囲：地面と水に混ぜる色の絵を作り、範囲に入る行き先を数える
import { BLOCKED, KIND } from './kinds.js';
import { DataTexture, LinearFilter, RGBAFormat } from 'three';

export const REACH_MINUTES = [5, 10];
export const REACH_COLORS = ['#6d35c9', '#c98af0', '#f5871f']; // 近い方・遠い方・深い水や狭い道を通らないと着けない所（街ぜんたいを見るときは、遠い方より先）。安全の意味に見えないよう、緑は使わない
const POWER = 0.62;
const WAYS = [KIND.street, KIND.road, KIND.sidewalk];
const NEAR = 4; // マス。行き先の点が建物の中などにあるときに、まわりを見る広さ（route.js と同じ）

// limits は、範囲の端までの長さ m（近い方・遠い方）
export function createReach(town, uniforms, limits) {
  const pixels = new Uint8Array(town.width * town.height * 4);
  const map = new DataTexture(pixels, town.width, town.height, RGBAFormat);
  Object.assign(map, { magFilter: LinearFilter, minFilter: LinearFilter, unpackAlignment: 1, needsUpdate: true });
  uniforms.reachMap.value = map;
  let tables = null;
  return {
    // next は route.askReach の答え。null で消す
    show(next) {
      tables = next;
      uniforms.reachPower.value = next ? POWER : 0;
      if (!next) return;
      const { all, clean } = next;
      for (let i = 0; i < all.length; i++) {
        pixels[i * 4] = clean[i] <= limits[0] ? 255 : 0;
        pixels[i * 4 + 1] = all[i] <= limits[1] ? 255 : 0;
        pixels[i * 4 + 2] = all[i] <= limits[1] && clean[i] === Infinity ? 255 : 0;
      }
      map.needsUpdate = true;
    },
    // 街ぜんたいの道を、いちばん近い行き先までの長さ（route.askAround の答え）で塗り、道の面積の割合 [近い方, 遠い方まで, それより先, わからない] を返す
    // unsure は、位置などを確かめられなかった行き先までの長さ。そちらなら近いかもしれない道は、「それより先」と決めずに塗らない
    // unsure が無いとき（範囲の外の行き先を調べていないとき）は、地図の端の近くを塗らない
    showTown(table, unsure) {
      const { width, height, kinds } = town, counts = [0, 0, 0, 0];
      tables = { all: table, clean: table };
      uniforms.reachPower.value = POWER;
      pixels.fill(0);
      for (let i = 0; i < table.length; i++) {
        if (kinds[i] & BLOCKED || !WAYS.includes(kinds[i])) continue;
        const column = i % width, row = (i - column) / width, edge = Math.min(column, row, width - 1 - column, height - 1 - row);
        const rank = table[i] <= limits[0] ? 0 : table[i] <= limits[1] ? 1 : (unsure ? unsure[i] > limits[1] : edge >= limits[1]) ? 2 : 3;
        counts[rank]++;
        if (rank === 3) continue;
        pixels[i * 4] = rank === 0 ? 255 : 0;
        pixels[i * 4 + 1] = 255;
        pixels[i * 4 + 2] = rank === 2 ? 255 : 0;
      }
      map.needsUpdate = true;
      const sum = counts.reduce((a, b) => a + b);
      return counts.map((count) => count / sum);
    },
    // その場所まで歩く長さ m。範囲の外は Infinity。which は 'all' か 'clean'
    metersTo(x, z, which = 'all') {
      const meters = tables?.[which];
      let best = Infinity, nearest = Infinity;
      if (meters) for (let b = -NEAR; b <= NEAR; b++) for (let a = -NEAR; a <= NEAR; a++) {
        const cell = town.cellAt(x + a, z + b), far = Math.hypot(a, b);
        if (cell >= 0 && meters[cell] < Infinity && far < nearest) { nearest = far; best = meters[cell]; }
      }
      return best;
    },
  };
}
