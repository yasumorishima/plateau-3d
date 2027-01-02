// 遠くの街。タイルで読む範囲より先の建物を、向きのある箱で描く（scripts/bake-skyline.mjs が作る skyline.bin）
import { BoxGeometry, BufferAttribute, Euler, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { dressPlain } from './plain.js';

export const CELL = 125; // m。ファイルの中のマス
export const readTall = (v) => (v < 200 ? v / 2 : 100 + (v - 200) * 4); // 高さ m。100 m までは 0.5 m ごと、その上は 4 m ごと
export const writeTall = (m) => (m < 100 ? Math.round(m * 2) : Math.min(255, 200 + Math.round((m - 100) / 4)));

const GROUP = 2; // 描くときは、ファイルのマスを 2 × 2 ずつまとめる
const INSIDE = 0.8; // m。タイルの建物と重なる境目でちらつかないよう、これだけ小さくする
const FOOT = 4; // m。坂でも浮かないよう、地面の下へ延ばす
const LEAST = 3e-4; // これより小さく写る箱は描かない。(高さ × 平面の大きさの平方根) ÷ 距離の 2 乗

export async function createSkyline(url, { groundAt, uniforms, nightUniforms }) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buffer = await new Response(res.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  const [left, top, columns, rows] = new Int32Array(buffer, 0, 4), counts = new Uint16Array(buffer, 24, columns * rows * 2), bytes = new Uint8Array(buffer, 24 + counts.byteLength);
  const groups = new Map();
  for (let cell = 0, at = 0; cell < counts.length; cell++) {
    const isNear = cell < columns * rows, i = cell % columns, j = Math.floor(cell / columns) % rows, key = `${isNear}/${Math.floor(i / GROUP)}/${Math.floor(j / GROUP)}`;
    for (let n = 0; n < counts[cell]; n++, at += 6) {
      const less = isNear ? INSIDE : 0, x = left + i * CELL + bytes[at] / 2, z = top + j * CELL + bytes[at + 1] / 2;
      if (!groups.has(key)) groups.set(key, { isNear, boxes: [] });
      groups.get(key).boxes.push({ x, z, wide: Math.max(2, bytes[at + 2] / 2 - less), deep: Math.max(2, bytes[at + 3] / 2 - less), turn: bytes[at + 4] / 256 * Math.PI, tall: Math.max(2, readTall(bytes[at + 5]) - less) });
    }
  }

  // tileRange より近い箱は、タイルで描くので消す
  const tileRange = { value: 0 }, box = new BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  // 見えるのは、屋根と、手前の壁 2 枚だけ。その 3 面を作り、手前の向きに裏返して使う（点の計算が半分で済む）
  const FACES = [0, 2, 4], pick = (name) => { const { array, itemSize } = box.attributes[name]; return new BufferAttribute(Float32Array.from(FACES.flatMap((face) => [...array.slice(face * 4 * itemSize, (face + 1) * 4 * itemSize)])), itemSize); };
  for (const name of ['position', 'normal', 'uv']) box.setAttribute(name, pick(name));
  box.setIndex(Array.from({ length: 18 }, (_, i) => box.index.array[i]));
  box.clearGroups();
  const createMaterial = (isNear) => {
    const material = new MeshLambertMaterial({ side: 2 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, { tileRange });
      dressPlain(shader, nightUniforms, { mark: '(0.05 + 0.9 * fract(dot(instanceMatrix[3].xz, vec2(0.1371, 0.2713))))', place: 'instanceMatrix' });
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 toEye = cameraPosition - instanceMatrix[3].xyz, turned = vec3(dot(toEye, instanceMatrix[0].xyz) < 0.0 ? -1.0 : 1.0, 1.0, dot(toEye, instanceMatrix[2].xyz) < 0.0 ? -1.0 : 1.0), objectNormal = normal * turned;')
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = mat3(viewMatrix) * normalize(mat3(instanceMatrix) * objectNormal);') // 面の向きは箱の軸と同じなので、逆行列は要らない
        .replace('#include <begin_vertex>', 'vec3 transformed = position * turned;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;'); // 裏返しても、面の向きは外のまま
      if (isNear) shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float tileRange;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nif (distance(instanceMatrix[3].xyz, cameraPosition) < tileRange) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);');
    };
    material.customProgramCacheKey = () => `walk/skyline/${isNear}`;
    material.userData.kind = -1.5; // タイルの建物のすぐ後に描く（main.js の setOpaqueSort）
    return material;
  };
  const materials = { true: createMaterial(true), false: createMaterial(false) };
  const matrix = new Matrix4(), place = new Vector3(), size = new Vector3(), turn = new Quaternion(), angle = new Euler();
  const meshes = [...groups.values()].map(({ isNear, boxes }) => {
    const mesh = new InstancedMesh(box, materials[isNear], boxes.length);
    const showOf = ({ tall, wide, deep }) => tall * Math.sqrt(wide * deep);
    boxes.sort((a, b) => showOf(b) - showOf(a)).forEach(({ x, z, wide, deep, tall, turn: way }, i) => {
      mesh.setMatrixAt(i, matrix.compose(place.set(x, groundAt(x, z) - FOOT, z), turn.setFromEuler(angle.set(0, -way, 0)), size.set(wide, tall + FOOT, deep)));
    });
    mesh.computeBoundingSphere();
    return Object.assign(mesh, { userData: { isNear, shows: boxes.map(showOf) } });
  });
  return {
    meshes,
    count: meshes.reduce((sum, { count }) => sum + count, 0),
    update({ position }, far, range) {
      tileRange.value = range;
      for (const mesh of meshes) {
        const { center, radius } = mesh.boundingSphere, { isNear, shows } = mesh.userData, away = position.distanceTo(center);
        mesh.visible = away - radius < far && !(isNear && away + radius < range);
        if (!mesh.visible) continue;
        const least = LEAST * Math.max(away - radius, isNear ? range : 0) ** 2; // 目立つ順に並んでいるので、足りる所まで描く
        let from = 0, to = shows.length;
        while (from < to) { const middle = (from + to) >> 1; if (shows[middle] > least) from = middle + 1; else to = middle; }
        mesh.count = from;
        mesh.visible = from > 0;
      }
    },
  };
}
