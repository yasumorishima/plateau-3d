import {
  Color, Frustum, Group, IcosahedronGeometry, InstancedMesh, LOD, Matrix4, MeshLambertMaterial, OctahedronGeometry, Quaternion, Sphere, Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 航空写真の緑の所に、計算で木を置く。位置のファイルは scripts/plant-trees.mjs で作る（形式もそこに書いてある）。
// 1 本ずつの位置・大きさ・種類は、実際の木を表すものではない。
const CELLS = 256;
const BLOCKS = 4; // 1 タイルを縦横に分ける数。かたまりごとに、画面の外なら描かず、遠ければ簡単な形にする
const FAR = 1000; // m。ここより遠いかたまりは簡単な形（とがって見えるので、近くでは使わない）
const LEAF = new Color('#586f46');

// 場所ごとに決まった乱数（開くたびに同じ形になる）
function random(x, y, seed) {
  const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

function treeGeometry(ball) {
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  const geometry = mergeVertices(ball); // 面ごとに分かれた点をまとめる
  // 面の境目を目立たせず、丸い茂みに見せる
  geometry.setAttribute('normal', geometry.attributes.position.clone());
  return geometry.scale(1, 1.15, 1).translate(0, 0.9, 0);
}

// place(x, y, u, v) は、タイル x/y の中の位置（0〜1）から画面の座標を返す。置けない所（水面）なら null
export function createTrees(buffer, place, { density, castsShadow }) {
  const group = new Group();
  const near = treeGeometry(new IcosahedronGeometry(1, 0)); // 20 面
  const far = treeGeometry(new OctahedronGeometry(1.1, 0)); // 8 面
  const material = new MeshLambertMaterial();
  const matrix = new Matrix4(), turn = new Quaternion(), up = new Vector3(0, 1, 0), scale = new Vector3();

  for (let offset = 0; offset < buffer.byteLength;) {
    const [x, y, count] = new Uint32Array(buffer, offset, 3);
    const bytes = new Uint8Array(buffer, offset + 12, count * 4);
    offset += 12 + count * 4;

    const blocks = new Map();
    for (let i = 0; i < bytes.length; i += 4) {
      const [cx, cy, order, light] = bytes.subarray(i, i + 4);
      if (order > density * 255) continue;
      const position = place(x, y, (cx + random(cx, cy, 2)) / CELLS, (cy + random(cx, cy, 3)) / CELLS);
      if (!position) continue;
      const key = Math.floor(cx * BLOCKS / CELLS) + Math.floor(cy * BLOCKS / CELLS) * BLOCKS;
      if (!blocks.has(key)) blocks.set(key, []);
      blocks.get(key).push({ cx, cy, light, position });
    }

    const tile = new Group();
    tile.userData.bounds = new Sphere().makeEmpty();
    tile.userData.castsShadow = castsShadow(x, y); // 遠い木の影は見えないので、描かない
    for (const trees of blocks.values()) {
      const block = new LOD();
      trees.forEach(({ position }) => block.position.addScaledVector(position, 1 / trees.length));
      const mesh = new InstancedMesh(near, material, trees.length);
      trees.forEach(({ cx, cy, light, position }, i) => {
        const size = (light & 1 ? 4.2 : 2.8) + random(cx, cy, 5) * 1.6;
        turn.setFromAxisAngle(up, random(cx, cy, 6) * 6.3);
        mesh.setMatrixAt(i, matrix.compose(position.sub(block.position), turn, scale.set(size, size * 1.2, size)));
        mesh.setColorAt(i, new Color(LEAF).multiplyScalar((0.45 + light / 255) * (0.75 + random(cx, cy, 4) * 0.5)));
      });
      // 位置と色は、近い形と遠い形で同じものを使う
      const farMesh = new InstancedMesh(far, material, 0);
      farMesh.instanceMatrix = mesh.instanceMatrix;
      farMesh.instanceColor = mesh.instanceColor;
      farMesh.count = trees.length;
      for (const level of [mesh, farMesh]) {
        level.computeBoundingSphere();
        level.receiveShadow = true;
      }
      mesh.castShadow = tile.userData.castsShadow;
      block.addLevel(mesh, 0).addLevel(farMesh, FAR, 0.05);
      tile.add(block);
      const { center, radius } = mesh.boundingSphere;
      tile.userData.bounds.union(new Sphere(center.clone().add(block.position), radius * 1.2)); // 遠い形は 1 割ほど大きい
    }
    if (blocks.size) group.add(tile);
  }

  // 木は動かないので、位置の計算は 1 回だけにする
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => {};
  return group;
}

// 画面の外のタイルの木を、まとめて隠す（1 本ずつのかたまりを、毎コマ調べなくて済む）。
// 影を落とす木は、画面の外でも影が見えることがあるので、隠さない
const frustum = new Frustum(), view = new Matrix4();
export function cullTrees(group, camera) {
  frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const tile of group.children) {
    tile.visible = tile.userData.castsShadow || frustum.intersectsSphere(tile.userData.bounds);
  }
}
