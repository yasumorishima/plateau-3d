import { Box3, BufferAttribute, BufferGeometry, Color, Matrix3, Mesh, Sphere, Vector3 } from 'three';
import { mergeParts, NO_PHOTO } from './mergeParts.js';
import { createWorkers } from './workers.js';

const workers = createWorkers(1, () => new Worker(new URL('./mergeWorker.js', import.meta.url), { type: 'module' }));

// 1 つのタイルは、写真つきの部品と、色だけの部品に分かれている（東京は 1 タイルに 3〜4 個）。
// 同じ写真を使う部品と、色だけの部品を 1 つにまとめて、描画の呼び出しを減らす。
// isVaried なら、写真の無い建物ごとに違う数を、色の 4 つ目（vColor.a）に入れる。
// 計算は、できるだけ別のスレッド（mergeWorker.js）で行う
export async function mergeTile(model, { photoColor, plainColor, isVaried = false, createMaterial }) {
  const parents = new Map();
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    if (!parents.has(mesh.parent)) parents.set(mesh.parent, []);
    parents.get(mesh.parent).push(mesh);
  });

  const found = []; // まとめるもの。{ parent, map, side, meshes }
  for (const [parent, meshes] of parents) {
    const groups = new Map(); // 写真 → 部品
    const plain = [];
    for (const mesh of meshes) {
      const { map } = mesh.material;
      if (!map) plain.push(mesh);
      else if (groups.has(map)) groups.get(map).push(mesh);
      else groups.set(map, [mesh]);
    }
    if (!groups.size) groups.set(null, []);
    groups.values().next().value.push(...plain);
    for (const [map, group] of groups) found.push({ parent, map, side: group[0].material.side, meshes: group });
  }

  const colors = { photo: new Color(photoColor).toArray(), plain: new Color(plainColor).toArray() };
  const groups = found.map(({ map, meshes }) => ({ hasPhoto: Boolean(map), parts: meshes.map((mesh) => describe(mesh, colors, isVaried)) }));
  const merged = workers.ready() ? await workers.ask({ groups }, sourcesOf(groups)) : groups.map(mergeParts);

  found.forEach(({ parent, map, side, meshes }, i) => {
    parent.add(new Mesh(geometryOf(merged[i]), createMaterial(map, side)));
    for (const mesh of meshes) {
      mesh.material.dispose();
      parent.remove(mesh);
    }
  });
}

// 部品を、別のスレッドに渡せる形（mergeParts.js の説明のとおり）にする
function describe(mesh, colors, isVaried) {
  const { geometry, material } = mesh;
  const { position, normal, uv, color } = geometry.attributes;
  const { noNormals, gray } = geometry.userData; // 向きや色を受け取っていない部品（fetchTile.js）
  mesh.updateMatrix();
  return {
    position: numbersOf(position),
    normal: noNormals ? null : numbersOf(normal),
    uv: material.map ? numbersOf(uv) : null,
    color: gray === undefined && material.vertexColors && color ? numbersOf(color) : null,
    count: position.count,
    index: geometry.index?.array ?? null,
    matrix: mesh.matrix.elements,
    normalMatrix: new Matrix3().getNormalMatrix(mesh.matrix).elements,
    textured: Boolean(material.map),
    tint: material.map ? colors.photo : colors.plain,
    gray,
    varied: isVaried && !material.map,
  };
}

const numbersOf = ({ isInterleavedBufferAttribute, data, array, itemSize, offset, normalized }) => (isInterleavedBufferAttribute
  ? { array: data.array, stride: data.stride, offset, normalized }
  : { array, stride: itemSize, offset: 0, normalized });

// 元の配列は、まとめた後は使わないので、写さずに渡す（1 つの配列を、いくつかの部品が分け合っていることがある）
const sourcesOf = (groups) => [...new Set(groups.flatMap(({ parts }) => parts).flatMap(({ position, normal, uv, color, index }) => (
  [position?.array, normal?.array, uv?.array, color?.array, index].filter(Boolean).map(({ buffer }) => buffer))))];

function geometryOf({ position, normal, color, uv, index, bounds }) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 4, true));
  geometry.setAttribute('color', new BufferAttribute(color, 4, true));
  if (uv) geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.boundingBox = new Box3(new Vector3(...bounds.min), new Vector3(...bounds.max));
  geometry.boundingSphere = new Sphere(new Vector3(...bounds.center), bounds.radius);
  return geometry;
}

// 写真の無い面では写真を読まない。adjust は、写真を読んだ後の色の直し
export function skipPhotoOnPlain(shader, adjust = '') {
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
    #ifdef USE_MAP
      if (vMapUv.x > ${NO_PHOTO / 2}.0) { // 三角形ごとに決まるので、写真を使う面だけで読んでよい（読むのは重い）
        diffuseColor *= texture2D(map, vMapUv);
        ${adjust}
      }
    #endif`);
}
