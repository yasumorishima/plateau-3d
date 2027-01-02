// 遠くの街。タイルで読む範囲より先と、まだタイルが届いていない所の建物を、向きのある箱で描く（scripts/bake-skyline.mjs が作る skyline.bin）
import { Box3, BoxGeometry, BufferAttribute, Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { addFade, editOnce, readyToFade, setFade } from './fadeIn.js';
import { dressPlain } from './plain.js';

export const CELL = 125; // m。ファイルの中のマス
export const readTall = (v) => (v < 200 ? v / 2 : 100 + (v - 200) * 4); // 高さ m。100 m までは 0.5 m ごと、その上は 4 m ごと
export const writeTall = (m) => (m < 100 ? Math.round(m * 2) : Math.min(255, 200 + Math.round((m - 100) / 4)));

export const COLORS = 255; // ファイルの中の、壁の色の一覧の数
const HEAD = 24 + (COLORS + 1) * 3; // バイト。大きさと色の一覧

const GROUP = 2; // 描くときは、ファイルのマスを 2 × 2 ずつまとめる
const INSIDE = 0.8; // m。タイルの四角の境目で、本物の建物と重なってもちらつかないよう、これだけ小さくする
const FOOT = 4; // m。坂でも浮かないよう、地面の下へ延ばす
const LEAST = 3e-4; // これより小さく写る箱は描かない。(高さ × 平面の大きさの平方根) ÷ 距離の 2 乗

// 窓を重ねた後の平均が写真の平均になるよう、窓の分だけ壁を明るくする。窓の色は plain.js の glass
const PANES = 0.27, GLASS = [0.09, 0.105, 0.125]; // 壁のうち、窓の濃さを掛けて数えた割合
const wallOf = (value, n) => Math.min(1, Math.max(0.02, (value - PANES * GLASS[n]) / (1 - PANES)));

export async function createSkyline(url, { groundAt, uniforms, nightUniforms }) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buffer = await new Response(res.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  const [left, top, columns, rows] = new Int32Array(buffer, 0, 4), palette = new Uint8Array(buffer, 24, COLORS * 3), counts = new Uint16Array(buffer, HEAD, columns * rows * 2), bytes = new Uint8Array(buffer, HEAD + counts.byteLength);
  // 写真の平均の色。0 は写真が無いので、計算で付ける
  const colorOf = (number) => (number ? [0, 1, 2].map((n) => wallOf(palette[(number - 1) * 3 + n] / 255, n)) : [-1, -1, -1]);
  const groups = new Map();
  for (let cell = 0, at = 0; cell < counts.length; cell++) {
    const isNear = cell < columns * rows, i = cell % columns, j = Math.floor(cell / columns) % rows, key = `${isNear}/${Math.floor(i / GROUP)}/${Math.floor(j / GROUP)}`;
    for (let n = 0; n < counts[cell]; n++, at += 7) {
      const less = isNear ? INSIDE : 0, x = left + i * CELL + bytes[at] / 2, z = top + j * CELL + bytes[at + 1] / 2;
      if (!groups.has(key)) groups.set(key, { isNear, boxes: [] });
      groups.get(key).boxes.push({ x, z, wide: Math.max(2, bytes[at + 2] / 2 - less), deep: Math.max(2, bytes[at + 3] / 2 - less), turn: bytes[at + 4] / 256 * Math.PI, tall: Math.max(2, readTall(bytes[at + 5]) - less), color: colorOf(bytes[at + 6]) });
    }
  }

  const box = new BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  // 見えるのは、屋根と、手前の壁 2 枚だけ。その 3 面を作り、手前の向きに裏返して使う（点の計算が半分で済む）
  const FACES = [0, 2, 4], pick = (name) => { const { array, itemSize } = box.attributes[name]; return new BufferAttribute(Float32Array.from(FACES.flatMap((face) => [...array.slice(face * 4 * itemSize, (face + 1) * 4 * itemSize)])), itemSize); };
  for (const name of ['position', 'normal', 'uv']) box.setAttribute(name, pick(name));
  box.setIndex(Array.from({ length: 18 }, (_, i) => box.index.array[i]));
  box.clearGroups();
  const edit = editOnce((shader) => {
    Object.assign(shader.uniforms, uniforms);
    dressPlain(shader, nightUniforms, { mark: '(0.05 + 0.9 * fract(dot(instanceMatrix[3].xz, vec2(0.1371, 0.2713))))', place: 'instanceMatrix', color: 'instanceColor' });
    addFade(shader, true);
    shader.vertexShader = shader.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 toEye = cameraPosition - instanceMatrix[3].xyz, turned = vec3(dot(toEye, instanceMatrix[0].xyz) < 0.0 ? -1.0 : 1.0, 1.0, dot(toEye, instanceMatrix[2].xyz) < 0.0 ? -1.0 : 1.0), objectNormal = normal * turned;')
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = mat3(viewMatrix) * normalize(mat3(instanceMatrix) * objectNormal);') // 面の向きは箱の軸と同じなので、逆行列は要らない
      .replace('#include <begin_vertex>', 'vec3 transformed = position * turned;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;'); // 裏返しても、面の向きは外のまま
  });
  const createMaterial = () => {
    const material = readyToFade(new MeshLambertMaterial({ side: 2 }));
    material.onBeforeCompile = edit(material);
    material.customProgramCacheKey = () => 'walk/skyline';
    material.userData.kind = -1.5; // タイルの建物のすぐ後に描く（main.js の setOpaqueSort）
    return material;
  };
  const material = createMaterial(), showOf = ({ tall, wide, deep }) => tall * Math.sqrt(wide * deep); // 目立つ度合い
  const matrix = new Matrix4(), place = new Vector3(), size = new Vector3(), turn = new Quaternion(), angle = new Euler();
  const meshes = [...groups.values()].map(({ isNear, boxes }) => {
    const mesh = new InstancedMesh(box, material, boxes.length);
    boxes.sort((a, b) => showOf(b) - showOf(a)).forEach(({ x, z, wide, deep, tall, turn: way }, i) => {
      mesh.setMatrixAt(i, matrix.compose(place.set(x, groundAt(x, z) - FOOT, z), turn.setFromEuler(angle.set(0, -way, 0)), size.set(wide, tall + FOOT, deep)));
    });
    mesh.instanceColor = new InstancedBufferAttribute(Float32Array.from(boxes.flatMap(({ color }) => color)), 3);
    mesh.computeBoundingSphere();
    return Object.assign(mesh, { userData: {
      isNear, boxes, shows: boxes.map(showOf), all: isNear && mesh.instanceMatrix.array.slice(), colors: isNear && mesh.instanceColor.array.slice(), under: '',
      area: { left: Math.min(...boxes.map(({ x }) => x)), right: Math.max(...boxes.map(({ x }) => x)), top: Math.min(...boxes.map(({ z }) => z)), bottom: Math.max(...boxes.map(({ z }) => z)) },
    } });
  });
  // 出ているタイルの、建物がある四角。同じタイルは一度だけ、点を全部見て測る（タイルの中の座標は向きが違うので、中の四角を回すと大きくなりすぎる）
  const areas = new WeakMap(), areaOf = (scene) => {
    if (!areas.has(scene)) { scene.updateWorldMatrix(true, true); areas.set(scene, Object.assign(new Box3().setFromObject(scene, true), { id: ++lastId })); }
    return areas.get(scene);
  };
  let lastId = 0, lastShown = '';
  // 本物の建物が出ている所の箱を除き、残りを前に詰める
  const hideUnder = (tilesets) => {
    const shown = tilesets.flatMap(({ activeTiles, fadeIn }) => [...activeTiles].map(({ engineData }) => engineData?.scene).filter((scene) => scene && !fadeIn.isWaiting(scene)).map(areaOf)), key = shown.map(({ id }) => id).join();
    if (key === lastShown) return;
    lastShown = key;
    for (const mesh of meshes) {
      const { isNear, boxes, all, colors, area } = mesh.userData;
      if (!isNear) continue;
      const over = shown.filter(({ min, max }) => min.x < area.right && max.x > area.left && min.z < area.bottom && max.z > area.top), under = over.map(({ id }) => id).sort().join();
      if (under === mesh.userData.under) continue;
      const left = [];
      boxes.forEach(({ x, z }, i) => { if (!over.some(({ min, max }) => x > min.x && x < max.x && z > min.z && z < max.z)) left.push(i); });
      left.forEach((from, to) => {
        mesh.instanceMatrix.array.set(all.subarray(from * 16, from * 16 + 16), to * 16);
        mesh.instanceColor.array.set(colors.subarray(from * 3, from * 3 + 3), to * 3);
      });
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
      Object.assign(mesh.userData, { under, shows: left.map((k) => showOf(boxes[k])) });
    }
  };
  // 本物が濃くなっていく間だけ、そこにあった箱を別に描き、逆の点々で薄くする
  const leaving = new Group(), leaves = new Map(), spares = [];
  const createLeaf = (count) => {
    const material = spares.pop() ?? createMaterial();
    if (!('FADE_IN' in material.defines)) setFade(material, true);
    const mesh = new InstancedMesh(box, material, count);
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
    mesh.frustumCulled = false; // 出ているタイルの所だけなので、ほとんど画面の中にある
    return mesh;
  };
  const fadeOut = (tilesets) => {
    for (const { fadeIn } of tilesets) {
      for (const scene of fadeIn.scenes()) {
        if (leaves.has(scene)) continue;
        const { min, max } = areaOf(scene), others = tilesets.flatMap((tiles) => [...tiles.activeTiles].map(({ engineData }) => engineData?.scene).filter((other) => other && other !== scene && !tiles.fadeIn.isWaiting(other) && (!tiles.fadeIn.has(other) || leaves.has(other))).map(areaOf));
        const found = meshes.flatMap(({ userData: { isNear, boxes, all, colors } }) => (isNear ? boxes.flatMap(({ x, z }, i) => (x > min.x && x < max.x && z > min.z && z < max.z && !others.some((other) => x > other.min.x && x < other.max.x && z > other.min.z && z < other.max.z) ? [[all, colors, i]] : [])) : []));
        const mesh = createLeaf(Math.max(1, found.length));
        found.forEach(([all, colors, i], to) => {
          mesh.instanceMatrix.array.set(all.subarray(i * 16, i * 16 + 16), to * 16);
          mesh.instanceColor.array.set(colors.subarray(i * 3, i * 3 + 3), to * 3);
        });
        mesh.visible = found.length > 0;
        fadeIn.follow(scene, mesh.material.userData.shown);
        leaves.set(scene, mesh);
        leaving.add(mesh);
      }
    }
    for (const [scene, mesh] of leaves) {
      if (tilesets.some(({ fadeIn }) => fadeIn.has(scene))) continue;
      leaves.delete(scene);
      leaving.remove(mesh);
      mesh.dispose();
      spares.push(mesh.material);
    }
  };
  const spare = createLeaf(1); // 描画のプログラムを、先に用意するためのもの（main.js）
  return {
    meshes,
    leaving,
    spare,
    count: meshes.reduce((sum, { count }) => sum + count, 0),
    painted: meshes.reduce((sum, { userData: { boxes } }) => sum + boxes.filter(({ color }) => color[0] >= 0).length, 0), // 写真の色が付いた箱
    // (x, z) から radius m の中で、いま出している箱の数
    countNear: (x, z, radius) => meshes.reduce((sum, { userData: { isNear, shows }, instanceMatrix: { array } }) => sum + (isNear ? shows.filter((_, i) => Math.hypot(array[i * 16 + 12] - x, array[i * 16 + 14] - z) < radius).length : 0), 0),
    update({ position }, far, tilesets) {
      hideUnder(tilesets);
      fadeOut(tilesets);
      for (const mesh of meshes) {
        const { center, radius } = mesh.boundingSphere, { shows } = mesh.userData, away = position.distanceTo(center);
        mesh.visible = away - radius < far;
        if (!mesh.visible) continue;
        const least = LEAST * Math.max(away - radius, 0) ** 2; // 目立つ順に並んでいるので、足りる所まで描く
        let from = 0, to = shows.length;
        while (from < to) { const middle = (from + to) >> 1; if (shows[middle] > least) from = middle + 1; else to = middle; }
        mesh.count = from;
        mesh.visible = from > 0;
      }
    },
  };
}
