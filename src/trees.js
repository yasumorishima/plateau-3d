import {
  Color, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 航空写真の緑の所に、計算で木を置く。位置のファイルは scripts/plant-trees.mjs で作る（形式もそこに書いてある）。
// 1 本ずつの位置・大きさ・種類は、実際の木を表すものではない。
const CELLS = 256;
const LEAF = new Color('#586f46');

// 場所ごとに決まった乱数（開くたびに同じ形になる）
function random(x, y, seed) {
  const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

function treeGeometry() {
  const ball = new IcosahedronGeometry(1, 0);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  const geometry = mergeVertices(ball); // 60 点を 12 点にまとめる
  // 面の境目を目立たせず、丸い茂みに見せる
  geometry.setAttribute('normal', geometry.attributes.position.clone());
  return geometry.scale(1, 1.15, 1).translate(0, 0.9, 0);
}

// place(x, y, u, v) は、タイル x/y の中の位置（0〜1）から画面の座標を返す。置けない所（水面）なら null
export function createTrees(buffer, place, { density, castsShadow }) {
  const group = new Group();
  const geometry = treeGeometry();
  const material = new MeshLambertMaterial();
  const matrix = new Matrix4(), turn = new Quaternion(), up = new Vector3(0, 1, 0), scale = new Vector3();

  for (let offset = 0; offset < buffer.byteLength;) {
    const [x, y, count] = new Uint32Array(buffer, offset, 3);
    const bytes = new Uint8Array(buffer, offset + 12, count * 4);
    offset += 12 + count * 4;

    const trees = [];
    for (let i = 0; i < bytes.length; i += 4) {
      const [cx, cy, order, light] = bytes.subarray(i, i + 4);
      if (order > density * 255) continue;
      const position = place(x, y, (cx + random(cx, cy, 2)) / CELLS, (cy + random(cx, cy, 3)) / CELLS);
      if (position) trees.push({ cx, cy, light, position });
    }
    if (!trees.length) continue;

    const mesh = new InstancedMesh(geometry, material, trees.length);
    trees.forEach(({ cx, cy, light, position }, i) => {
      const size = (light & 1 ? 4.2 : 2.8) + random(cx, cy, 5) * 1.6;
      turn.setFromAxisAngle(up, random(cx, cy, 6) * 6.3);
      mesh.setMatrixAt(i, matrix.compose(position, turn, scale.set(size, size * 1.2, size)));
      mesh.setColorAt(i, new Color(LEAF).multiplyScalar((0.45 + light / 255) * (0.75 + random(cx, cy, 4) * 0.5)));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = castsShadow(x, y);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
