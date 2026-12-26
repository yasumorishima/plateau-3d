import { BufferAttribute, BufferGeometry, Color, Matrix3, Mesh, Vector3 } from 'three';

// 1 つのタイルは、写真つきの部品と、色だけの部品に分かれている（東京は 1 タイルに 3〜4 個）。
// 同じ写真を使う部品と、色だけの部品を 1 つにまとめて、描画の呼び出しを減らす。
// 色だけの面は、写真の座標（uv）を下の値にして見分ける。
const NO_PHOTO = -100;

export function mergeTile(model, { photoColor, plainColor, createMaterial }) {
  const parents = new Map();
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    if (!parents.has(mesh.parent)) parents.set(mesh.parent, []);
    parents.get(mesh.parent).push(mesh);
  });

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

    for (const [map, parts] of groups) {
      const merged = new Mesh(mergeParts(parts, map, new Color(photoColor), new Color(plainColor)), createMaterial(map, parts[0].material.side));
      parent.add(merged);
    }
    for (const mesh of meshes) {
      mesh.material.dispose();
      parent.remove(mesh);
    }
  }
}

function mergeParts(parts, map, photoColor, plainColor) {
  let vertices = 0, indices = 0;
  for (const { geometry: { attributes, index } } of parts) {
    vertices += attributes.position.count;
    indices += index ? index.count : attributes.position.count;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Int8Array(vertices * 4);
  const color = new Uint16Array(vertices * 4);
  const uv = map && new Float32Array(vertices * 2);
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);

  const point = new Vector3(), facing = new Vector3(), turn = new Matrix3();
  let v = 0, i = 0;
  for (const mesh of parts) {
    const { geometry, material } = mesh;
    mesh.updateMatrix();
    turn.getNormalMatrix(mesh.matrix);
    const from = geometry.attributes;
    const { count } = from.position;
    const tint = material.map ? photoColor : plainColor;
    const vertexColor = material.vertexColors && from.color;
    for (let k = 0; k < count; k++) {
      // データによって並べ方や数の形式が違うので、配列をそのまま写さず 1 点ずつ読む
      point.fromBufferAttribute(from.position, k).applyMatrix4(mesh.matrix).toArray(position, (v + k) * 3);
      facing.fromBufferAttribute(from.normal, k).applyMatrix3(turn).normalize().multiplyScalar(127);
      const n = (v + k) * 4;
      facing.toArray(normal, n);
      color[n] = tint.r * (vertexColor ? vertexColor.getX(k) : 1) * 65535;
      color[n + 1] = tint.g * (vertexColor ? vertexColor.getY(k) : 1) * 65535;
      color[n + 2] = tint.b * (vertexColor ? vertexColor.getZ(k) : 1) * 65535;
      if (uv) {
        uv[(v + k) * 2] = material.map ? from.uv.getX(k) : NO_PHOTO;
        uv[(v + k) * 2 + 1] = material.map ? from.uv.getY(k) : NO_PHOTO;
      }
    }
    const total = geometry.index ? geometry.index.count : count;
    for (let k = 0; k < total; k++) index[i + k] = v + (geometry.index ? geometry.index.getX(k) : k);
    v += count;
    i += total;
  }

  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(position, 3));
  merged.setAttribute('normal', new BufferAttribute(normal, 4, true));
  merged.setAttribute('color', new BufferAttribute(color, 4, true));
  if (uv) merged.setAttribute('uv', new BufferAttribute(uv, 2));
  merged.setIndex(new BufferAttribute(index, 1));
  return merged;
}

// 写真の無い面では写真を読まない。adjust は、写真を読んだ後の色の直し
export function skipPhotoOnPlain(shader, adjust = '') {
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
    #ifdef USE_MAP
      vec4 photo = texture2D(map, vMapUv);
      if (vMapUv.x > ${NO_PHOTO / 2}.0) {
        diffuseColor *= photo;
        ${adjust}
      }
    #endif`);
}
