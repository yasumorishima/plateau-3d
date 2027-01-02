// 作り直す階段（scene.json の model.stairs）の段・踊り場・手すり。模型の段は粗く、写真からも踊り場の位置は読めないので、
// 建築基準法施行令の第 23〜25 条（観覧場の客用の階段）の寸法で置いた目安。実物を写したものではない
import { BoxGeometry, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { castShadow } from './shadows.js';
import { passPlace, SURFACE_GLSL } from './surface.js';

const RISER = 0.18, FLIGHT = 3, LANDING = 1.2; // m。1 段の高さはこれ以下・踊り場は高さ 3 m 以内ごと・踊り場の奥行き
const TREAD = 0.21; // m。模型の長さに収まらず、段の奥行きがこれより狭くなるときは、踊り場を減らす
const WIDE = 3; // m。これより広い階段には、真ん中にも手すりを付ける
const RAIL = 0.85, POST = 1.2, INSET = 0.08; // m。手すりの高さ・柱の間・階段の縁からの距離
const KEEP = 0.45; // m。真ん中の手すりに体が重ならないように、よける幅

// from（上がり口）から to（上の端）まで [x, z]、wide は幅、low と high は下と上の高さ（m）
export function createStair(stair) {
  const { from: [x, z], to, wide, low, high } = stair, length = Math.hypot(to[0] - x, to[1] - z), way = [(to[0] - x) / length, (to[1] - z) / length];
  const steps = Math.ceil((high - low) / RISER - 0.01), riser = (high - low) / steps;
  let landings = Math.max(0, Math.ceil((high - low) / FLIGHT) - 1);
  while (landings && (length - landings * LANDING) / steps < TREAD) landings--;
  const tread = (length - landings * LANDING) / steps, treads = []; // treads は段と踊り場の、手前・奥・高さ
  const turns = Array.from({ length: landings }, (_, i) => Math.round(steps * (i + 1) / (landings + 1))); // 踊り場になる段
  for (let k = 1, at = 0; k <= steps; k++) {
    const next = at + tread + (turns.includes(k) ? LANDING : 0);
    treads.push({ near: at, far: next, y: low + riser * k });
    at = next;
  }
  // 段の角をつないだ線。足も手すりも、これに沿う
  const corners = [[0, low + riser]];
  treads.forEach(({ near, far, y }, k) => { if (turns.includes(k + 1)) corners.push([near, y], [far - tread, y]); });
  corners.push([treads.at(-1).near, high], [length, high]);
  function noseAt(along) {
    const next = corners.findIndex(([at]) => at >= along);
    if (next <= 0) return next ? high : low + riser;
    const [a, p] = corners[next - 1], [b, q] = corners[next];
    return p + (q - p) * (along - a) / (b - a || 1);
  }
  // 歩ける床の表に入れる高さ。上がり口では地面と同じ高さから始める
  const floorAt = (along) => noseAt(along) - riser * (1 - Math.min(1, Math.max(0, along / length)));
  return {
    ...stair, length, steps, landings, tread, riser, treads, corners, noseAt, floorAt, hasMiddle: wide > WIDE,
    // 上がり口からの長さと、真ん中の線からの横のずれ
    locate: (px, pz) => [(px - x) * way[0] + (pz - z) * way[1], (pz - z) * way[0] - (px - x) * way[1]],
    spot: (along, side, y) => [x + way[0] * along - way[1] * side, y, z + way[1] * along + way[0] * side],
  };
}
export const isInStair = ({ length, wide, locate }, x, z, margin = 0) => { const [along, side] = locate(x, z); return along >= -margin && along <= length + margin && Math.abs(side) <= wide / 2 + margin; };

export function createWalkers(stairs) {
  const stairAt = (x, z) => stairs.find((one) => isInStair(one, x, z));
  let hand = 1;
  return {
    // 階段の上なら、足もとの高さ（段の角の線）。階段の外は null
    footAt(x, z) {
      const stair = stairAt(x, z);
      return stair ? stair.noseAt(stair.locate(x, z)[0]) : null;
    },
    // 真ん中の手すりに体が重なる所なら、来た側へよけた [x, z]
    besideRail(x, z) {
      const stair = stairAt(x, z);
      if (!stair?.hasMiddle) return null;
      const [along, side] = stair.locate(x, z);
      if (Math.abs(side) >= KEEP * 0.95) { hand = Math.sign(side); return null; }
      const [px, , pz] = stair.spot(along, hand * KEEP, 0);
      return [px, pz];
    },
  };
}

export function createRails(stairs, uniforms) {
  const bars = []; // [端, 端, 太さ]
  for (const stair of stairs) {
    const half = stair.wide / 2 - INSET, { corners, spot, noseAt, length } = stair;
    for (const side of stair.hasMiddle ? [-half, 0, half] : [-half, half]) {
      for (let i = 1; i < corners.length; i++) {
        const [[a, p], [b, q]] = [corners[i - 1], corners[i]];
        if (b - a < 0.01) continue;
        for (const up of [RAIL, RAIL * 0.55]) bars.push([spot(a, side, p + up), spot(b, side, q + up), up === RAIL ? 0.05 : 0.03]);
      }
      const posts = Math.round(length / POST);
      for (let k = 0; k <= posts; k++) {
        const along = Math.min(length - 0.03, Math.max(0.03, length * k / posts)), y = noseAt(along);
        bars.push([spot(along, side, y - stair.riser), spot(along, side, y + RAIL), 0.04]);
      }
    }
  }
  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    passPlace(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vec3(0.56, 0.58, 0.60);')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * lampLight(vPlace.xz);\noutgoingLight = withReach(outgoingLight, vPlace.xz);\n#include <opaque_fragment>');
  };
  const matrix = new Matrix4(), turn = new Quaternion(), UP = new Vector3(0, 1, 0);
  const mesh = new Mesh(mergeGeometries(bars.map(([a, b, thick]) => {
    const from = new Vector3(...a), to = new Vector3(...b), along = to.clone().sub(from), long = along.length();
    return new BoxGeometry(thick, long, thick).applyMatrix4(matrix.makeRotationFromQuaternion(turn.setFromUnitVectors(UP, along.divideScalar(long))).setPosition(from.add(to).multiplyScalar(0.5)));
  })), material);
  castShadow(mesh);
  mesh.receiveShadow = true;
  return mesh;
}
