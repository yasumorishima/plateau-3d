// 模型から作った、建物の外側の形と歩ける床（scripts/bake-model.mjs が作る model.bin）
import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createBowl, TURNS } from './bowl.js';
import { INSIDE, STAIR } from './field.js';
import { BLOCKED, KIND } from './kinds.js';
import { castShadow } from './shadows.js';
import { passPlace, SURFACE_GLSL } from './surface.js';

// マスの種類（下の 2 ビット）と、PLATEAU の建物の扱い（photo は残す所、cut は消す所）。stair は階段の上、inside は球場の中（客席・グラウンド・そこへ抜ける口）
export const CELL = { none: 0, ground: 1, deck: 2, blocked: 3, photo: 4, cut: 8, stair: 16, inside: 32, upper: 64, rim: 128 }; // upper は、2 階の通路の上にも客席の床がある所。rim は、そのうち歩けない外側の縁
export const LOOK = { wall: 0, floor: 1, ceiling: 2, tower: 3, base: 4, brick: 5, brickFloor: 6, band: 7, nosing: 8 }; // base は低い壁、brick はれんが色の低い壁、band は上の縁の紺色の帯、nosing は階段の段の角の滑り止め

// ファイルの並び：left・top・幅・奥行き（1 マス 1 m）・点の数・番号の数・客席の段の数・口の数（Int32）、点の場所（Uint16 の cm。x・高さ＋5 m・z）、番号（Uint16）、
// 地面からの床の高さ（Uint16 の cm）、あれば球場の中（Uint16 の cm。向きごとのグラウンドの端、向きと段ごとの客席の高さ、口ごとの [通路に出る所, その高さ, 壁と天井の終わる所]）、点の質感（LOOK）、マスの種類（CELL）、頭の上の空き（10 cm ごと。255 は天井なし）
export async function loadModel(url, plan) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buffer = await new Response(res.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  let offset = 0;
  const read = (Type, length) => { const part = new Type(buffer, offset, length); offset += part.byteLength; return part; };
  const [left, top, width, height, points, corners, rows, gates] = read(Int32Array, 8), cells = width * height;
  // 1 マス 1 m の表とは別に、向きと段ごとの高さを持つ
  function readBowl() {
    const meters = (length) => Float32Array.from(read(Uint16Array, length), (v) => v / 100);
    const edge = meters(TURNS), rise = meters(TURNS * rows), ends = meters(gates * 3);
    return createBowl({ ...plan, gates: plan.gates.map((turn, i) => ({ turn, to: ends[i * 3], high: ends[i * 3 + 1], wall: ends[i * 3 + 2] })) }, { rows, edge, rise });
  }
  const model = { left, top, width, height, position: read(Uint16Array, points * 3), index: read(Uint16Array, corners), rise: read(Uint16Array, cells), bowl: rows ? readBowl() : null, look: read(Uint8Array, points), kinds: read(Uint8Array, cells), room: read(Uint8Array, cells) };
  model.cellAt = (x, z) => {
    const column = Math.floor(x - left), row = Math.floor(z - top);
    return column < 0 || row < 0 || column >= width || row >= height ? -1 : row * width + column;
  };
  // 模型の形が立っている所か（ここの木や街灯は置かない）
  model.isBody = (x, z) => { const cell = model.cellAt(x, z); return cell >= 0 && (model.kinds[cell] & 3) !== CELL.none; };
  // 写真を残す所を囲む四角 [x の端, z の端, x の端, z の端]。ここの壁には、計算で付ける窓を描かない
  model.box = [Infinity, Infinity, -Infinity, -Infinity];
  model.kinds.forEach((kind, i) => {
    if (!(kind & CELL.photo)) return;
    const x = left + i % width, z = top + Math.floor(i / width);
    model.box = [Math.min(model.box[0], x), Math.min(model.box[1], z), Math.max(model.box[2], x + 1), Math.max(model.box[3], z + 1)];
  });
  return model;
}

export function createModelMesh({ left, top, position, index, look }, uniforms) {
  // 角がまるく見えないよう、面ごとに点を分けて、面の向きを付ける
  const geometry = new BufferGeometry(), places = new Float32Array(index.length * 3), looks = new Uint8Array(index.length);
  index.forEach((point, i) => {
    places[i * 3] = left + position[point * 3] / 100;
    places[i * 3 + 1] = position[point * 3 + 1] / 100 - 5;
    places[i * 3 + 2] = top + position[point * 3 + 2] / 100;
    looks[i] = look[point];
  });
  geometry.setAttribute('position', new BufferAttribute(places, 3));
  geometry.setAttribute('look', new BufferAttribute(looks, 1));
  geometry.computeVertexNormals();
  const shared = mergeVertices(geometry, 1e-3); // 向きまで同じ点は 1 つにして、点の計算を減らす
  const material = new MeshLambertMaterial({ side: 2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    passPlace(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float look;\nvarying float vLook;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = look;');
    // 色は、設計した会社や個人が公開している外観の写真を見て決めた（写真そのものは使っていない）
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}\nvarying float vLook;`)
      .replace('#include <color_fragment>', /* glsl */`
        vec2 side = vec2(vPlace.x + vPlace.z, vPlace.y);
        // 遠くでは、細かいむらと目地は平均の明るさにならされて見えない。計算を省く
        bool isFar = distance(vPlace, cameraPosition) > 70.0;
        bool isFloor = vLook > 0.5 && vLook < 1.5 || vLook > 5.5 && vLook < 6.5;
        if (isFloor) diffuseColor.rgb = (isFar ? farPaving(vPlace.xz) : paving(vPlace.xz)) * (vLook > 5.0 ? vec3(0.9, 0.5, 0.35) : vec3(1.0));
        else {
          float worn = isFar ? 0.9 + 0.1 * (noise2(side * 0.11) - 0.5) : 0.9 + 0.16 * (stain(side) - 0.5) + 0.06 * (fine(side, 18.0) - 0.5);
          diffuseColor.rgb = worn * (vLook < 0.5 ? vec3(0.96, 0.95, 0.93) : vLook < 2.5 ? vec3(0.72, 0.72, 0.71) : vLook < 3.5 ? vec3(0.94, 0.95, 0.95)
            : vLook < 4.5 ? vec3(0.92, 0.91, 0.89) : vLook < 5.5 ? vec3(0.36, 0.19, 0.12) : vLook > 7.5 ? vec3(0.52, 0.51, 0.47) : vec3(0.018, 0.045, 0.19) * (0.92 + 0.16 * step(0.5, fract(side.x * 0.8))));
        }`)
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * lampLight(vPlace.xz);\noutgoingLight = withReach(outgoingLight, vPlace.xz);\n#include <opaque_fragment>');
  };
  const mesh = new Mesh(shared, material);
  castShadow(mesh);
  mesh.receiveShadow = true;
  return mesh;
}

// 客席の上に立つ壁（スコアボードや屋根の席）か。作り直した客席の中でも、これは残す
function isAboveSeats({ bowl }, places, corners) {
  if (!bowl) return false;
  const [a, b, c] = corners.map((i) => places.subarray(i * 3, i * 3 + 3)), x = (a[0] + b[0] + c[0]) / 3, z = (a[2] + b[2] + c[2]) / 3;
  const turn = bowl.turnOf(x, z), far = bowl.farOf(x, z), seats = bowl.heightAt(turn, far), flat = Math.abs((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])); // 上から見た広さの 2 倍
  return seats > 0 && far > bowl.edgeAt(turn) - 3 && flat < 0.5 && Math.max(a[1], b[1], c[1]) > seats + (far > bowl.edgeAt(turn) + 3 ? 3 : 6); // 端の近くは、グラウンドの壁を残さないよう、ずっと高いものだけ
}

// 読んだタイルから、模型に替える所（cut）の面を抜く。toLocal は、タイルの座標から画面の座標への変換
const corner = new Vector3();
export function cutBuilding(model, scene, toLocal) {
  scene.updateMatrixWorld(true);
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { position } = mesh.geometry.attributes, order = mesh.geometry.index?.array, count = order?.length ?? position.count;
    const matrix = toLocal.clone().multiply(mesh.matrixWorld), kept = [];
    const places = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) corner.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(places, i * 3);
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = [i, i + 1, i + 2].map((k) => order?.[k] ?? k);
      const cell = model.cellAt((places[a * 3] + places[b * 3] + places[c * 3]) / 3, (places[a * 3 + 2] + places[b * 3 + 2] + places[c * 3 + 2]) / 3);
      if (cell < 0 || !(model.kinds[cell] & CELL.cut) || isAboveSeats(model, places, [a, b, c])) kept.push(a, b, c);
    }
    if (kept.length < count) mesh.geometry.setIndex(new BufferAttribute(new Uint32Array(kept), 1));
  });
}

// 建物の下をくぐる所の地面を、航空写真（客席や屋根が写っている）ではなく舗装にする。地面の形を作る前に呼ぶ
export function paveUnder(model, town) {
  eachCell(model, town, (kind, at) => {
    if (kind !== CELL.ground || !(town.kinds[at] & BLOCKED)) return;
    town.kinds[at] = KIND.street | BLOCKED;
    town.onDeck[at] = 1;
  });
}

function eachCell(model, town, visit) {
  model.kinds.forEach((bits, cell) => {
    const kind = bits & 3, at = kind ? town.cellAt(model.left + cell % model.width + 0.5, model.top + Math.floor(cell / model.width) + 0.5) : -1;
    if (at >= 0) visit(kind, at, cell);
  });
}

// 街の表に、床の高さと通れない所を入れる。地面や水の形を作ったあと、道すじの計算を始める前に呼ぶ
export function layFloors(model, town) {
  eachCell(model, town, (kind, at, cell) => {
    const rise = model.rise[cell] / 100;
    town.heights[at] += rise;
    town.kinds[at] = kind === CELL.blocked ? town.kinds[at] | BLOCKED : town.kinds[at] & ~BLOCKED;
    town.ceilings[at] = kind === CELL.blocked || model.room[cell] === 255 ? 0 : model.room[cell] / 10;
    if (model.kinds[cell] & CELL.stair) town.onDeck[at] = STAIR;
    if (model.kinds[cell] & CELL.upper) {
      town.rims[at] = model.kinds[cell] & CELL.rim;
      const x = model.left + cell % model.width + 0.5, z = model.top + Math.floor(cell / model.width) + 0.5;
      town.upper[at] = model.bowl.heightAt(model.bowl.turnOf(x, z), model.bowl.farOf(x, z));
    }
    if (kind !== CELL.deck) return;
    town.onDeck[at] ||= 1;
    if (model.kinds[cell] & CELL.inside) {
      town.onDeck[at] = INSIDE;
      town.kinds[at] = KIND.land;
    }
    for (let k = 0; k < 3; k++) town.depths[at * 3 + k] = Math.max(0, town.depths[at * 3 + k] - rise * 25); // 床より上に来る水だけ
  });
}
