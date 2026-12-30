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
  const index = new Uint32Array(indices);

  const point = new Vector3(), facing = new Vector3(), turn = new Matrix3();
  let v = 0, i = 0;
  for (const mesh of parts) {
    const { geometry, material } = mesh;
    mesh.updateMatrix();
    turn.getNormalMatrix(mesh.matrix);
    const from = geometry.attributes;
    const { count } = from.position;
    if (geometry.userData.noNormals) from.normal = faceNormals(from.position, geometry.index);
    const tint = material.map ? photoColor : plainColor;
    const { gray } = geometry.userData; // 色を 1 点分だけ受け取った部品（fetchTile.js）
    const vertexColor = gray === undefined && material.vertexColors && from.color;
    const tone = gray ?? 1;
    for (let k = 0; k < count; k++) {
      // データによって並べ方や数の形式が違うので、配列をそのまま写さず 1 点ずつ読む
      point.fromBufferAttribute(from.position, k).applyMatrix4(mesh.matrix).toArray(position, (v + k) * 3);
      facing.fromBufferAttribute(from.normal, k).applyMatrix3(turn).normalize().multiplyScalar(127);
      const n = (v + k) * 4;
      facing.toArray(normal, n);
      color[n] = tint.r * (vertexColor ? vertexColor.getX(k) : tone) * 65535;
      color[n + 1] = tint.g * (vertexColor ? vertexColor.getY(k) : tone) * 65535;
      color[n + 2] = tint.b * (vertexColor ? vertexColor.getZ(k) : tone) * 65535;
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

  const kept = shareCorners([position, normal, color, uv], index, vertices);
  const merged = new BufferGeometry();
  // slice は、使わなくなった後ろの部分を手放すため
  merged.setAttribute('position', new BufferAttribute(position.slice(0, kept * 3), 3));
  merged.setAttribute('normal', new BufferAttribute(normal.slice(0, kept * 4), 4, true));
  merged.setAttribute('color', new BufferAttribute(color.slice(0, kept * 4), 4, true));
  if (uv) merged.setAttribute('uv', new BufferAttribute(uv.slice(0, kept * 2), 2));
  merged.setIndex(new BufferAttribute(kept > 65535 ? index : new Uint16Array(index), 1));
  return merged;
}

// 面の向きを受け取っていない部品（fetchTile.js）で、三角形の 3 点の位置から向きを求める
function faceNormals(position, index) {
  const normal = new Float32Array(position.count * 3);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    a.fromBufferAttribute(position, corners[0]);
    b.fromBufferAttribute(position, corners[1]).sub(a);
    c.fromBufferAttribute(position, corners[2]).sub(a);
    b.cross(c).normalize();
    for (const corner of corners) b.toArray(normal, corner * 3);
  }
  return new BufferAttribute(normal, 3);
}

// 元のデータは、隣り合う三角形が角の点を共有せず、同じ点を何度も持っている。
// 位置・向き・色・写真の座標がすべて同じ点を 1 つにして、点の計算とメモリを減らす（見た目は変わらない）。
// 配列は前に詰めて書き換える。戻り値は、残った点の数
function shareCorners([position, normal, color, uv], index, vertices) {
  const p = new Uint32Array(position.buffer), n = new Uint32Array(normal.buffer), c = new Uint32Array(color.buffer);
  const t = uv ? new Uint32Array(uv.buffer) : new Uint32Array(vertices * 2);
  const mask = 2 ** Math.ceil(Math.log2(Math.max(vertices, 1) * 2)) - 1;
  const table = new Int32Array(mask + 1).fill(-1); // 残した点の番号
  const renamed = new Uint32Array(vertices);
  let kept = 0;
  for (let v = 0; v < vertices; v++) {
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2], facing = n[v];
    const c0 = c[v * 2], c1 = c[v * 2 + 1], t0 = t[v * 2], t1 = t[v * 2 + 1];
    let hash = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b) ^ Math.imul(z, 0xc2b2ae35)
      ^ Math.imul(facing, 0x27d4eb2f) ^ Math.imul(t0, 0x165667b1) ^ Math.imul(t1, 0xd3a2646d);
    hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
    let slot = (hash ^ (hash >>> 13)) & mask;
    let same = table[slot];
    while (same >= 0 && !(p[same * 3] === x && p[same * 3 + 1] === y && p[same * 3 + 2] === z && n[same] === facing
      && c[same * 2] === c0 && c[same * 2 + 1] === c1 && t[same * 2] === t0 && t[same * 2 + 1] === t1)) {
      slot = (slot + 1) & mask;
      same = table[slot];
    }
    if (same < 0) {
      same = table[slot] = kept++;
      p[same * 3] = x; p[same * 3 + 1] = y; p[same * 3 + 2] = z;
      n[same] = facing;
      c[same * 2] = c0; c[same * 2 + 1] = c1;
      t[same * 2] = t0; t[same * 2 + 1] = t1;
    }
    renamed[v] = same;
  }
  for (let i = 0; i < index.length; i++) index[i] = renamed[index[i]];
  return kept;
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
