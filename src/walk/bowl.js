// すり鉢の形の球場の中：客席の段・座席・通路へ抜ける口・グラウンド。
// 客席の高さは PLATEAU の屋根の形、口の位置は航空写真から取る（scripts/bake-model.mjs）。段と座席の数、グラウンドへ降りる階段は、計算で付けた目安
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshLambertMaterial, Vector2, Vector4 } from 'three';
import { createStair } from './stairs.js';
import { passPlace, SURFACE_GLSL } from './surface.js';

export const TURNS = 240; // 中心のまわりを分ける数
export const PITCH = 0.8; // m。客席の 1 段の奥行き
export const FLOOR = 1.64; // m。グラウンドの高さ（下の地面の、いちばん高い所より少し上）
const HEAD = 2.2, SLAB = 0.25; // m。口の中の、頭の上の空きと、上の客席の厚さ
const RAD = Math.PI / 180, STEP = 360 / TURNS;
const PART = { tread: 0, riser: 1, seat: 2, back: 3, fence: 4, wall: 5, step: 6 };
export const SEAT_PARTS = [PART.seat, PART.back];

// bowl は scene.json の model.bowl。edge は向きごとのグラウンドの端（中心からの m）、rise は [向き×段] の高さ m（0 は客席なし）
export function createBowl({ center, first, ring, gates, stairs }, { rows, edge, rise }) {
  const turnOf = (x, z) => (Math.atan2(x - center[0], center[1] - z) / RAD + 360) % 360;
  const farOf = (x, z) => Math.hypot(x - center[0], z - center[1]);
  const isRing = (k) => first + (k + 0.5) * PITCH > ring[0] && first + (k + 0.5) * PITCH < ring[1];
  // 向き turn での値を、両どなりの向きから出す
  const between = (turn, read) => {
    const at = (turn / STEP + TURNS) % TURNS, i = Math.floor(at), a = read(i), b = read((i + 1) % TURNS);
    return a && b ? a + (b - a) * (at - i) : 0;
  };
  const edgeAt = (turn) => between(turn, (i) => edge[i]);
  const rowAt = (turn, k) => (k < 0 || k >= rows ? 0 : between(turn, (i) => rise[i * rows + k]));
  // 客席の面の高さ。段をならした坂
  function heightAt(turn, far) {
    const at = (far - first) / PITCH - 0.5, k = Math.floor(at), a = rowAt(turn, k), b = rowAt(turn, k + 1);
    return a && b ? a + (b - a) * (at - k) : a || b;
  }
  const ringHeight = (turn) => heightAt(turn, (ring[0] + ring[1]) / 2);
  // 客席を切り通す所。from から to（中心からの m）へ、高さ low から high まで
  const cuts = [
    ...gates.map(({ turn, to, high, wall }) => ({ turn, wall, half: 1.0, from: ring[1], to, low: ringHeight(turn), high })),
    ...stairs.map(({ turn, length }) => { 
      const from = edgeAt(turn), to = from + length, half = 1.5, low = FLOOR, high = heightAt(turn, to), spot = (far) => [center[0] + Math.sin(turn * RAD) * far, center[1] - Math.cos(turn * RAD) * far];
      return { turn, half, from, to, low, high, isStair: true, shape: createStair({ from: spot(from), to: spot(to), wide: 2 * half * RAD * from, low, high }) };
    }),
  ];
  const offOf = (cut, turn) => (turn - cut.turn + 540) % 360 - 180;
  const floorOf = ({ from, to, low, high, shape }, far) => shape ? shape.floorAt(far - from) : low + (high - low) * Math.min(1, Math.max(0, (far - from) / (to - from)));
  const cutAt = (turn, far, margin = 0) => cuts.find((cut) => Math.abs(offOf(cut, turn)) <= cut.half + margin / far / RAD && far >= cut.from && far <= cut.to);
  // 口の中で、上に客席がかぶさっているか
  const isCovered = (cut, turn, far) => !cut.isStair && heightAt(turn, far) - floorOf(cut, far) > HEAD + SLAB;
  return { center, first, ring, rows, edge, rise, cuts, turnOf, farOf, edgeAt, rowAt, heightAt, floorOf, cutAt, isCovered, isRing, HEAD, SLAB };
}

// 客席の形を、向き 15 度ごとのかたまりで作る。近くは段と座席、遠くはならした坂に段の模様を描いたもの
const SECTOR = 15; // 度
const NEAR = 62; // m。これより近いかたまりに、段と座席を付ける
export function createBowlMesh(bowl, { home, axis }, uniforms) {
  const { center, first, rows, cuts, edgeAt, rowAt, heightAt, floorOf, isRing } = bowl, group = new Group(), sectors = [];
  const spot = (turn, far, y) => [center[0] + Math.sin(turn * RAD) * far, y, center[1] - Math.cos(turn * RAD) * far];
  const material = createStandMaterial(uniforms, bowl);
  function builder() {
    const places = [], parts = [], sides = [], index = [];
    return {
      // 4 つの角 [向き, 中心からの長さ, 高さ] と、部品の中の位置 [横 m, 縦 0〜1]
      quad(part, corners, across = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const at = parts.length;
        for (let i = 0; i < 4; i++) { places.push(...spot(...corners[i])); parts.push(part); sides.push(...across[i]); }
        index.push(at, at + 1, at + 2, at, at + 2, at + 3);
      },
      mesh() {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
        geometry.setAttribute('part', new BufferAttribute(new Uint8Array(parts), 1));
        geometry.setAttribute('side', new BufferAttribute(new Float32Array(sides), 2));
        geometry.setIndex(index);
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new Mesh(geometry, material);
        mesh.castShadow = false; // 段どうしの細かい影は、影の表の細かさでは出せない
        mesh.receiveShadow = true;
        return mesh;
      },
    };
  }
  for (let start = 0; start < 360; start += SECTOR) {
    const near = builder(), far = builder();
    const turns = [...new Set([...Array.from({ length: SECTOR / STEP + 1 }, (_, i) => start + i * STEP), ...cuts.flatMap((cut) => [cut.turn - cut.half, cut.turn + cut.half]).filter((turn) => turn > start && turn < start + SECTOR)])].sort((a, b) => a - b);
    for (let t = 1; t < turns.length; t++) {
      const a = turns[t - 1], b = turns[t], middle = (a + b) / 2, ends = [edgeAt(a), edgeAt(b)];
      const open = cuts.find((cut) => Math.abs((middle - cut.turn + 540) % 360 - 180) < cut.half);
      const isCut = (r) => open && r >= open.from - 0.01 && r < open.to && !bowl.isCovered(open, middle, r);
      const inner = Math.max(0, Math.floor((Math.min(...ends) - first) / PITCH));
      const level = (turn, k) => { const own = Math.ceil((edgeAt(turn) - first) / PITCH - 0.5); return rowAt(turn, Math.max(k, own)) || rowAt(turn, Math.max(k, own) + 1); };
      for (let k = inner; k < rows; k++) {
        const r = first + k * PITCH, out = r + PITCH;
        if (out <= Math.min(...ends)) continue;
        const ya = level(a, k), yb = level(b, k);
        if (!ya || !yb) continue;
        if (isCut(r + PITCH / 2)) continue;
        const from = ends.map((end) => Math.max(r, end)), to = ends.map((end) => Math.max(out, end));
        near.quad(PART.tread, [[a, from[0], ya], [b, from[1], yb], [b, to[1], yb], [a, to[0], ya]]);
        const [na, nb] = [level(a, k + 1), level(b, k + 1)];
        if (na && nb && k + 1 < rows && !isCut(out + PITCH / 2)) near.quad(PART.riser, [[a, to[0], ya], [b, to[1], yb], [b, to[1], nb], [a, to[0], na]]);
        if (!isRing(k) && r >= Math.max(...ends) - 0.05) {
          const wide = [[a * RAD * r, 0], [b * RAD * r, 0], [b * RAD * r, 1], [a * RAD * r, 1]];
          near.quad(PART.seat, [[a, r + 0.3, ya + 0.4], [b, r + 0.3, yb + 0.4], [b, r + 0.68, yb + 0.37], [a, r + 0.68, ya + 0.37]], wide);
          near.quad(PART.back, [[a, r + 0.66, ya + 0.36], [b, r + 0.66, yb + 0.36], [b, r + 0.76, yb + 0.8], [a, r + 0.76, ya + 0.8]], wide);
        }
      }
      // 遠くの形：4 段ごと
      for (let k = inner; k < rows; k += 4) {
        const r = first + k * PITCH, out = Math.min(r + 4 * PITCH, first + rows * PITCH), from = ends.map((end) => Math.max(r, end)), to = ends.map((end) => Math.max(out, end));
        const ys = [[a, from[0]], [b, from[1]], [b, to[1]], [a, to[0]]].map(([turn, q]) => { const own = Math.max(q, edgeAt(turn) + 0.5); return heightAt(turn, own) || heightAt(turn, own - PITCH) || heightAt(turn, own - 2 * PITCH) || heightAt(turn, own - 3 * PITCH); });
        if (ys.includes(0) || isCut(r + PITCH * 1.5)) continue;
        far.quad(PART.riser + 6, [[a, from[0], ys[0]], [b, from[1], ys[1]], [b, to[1], ys[2]], [a, to[0], ys[3]]]);
      }
      // グラウンドのまわりの壁。客席の前の端より 0.9 m 高い
      if (!(open?.isStair)) {
        const tops = [a, b].map((turn, i) => heightAt(turn, ends[i] + 0.5) + 0.9);
        for (const one of [near, far]) {
          const along = [[a * RAD * ends[0], 0], [b * RAD * ends[1], 0], [b * RAD * ends[1], tops[1] - FLOOR], [a * RAD * ends[0], tops[0] - FLOOR]];
          one.quad(PART.fence, [[a, ends[0], FLOOR - 0.3], [b, ends[1], FLOOR - 0.3], [b, ends[1], tops[1]], [a, ends[0], tops[0]]], along);
          one.quad(PART.wall, [[a, ends[0], tops[0]], [b, ends[1], tops[1]], [b, ends[1] + 0.25, tops[1]], [a, ends[0] + 0.25, tops[0]]]);
          one.quad(PART.wall, [[a, ends[0] + 0.25, tops[0] - 1], [b, ends[1] + 0.25, tops[1] - 1], [b, ends[1] + 0.25, tops[1]], [a, ends[0] + 0.25, tops[0]]]);
        }
      }
    }
    // 口と階段の、床・両わきの壁・天井
    for (const cut of cuts.filter(({ turn }) => turn >= start && turn < start + SECTOR)) {
      const a = cut.turn - cut.half, b = cut.turn + cut.half, treads = cut.shape?.treads, count = treads?.length ?? Math.ceil((cut.to - cut.from) / PITCH);
      for (let i = 0; i < count; i++) {
        const r = cut.from + (treads?.[i].near ?? (cut.to - cut.from) * i / count), q = cut.from + (treads?.[i].far ?? (cut.to - cut.from) * (i + 1) / count), y = treads?.[i].y ?? floorOf(cut, r), yq = treads ? y : floorOf(cut, q);
        const isRoofed = bowl.isCovered(cut, cut.turn, (r + q) / 2), isOut = r > cut.wall; // 壁から出た所は、床だけ
        for (const one of [near, far]) {
          one.quad(PART.step, [[a, r, y], [b, r, y], [b, q, yq], [a, q, yq]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
          if (cut.isStair) one.quad(PART.riser, [[a, r, y - cut.shape.riser], [b, r, y - cut.shape.riser], [b, r, y], [a, r, y]]);
          if (isOut) continue;
          for (const turn of [a, b]) {
            const tops = [r, q].map((d, j) => (isRoofed ? [y, yq][j] + bowl.HEAD : (heightAt(turn, Math.max(d, cut.from + 0.5)) || y) + 0.9));
            one.quad(PART.wall, [[turn, r, y - 0.4], [turn, q, yq - 0.4], [turn, q, tops[1]], [turn, r, tops[0]]]);
          }
          if (!isRoofed) continue;
          one.quad(PART.wall, [[a, r, y + bowl.HEAD], [b, r, y + bowl.HEAD], [b, q, yq + bowl.HEAD], [a, q, yq + bowl.HEAD]]);
          if (!bowl.isCovered(cut, cut.turn, (r + q) / 2 - (q - r))) one.quad(PART.wall, [[a, r, y + bowl.HEAD], [b, r, y + bowl.HEAD], [b, r, heightAt(b, r) + 0.9], [a, r, heightAt(a, r) + 0.9]]); // 口の上の壁
        }
      }
    }
    // 口が 2 階の通路に出る所の枠
    for (const { turn, half, wall, high } of cuts.filter((cut) => cut.wall && cut.turn >= start && cut.turn < start + SECTOR)) {
      const r = wall + 0.5, wide = half + 0.3 / r / RAD, y = high + bowl.HEAD;
      for (const one of [near, far]) {
        const bar = (a, b, low, up) => {
          one.quad(PART.wall, [[a, r, low], [b, r, low], [b, r, up], [a, r, up]]);
          for (const side of [a, b]) one.quad(PART.wall, [[side, r - 1.4, low], [side, r, low], [side, r, up], [side, r - 1.4, up]]);
          for (const level of [low, up]) one.quad(PART.wall, [[a, r - 1.4, level], [b, r - 1.4, level], [b, r, level], [a, r, level]]);
        };
        bar(turn - wide, turn - half, high - 0.1, y);
        bar(turn + half, turn + wide, high - 0.1, y);
        bar(turn - wide, turn + wide, y - 0.05, y + 0.3);
      }
    }
    const pair = { near: near.mesh(), far: far.mesh() };
    sectors.push(pair);
    group.add(pair.near, pair.far);
  }
  group.add(createFieldMesh(bowl, { home, axis }, uniforms));
  return {
    group,
    stands: sectors.map(({ near }) => near), // 近くで見る形
    update({ x, y, z }) {
      for (const { near, far } of sectors) {
        const { center: middle, radius } = near.geometry.boundingSphere, isNear = Math.hypot(middle.x - x, middle.y - y, middle.z - z) < NEAR + radius * 0.5;
        near.visible = isNear;
        far.visible = !isNear;
      }
    },
  };
}

function createStandMaterial(uniforms, { center, first }) {
  const material = new MeshLambertMaterial({ side: 2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { bowlCenter: { value: new Vector2(...center) } });
    passPlace(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float part;\nattribute vec2 side;\nvarying float vPart;\nvarying vec2 vSide;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part;\nvSide = side;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}\nvarying float vPart;\nvarying vec2 vSide;\nuniform vec2 bowlCenter;
#define BOWL_FIRST ${first.toFixed(2)}
#define BOWL_PITCH ${PITCH.toFixed(2)}`)
      .replace('#include <color_fragment>', /* glsl */`
        vec2 off = vPlace.xz - bowlCenter;
        float far = length(off), turn = degrees(atan(off.x, -off.y));
        float aisle = abs(fract(turn / 6.0) - 0.5) * 6.0 * 0.01745 * far; // 縦の通路（6 度ごと）の真ん中からの m
        vec2 side = vec2(vPlace.x + vPlace.z, vPlace.y);
        bool isFar = distance(vPlace, cameraPosition) > 70.0; // 遠くでは、細かいむらは見えない。計算を省く
        vec3 concreteLook = (isFar ? farConcrete(vPlace.xz) : concrete(vPlace.xz)) * 1.02;
        vec3 seatLook = vec3(0.014, 0.062, 0.215);
        float rowAt = BOWL_FIRST + BOWL_PITCH * floor((far - BOWL_FIRST) / BOWL_PITCH), block = 6.0 * 0.0174533 * rowAt; // 段の内側の端と、縦の通路の間の長さ m
        if (vPart < 0.5) { // 段の上
          diffuseColor.rgb = concreteLook;
          if (aisle < 0.55) diffuseColor.rgb *= 1.18;
        } else if (vPart < 1.5) diffuseColor.rgb = concrete(side) * 0.85;
        else if (vPart < 3.5) { // 座席。1 人分 0.5 m
          float seat = abs(fract(vSide.x / 0.5) - 0.5);
          float gap = abs(fract((floor(vSide.x / 0.5) + 0.5) * 0.5 / block) - 0.5) * block; // 座席の真ん中から、通路の真ん中まで
          if (gap < 0.8 || seat > 0.45 || vPart > 2.5 && length(max(vec2(seat - 0.35, vSide.y - 0.75), 0.0) / vec2(0.1, 0.25)) > 1.0) discard;
          diffuseColor.rgb = seatLook * (0.9 + 0.25 * vSide.y) * (0.94 + 0.12 * hash2(vec2(floor(vSide.x / 0.5), floor(far))));
        } else if (vPart < 4.5) { // グラウンドのまわりの壁。紺色のクッション
          float joint = 1.0 - smoothstep(0.01, 0.01 + fwidth(vSide.x), abs(fract(vSide.x / 1.8) - 0.5) * 1.8);
          diffuseColor.rgb = vec3(0.016, 0.04, 0.13) * (0.94 + 0.1 * fine(side, 6.0)) * (1.0 - 0.45 * joint);
        } else if (vPart < 5.5) diffuseColor.rgb = concrete(side) * 1.1;
        else if (vPart < 6.5) diffuseColor.rgb = concreteLook;
        else { // 遠くから見た客席：座席の列と通路
          float row = fract(vSide.y * 4.0), blur = clamp(fwidth(vSide.y) * 4.0, 0.0, 1.0);
          float seats = mix(smoothstep(0.25, 0.35, row), 0.8, smoothstep(0.1, 0.35, blur)) * smoothstep(0.5, 0.62 + fwidth(aisle), aisle);
          diffuseColor.rgb = mix(concreteLook * 0.8, seatLook * 0.72, seats);
        }`)
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * vec3(0.95, 1.0, 1.05) * night * (vPart > 4.5 && vPart < 6.5 ? 0.3 : 0.55); // 夜の照明\n#include <opaque_fragment>`);
  };
  return material;
}

// グラウンド。塁の間・投手板・土の所は、野球の規格の寸法で描く（m）。home は本塁、axis は本塁から二塁への向き（北から時計回りの度）
function createFieldMesh({ center, edge }, { home, axis }, uniforms) {
  const rim = Array.from(edge, (far, i) => [center[0] + Math.sin(i * STEP * RAD) * far, center[1] - Math.cos(i * STEP * RAD) * far]);
  const toRim = (x, z) => rim.reduce((least, [ax, az], i) => {
    const [bx, bz] = rim[(i + 1) % TURNS], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.min(least, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }, Infinity);
  const places = [], rims = [], index = [], RINGS = [0, 1.5, 3, 4.5, 6, 9, 14, 24];
  for (const inward of RINGS) rim.forEach(([x, z], i) => {
    const share = 1 - Math.min(inward, edge[i]) / edge[i], px = center[0] + (x - center[0]) * share, pz = center[1] + (z - center[1]) * share;
    places.push(px, FLOOR, pz);
    rims.push(inward ? toRim(px, pz) : 0);
  });
  places.push(center[0], FLOOR, center[1]);
  rims.push(40);
  for (let ring = 0; ring < RINGS.length; ring++) for (let i = 0; i < TURNS; i++) {
    const a = ring * TURNS + i, b = ring * TURNS + (i + 1) % TURNS;
    if (ring === RINGS.length - 1) index.push(a, RINGS.length * TURNS, b);
    else index.push(a, a + TURNS, b, b, a + TURNS, b + TURNS);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('rim', new BufferAttribute(new Float32Array(rims), 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = new MeshLambertMaterial({ side: 2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { homePlate: { value: new Vector4(...home, Math.sin(axis * RAD), -Math.cos(axis * RAD)) } });
    passPlace(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float rim;\nvarying float vRim;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRim = rim;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}\nvarying float vRim;\nuniform vec4 homePlate;
        float boxOf(vec2 p, vec2 middle, vec2 half_) { vec2 d = abs(p - middle) - half_; return max(d.x, d.y); }
        float ink(float d, float w) { return 1.0 - smoothstep(-w, w, d); }`)
      .replace('#include <color_fragment>', /* glsl */`
        // q は本塁が原点で、y が二塁の向き。b は 45 度回して、x が一塁線、y が三塁線
        vec2 p = vPlace.xz - homePlate.xy, q = vec2(-p.x * homePlate.w + p.y * homePlate.z, dot(p, homePlate.zw));
        vec2 b = vec2(q.y + q.x, q.y - q.x) * 0.70711;
        float w = max(length(fwidth(q)) * 0.6, 0.004), soft = w + 0.05;
        const float BASE = 27.431;
        float mound = length(q - vec2(0.0, 17.98));
        float dirt = max(length(q - vec2(0.0, 18.44)) - 28.96, -min(b.x, b.y) - 1.0); // 内野の土の外の弧と、線の外 1 m まで
        dirt = max(dirt, -boxOf(b, vec2(BASE * 0.5), vec2(BASE * 0.5 - 0.95))); // 塁の内側は芝
        dirt = min(dirt, min(length(q) - 3.96, mound - 2.74));
        dirt = min(dirt, vRim - 4.2);
        float stripe = smoothstep(-0.15, 0.15, sin(q.x * 0.62)) - 0.5;
        float blade = fine(vPlace.xz, 30.0) - 0.5, near = 1.0 - smoothstep(10.0, 60.0, distance(vPlace, cameraPosition));
        vec3 turf = vec3(0.040, 0.128, 0.046) * (1.0 + 0.10 * stripe + 0.5 * blade * near + 0.16 * (stain(vPlace.xz) - 0.5));
        vec3 clay = vec3(0.300, 0.122, 0.070) * (0.92 + 0.3 * (stain(vPlace.xz * 2.0) - 0.5) + 0.25 * blade * near);
        diffuseColor.rgb = mix(turf, clay, ink(dirt, soft));
        // 白い線：ファウルライン・打席・塁・投手板・本塁
        float line = max(min(abs(b.x), abs(b.y)) - 0.05, -max(b.x, b.y) + 0.9);
        line = max(line, -min(b.x, b.y) - 0.06);
        float batter = abs(boxOf(vec2(abs(q.x), q.y), vec2(1.05, 0.0), vec2(0.61, 0.92))) - 0.04;
        line = min(line, batter);
        line = max(line, -(length(q) - 0.6));
        line = min(line, boxOf(b, vec2(BASE - 0.19, 0.19), vec2(0.19)));
        line = min(line, boxOf(b, vec2(0.19, BASE - 0.19), vec2(0.19)));
        line = min(line, boxOf(b, vec2(BASE), vec2(0.19)));
        line = min(line, boxOf(q, vec2(0.0, 18.44), vec2(0.305, 0.076)));
        line = min(line, max(boxOf(q, vec2(0.0, 0.21), vec2(0.216, 0.216)), -min(b.x, b.y)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80), ink(line, w) * min(1.0, 0.1 / w));`)
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vec3(0.95, 1.0, 1.05) * night * 1.1; // 夜の照明\n#include <opaque_fragment>');
  };
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}
