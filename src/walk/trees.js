// 街路樹。位置と高さは PLATEAU のデータ、葉の付き方は計算で付ける（木の種類を表すものではない）
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { castShadow, SHADOW_LAYER } from './shadows.js';

const UP = new Vector3(0, 1, 0);
function random(seed) {
  let value = seed;
  return () => { value = (value * 16807) % 2147483647; return value / 2147483647; };
}

// 葉のかたまりの絵
function leafTexture() {
  const SIZE = 256, next = random(7);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d');
  for (let i = 0; i < 260; i++) {
    const angle = next() * Math.PI * 2, far = Math.sqrt(next()) * SIZE * 0.4;
    const shade = 0.45 + 0.55 * (i / 260);
    context.save();
    context.translate(SIZE / 2 + Math.cos(angle) * far, SIZE / 2 + Math.sin(angle) * far);
    context.rotate(next() * Math.PI * 2);
    context.fillStyle = `rgb(${(112 + next() * 38) * shade},${(134 + next() * 30) * shade},${(62 + next() * 22) * shade})`;
    context.beginPath();
    context.ellipse(0, 0, 11 + next() * 5, 4.5 + next() * 2.5, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// 遠くの木ほど、大きめの葉のかたまりを少なく付ける。入れかえは、カメラが MOVE m 動くごと
// far はここまで（m）、share は葉の枚数の割合、wide は葉のかたまりの大きさ
const TIERS = [{ far: 70, share: 1, wide: 1 }, { far: 200, share: 0.32, wide: 1.6 }, { far: Infinity, share: 0.16, wide: 2.2 }];
const MOVE = 8; // m
const TURN = 0.14; // これだけ（ラジアン）向きを変えたら、画面に入る木を選び直す
const NEAR = 25; // m。これより近い木は、向きによらず並べる
const REACH = 12; // m。木の真ん中から先や根もとまで

// 半径 1 の丸い樹冠。wide は葉のかたまりの大きさ。葉の絵を貼った板を、球の外側に寄せて散らす
function crown(count, seed, wide = 1) {
  const next = random(seed);
  const position = [], normal = [], uv = [], color = [], index = [];
  const at = new Vector3(), turn = new Quaternion(), a = new Vector3(), b = new Vector3(), corner = new Vector3();
  for (let i = 0; i < count; i++) {
    at.set(next() * 2 - 1, next() * 2 - 1, next() * 2 - 1);
    if (at.lengthSq() > 1 || at.lengthSq() < 0.12) { i--; continue; }
    at.multiplyScalar(0.55 + 0.45 * at.length());
    turn.set(next() - 0.5, next() - 0.5, next() - 0.5, next() - 0.5).normalize();
    const size = (0.3 + next() * 0.16) * wide;
    a.set(size, 0, 0).applyQuaternion(turn);
    b.set(0, size, 0).applyQuaternion(turn);
    const shade = 0.5 + 0.5 * Math.min(1, at.length() * 0.75 + at.y * 0.35); // 奥と下ほど暗い
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      corner.copy(at).addScaledVector(a, u).addScaledVector(b, v);
      position.push(...corner);
      const out = corner.clone().add(new Vector3(0, 0.35, 0)).normalize();
      normal.push(...out);
      uv.push((u + 1) / 2, (v + 1) / 2);
      color.push(shade, shade, shade);
    }
    const k = i * 4;
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const geometry = new BufferGeometry();
  Object.entries({ position, normal, color }).forEach(([name, values]) => geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), 3)));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  return geometry;
}

// 影にだけ使う樹冠。葉の絵は 1 点ずつ抜けた所を調べるので、影の表に描くと重い。代わりに、小さな六角の板をたくさん散らす
const SHADE_LEAVES = 130, SHADE_SIZE = 0.24;
function shade(seed) {
  const next = random(seed), position = [], index = [], at = new Vector3(), turn = new Quaternion(), corner = new Vector3();
  for (let i = 0; i < SHADE_LEAVES; i++) {
    do at.set(next() * 2 - 1, next() * 2 - 1, next() * 2 - 1); while (at.lengthSq() > 1 || at.lengthSq() < 0.08);
    at.multiplyScalar(0.62 + 0.45 * at.length());
    turn.set(next() - 0.5, next() - 0.5, next() - 0.5, next() - 0.5).normalize();
    const size = SHADE_SIZE * (0.75 + next() * 0.6);
    for (let k = 0; k < 6; k++) position.push(...corner.set(Math.cos(k * Math.PI / 3) * size, Math.sin(k * Math.PI / 3) * size * 0.75, 0).applyQuaternion(turn).add(at));
    for (let k = 1; k < 5; k++) index.push(i * 6, i * 6 + k, i * 6 + k + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  return geometry;
}

// 離れた木の絵。2 本分を横に並べる。上ほど明るい
function crownTexture() {
  const SIZE = 128, next = random(23), canvas = document.createElement('canvas');
  canvas.width = SIZE * 2;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 620; i++) {
      const angle = next() * Math.PI * 2, far = Math.sqrt(next()) * 0.43 * (0.86 + 0.14 * Math.sin(angle * 5 + k * 2)), x = Math.cos(angle) * far, y = Math.sin(angle) * far;
      const shade = (0.42 + 0.5 * (i / 620)) * (0.82 - y * 0.75) * (0.85 + next() * 0.3);
      context.fillStyle = `rgb(${125 * shade},${146 * shade},${70 * shade})`;
      context.beginPath();
      context.ellipse((k + 0.5 + x) * SIZE, (0.5 + y) * SIZE, 5 + next() * 3, 3 + next() * 2, next() * 3.14, 0, Math.PI * 2);
      context.fill();
    }
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}

// 範囲の外の木。多いので、カメラから CLOSE m より遠い木は、いつもこちらを向く 1 枚の板に絵を貼る。近い木だけを立体にする。影は落とさない
// 板は CELL 四方ごとにまとめ、画面に入らない所と霧の向こうは描かない。list は [x, z, 高さ, 地面の高さ] の並び
const CELL = 250, CLOSE = 100, CLOSE_MOST = 400, CLOSE_LEAVES = 26, THIN = 700, THINNER = 850, HAZY = 0.8; // m／m／本／1 本の葉のかたまりの数／m。これより遠い木は、かすんで見えるので半分だけ描く／m。これより遠い木は 4 本に 1 本／霧で見えなくなる距離に掛ける。ここから先の木は、ほとんど霞んでいるので描かない
export function createFarTrees(list) {
  const cells = new Map(), group = new Group(), next = random(57), centre = { value: new Vector3(Infinity, 0, 0) };
  const matrix = new Matrix4(), turn = new Quaternion(), place = new Vector3(), size = new Vector3(), color = new Color(), still = new Quaternion();
  const trees = list.map(([x, z, tall, ground]) => ({ x, y: ground + tall * 0.5, z, tall: tall * 0.5, wide: tall * 0.42 * (0.85 + next() * 0.3), spin: next() * 6.28, color: [0.72 + next() * 0.2, 0.78 + next() * 0.14, 0.72 + next() * 0.2] }));
  const put = (mesh, i, { x, y, z, tall, wide, spin, color: [r, g, b] }, isBoard) => {
    mesh.setMatrixAt(i, matrix.compose(place.set(x, y, z), isBoard ? still : turn.setFromAxisAngle(UP, spin), size.set(wide, tall, wide)));
    mesh.setColorAt(i, color.setRGB(r, g, b));
  };

  const board = new BufferGeometry();
  board.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  board.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  board.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  board.setIndex([0, 1, 2, 0, 2, 3]);
  const flat = new MeshLambertMaterial({ map: crownTexture(), alphaTest: 0.4 });
  flat.onBeforeCompile = (shader) => {
    shader.uniforms.centre = centre;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 centre;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = (vMapUv.x + step(0.5, fract(instanceMatrix[3].x * 0.37))) * 0.5;')
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz + vec3(0.0, 0.0, 0.7));')
      .replace('#include <project_vertex>', /* glsl */`
        vec4 mvPosition = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        // 立体で描いている近い木は、板を消す
        mvPosition.xy += position.xy * vec2(instanceMatrix[0].x, instanceMatrix[1].y) * 1.12 * step(${CLOSE.toFixed(1)}, distance(instanceMatrix[3].xyz, centre));
        gl_Position = projectionMatrix * mvPosition;`);
  };
  for (const tree of trees) {
    const key = `${Math.floor(tree.x / CELL)}/${Math.floor(tree.z / CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(tree);
  }
  for (const members of cells.values()) {
    for (let i = members.length - 1; i > 0; i--) { // 一部だけ描いても、まんべんなく残るように混ぜる
      const k = Math.floor(next() * (i + 1));
      [members[i], members[k]] = [members[k], members[i]];
    }
    const mesh = new InstancedMesh(board, flat, members.length);
    members.forEach((tree, i) => put(mesh, i, tree, true));
    mesh.userData.all = members.length;
    mesh.renderOrder = 0.5; // 建物の後、地面の前に描き、隠れる所を省く
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  const boards = [...group.children];

  const leafy = new MeshLambertMaterial({ map: leafTexture(), alphaTest: 0.45, side: 2, vertexColors: true });
  leafy.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  const close = new InstancedMesh(crown(CLOSE_LEAVES, 300, 2), leafy, CLOSE_MOST);
  close.frustumCulled = false;
  close.count = 0;
  group.add(close);

  return {
    group,
    // camera から far m より遠いまとまりは、霧に隠れるので描かない
    update({ position }, far) {
      for (const mesh of boards) {
        const away = position.distanceTo(mesh.boundingSphere.center) - mesh.boundingSphere.radius;
        mesh.visible = away < far * HAZY;
        mesh.count = Math.ceil(mesh.userData.all / (away > THINNER ? 4 : away > THIN ? 2 : 1));
      }
      if (centre.value.distanceTo(position) < MOVE) return;
      centre.value.copy(position);
      let count = 0;
      for (const tree of trees) if (Math.hypot(tree.x - position.x, tree.y - position.y, tree.z - position.z) < CLOSE && count < CLOSE_MOST) put(close, count++, tree, false);
      close.count = count;
      close.visible = count > 0;
      close.instanceMatrix.needsUpdate = true;
      if (close.instanceColor) close.instanceColor.needsUpdate = true;
    },
  };
}

// カメラのすぐ手前の木は、カモメと道が隠れないように、近いほど点々と透かす（4.5 m から透け始め、2.5 m で消える）
const FADE = `#include <clipping_planes_fragment>
if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= smoothstep(2.5, 4.5, length(vViewPosition))) discard;`;
const fadeNear = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', FADE); };

export function createTrees(trees, town, { leaves, uniforms }) {
  const group = new Group();
  const map = leafTexture();
  const leafMaterial = new MeshLambertMaterial({ map, alphaTest: 0.5, side: 2, vertexColors: true });
  // 表と裏で向きを変えず、樹冠の丸みに沿った明るさにする
  leafMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { night: uniforms.night });
    fadeNear(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  const barkMaterial = new MeshLambertMaterial({ color: '#4a4038' });
  barkMaterial.onBeforeCompile = fadeNear;
  const farTrunk = new CylinderGeometry(0.7, 1, 1, 5, 1, true).translate(0, 0.5, 0); // 枝は葉に隠れる
  const trunk = mergeGeometries([
    new CylinderGeometry(0.7, 1, 1, 8).translate(0, 0.5, 0),
    ...[0, 2.1, 4.2].map((angle) => new CylinderGeometry(0.25, 0.5, 0.5, 6).translate(0, 0.25, 0).rotateZ(0.09).translate(0, 0.9, 0).rotateY(angle)),
  ]);
  const KINDS = 3; // 葉の付き方の違う形
  const matrix = new Matrix4(), turn = new Quaternion(), place = new Vector3(), size = new Vector3();
  const next = random(31);
  const tiers = TIERS.map(({ far, share, wide }, t) => ({
    far,
    trunks: new InstancedMesh(t ? farTrunk : trunk, barkMaterial, trees.length),
    crowns: Array.from({ length: KINDS }, (_, k) => new InstancedMesh(crown(Math.round(leaves * share), 100 + k * 17, wide), leafMaterial, Math.ceil(trees.length / KINDS))),
  }));
  const meshes = tiers.flatMap(({ trunks, crowns }) => [trunks, ...crowns]), known = [];
  trees.forEach(([x, z, tall]) => {
    const height = Math.max(tall, 2.5), ground = town.heightAt(x, z) - 0.1;
    const wide = Math.min(height * 0.27, 3.4) * (0.9 + next() * 0.2);
    turn.setFromAxisAngle(UP, next() * 6.28);
    const trunkMatrix = new Matrix4().compose(place.set(x, ground, z), turn, size.set(0.1 + height * 0.012, height * 0.5, 0.1 + height * 0.012));
    matrix.compose(place.set(x, ground + height * 0.66, z), turn, size.set(wide, height * 0.36, wide));
    known.push({ x, z, y: ground + height * 0.66, matrix: matrix.clone(), trunkMatrix, color: new Color(0.88 + next() * 0.2, 0.92 + next() * 0.12, 0.85 + next() * 0.2) });
  });
  for (const mesh of meshes) {
    const isTrunk = mesh.material === barkMaterial;
    Object.assign(mesh, { count: 0, frustumCulled: false, receiveShadow: isTrunk });
    group.add(mesh);
  }
  const shadeMaterial = new MeshLambertMaterial({ side: 2 });
  const shades = [farTrunk, ...Array.from({ length: KINDS }, (_, k) => shade(200 + k * 17))].map((geometry) => {
    const mesh = new InstancedMesh(geometry, shadeMaterial, trees.length);
    Object.assign(mesh, { count: 0, frustumCulled: false });
    mesh.layers.set(SHADOW_LAYER);
    castShadow(mesh);
    group.add(mesh);
    return mesh;
  });
  // 影の範囲（x, z のまわり range m）に影を落とす木だけを、影の形で並べる
  function castAround(x, z, range) {
    const [trunks, ...crowns] = shades;
    shades.forEach((mesh) => { mesh.count = 0; });
    known.forEach((tree, i) => {
      if (Math.hypot(tree.x - x, tree.z - z) > range) return;
      trunks.setMatrixAt(trunks.count++, tree.trunkMatrix);
      const mesh = crowns[i % KINDS];
      mesh.setMatrixAt(mesh.count++, tree.matrix);
    });
    shades.forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; });
  }
  let last = null;
  const forward = new Vector3();
  // カメラに近い木だけを細かい形にし、画面に入らない木は並べない。少し向きを変えただけなら並べ直さずに済むよう、広めに取る
  function update(camera) {
    const { x, y, z } = camera.position;
    camera.getWorldDirection(forward);
    if (last && Math.hypot(x - last.x, y - last.y, z - last.z) < MOVE && forward.dot(last.forward) > Math.cos(TURN)) return;
    last = { x, y, z, forward: forward.clone() };
    // 画面の四隅までの角度。画面の中心がずれていても（setViewOffset）入るように、1.5 倍の広さで見る
    const tall = Math.tan(camera.fov * Math.PI / 360), edge = Math.cos(Math.min(Math.atan(Math.hypot(tall, tall * camera.aspect) * 1.5) + TURN, Math.PI / 2));
    meshes.forEach((mesh) => { mesh.count = 0; });
    known.forEach((tree, i) => {
      const dx = tree.x - x, dy = tree.y - y, dz = tree.z - z, distance = Math.hypot(dx, dy, dz);
      if (distance > NEAR && dx * forward.x + dy * forward.y + dz * forward.z < distance * edge - REACH) return;
      const { trunks, crowns } = tiers.find(({ far }) => distance < far), mesh = crowns[i % KINDS];
      trunks.setMatrixAt(trunks.count++, tree.trunkMatrix);
      mesh.setMatrixAt(mesh.count, tree.matrix);
      mesh.setColorAt(mesh.count++, tree.color);
    });
    meshes.forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
  }
  return { group, update, castAround };
}
