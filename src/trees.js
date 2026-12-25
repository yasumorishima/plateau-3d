import { Color, IcosahedronGeometry, InstancedMesh, MeshLambertMaterial, Matrix4, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 航空写真の、木らしい暗い緑の所に、計算で木を置く。
// 1 本ずつの位置・大きさ・種類は、実際の木を表すものではない。
const LEAF = new Color('#5f7d47'); // 写真の緑はくすんでいるので、この色に寄せる
const CELLS = 256; // 1 タイル（約 1 km）を分ける数。1 マスは約 4 m

// 場所ごとに決まった乱数（開くたびに同じ所に木が立つ）
function random(x, y, seed) {
  const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

const isLeafy = (r, g, b) => {
  const light = r * 0.3 + g * 0.59 + b * 0.11;
  if (light < 28) return false;
  // はっきりした緑か、くすんだ緑でも暗い所（芝生は明るいので入らない）
  return (g > r * 1.05 && g > b * 1.04 && light < 118) || (g > r * 1.02 && g > b * 1.02 && light < 100);
};

let geometry;
function treeGeometry() {
  if (geometry) return geometry;
  const ball = new IcosahedronGeometry(1, 0);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  geometry = mergeVertices(ball); // 60 点を 12 点にまとめる
  // 面の境目を目立たせず、丸い茂みに見せる
  geometry.setAttribute('normal', geometry.attributes.position.clone());
  geometry.scale(1, 1.15, 1).translate(0, 0.9, 0);
  return geometry;
}

// place(u, v) は、タイルの中の位置（0〜1）から画面の座標を返す。水面なら null
export function plantTrees(photo, place, { density, far }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CELLS;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, 0, 0, CELLS, CELLS);
  const { data } = ctx.getImageData(0, 0, CELLS, CELLS);
  const leafy = (x, y) => {
    const i = (Math.min(y, CELLS - 1) * CELLS + Math.min(x, CELLS - 1)) * 4;
    return isLeafy(data[i], data[i + 1], data[i + 2]);
  };

  const trees = [];
  for (let y = 0; y < CELLS; y++) {
    for (let x = 0; x < CELLS; x++) {
      if (!leafy(x, y)) continue;
      // 1 マスだけの緑は、屋根や車の色のことが多いので置かない。遠い所ではさらに絞る
      const around = leafy(x + 1, y) + leafy(x, y + 1) + leafy(Math.max(x - 1, 0), y) + leafy(x, Math.max(y - 1, 0));
      if (around < (far ? 3 : 2)) continue;
      // 茂みの中は、本数を減らして 1 本を大きくする
      const inside = around === 4;
      if (random(x, y, 1) > density * (inside ? 0.35 : 1)) continue;
      const position = place((x + random(x, y, 2)) / CELLS, (y + random(x, y, 3)) / CELLS);
      if (!position) continue;
      const i = (y * CELLS + x) * 4;
      const color = new Color().setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, SRGBColorSpace)
        .lerp(LEAF, 0.6).multiplyScalar(0.8 + random(x, y, 4) * 0.5);
      trees.push({ position, color, size: (inside ? 4.2 : 2.8) + random(x, y, 5) * 1.6, turn: random(x, y, 6) * 6.3 });
    }
  }
  if (!trees.length) return null;

  const mesh = new InstancedMesh(treeGeometry(), new MeshLambertMaterial(), trees.length);
  const matrix = new Matrix4(), turn = new Quaternion(), up = new Vector3(0, 1, 0), scale = new Vector3();
  trees.forEach((tree, i) => {
    scale.set(tree.size, tree.size * 1.2, tree.size);
    mesh.setMatrixAt(i, matrix.compose(tree.position, turn.setFromAxisAngle(up, tree.turn), scale));
    mesh.setColorAt(i, tree.color);
  });
  mesh.computeBoundingSphere();
  mesh.castShadow = !far;
  mesh.receiveShadow = true;
  return mesh;
}
