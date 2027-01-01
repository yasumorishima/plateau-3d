// タイルの部品を 1 つにまとめる計算。別のスレッド（mergeWorker.js）でも動くよう、three.js を使わない。

// 色だけの面は、写真の座標（uv）を下の値にして見分ける
export const NO_PHOTO = -100;

// 1 つのまとまり（hasPhoto：写真を使うか、parts：部品）から、まとめた形の配列を作る。部品は次のもの。
// - position・normal・uv・color：点ごとの数字 { array, stride, offset, normalized }（normal・uv・color は無いことがある）
// - count：点の数、index：三角形の点の番号の配列（無ければ、点の順のまま）
// - matrix・normalMatrix：部品の置き方（three.js の Matrix4・Matrix3 の中身）
// - textured：写真を使う部品か、tint：掛ける色 [r, g, b]、gray：全部の点が同じ灰色なら、その明るさ
// - varied：建物ごとに違う数（0 より大きく 1 まで）を、色の 4 つ目に入れるか
export function mergeParts({ hasPhoto, parts }) {
  let vertices = 0, indices = 0;
  for (const { count, index } of parts) {
    vertices += count;
    indices += index ? index.length : count;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Int8Array(vertices * 4);
  const color = new Uint16Array(vertices * 4);
  const uv = hasPhoto ? new Float32Array(vertices * 2) : null;
  const index = new Uint32Array(indices);

  let v = 0, i = 0;
  for (const part of parts) {
    const { count, matrix: m, normalMatrix: t, tint, textured } = part;
    // データによって並べ方や数の形式が違うので、配列をそのまま写さず 1 点ずつ読む
    const at = reader(part.position), colorAt = part.color && reader(part.color), uvAt = textured && reader(part.uv);
    const facing = part.normal ? reader(part.normal) : reader(faceNormals(at, count, part.index));
    const tone = part.gray ?? 1, marks = part.varied && markBuildings(at, count, part.index);
    for (let k = 0; k < count; k++) {
      const x = at(k, 0), y = at(k, 1), z = at(k, 2);
      const p = (v + k) * 3, n = (v + k) * 4;
      position[p] = m[0] * x + m[4] * y + m[8] * z + m[12];
      position[p + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      position[p + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      const a = facing(k, 0), b = facing(k, 1), c = facing(k, 2);
      const nx = t[0] * a + t[3] * b + t[6] * c, ny = t[1] * a + t[4] * b + t[7] * c, nz = t[2] * a + t[5] * b + t[8] * c;
      const scale = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      normal[n] = nx * scale;
      normal[n + 1] = ny * scale;
      normal[n + 2] = nz * scale;
      color[n] = tint[0] * (colorAt ? colorAt(k, 0) : tone) * 65535;
      color[n + 1] = tint[1] * (colorAt ? colorAt(k, 1) : tone) * 65535;
      color[n + 2] = tint[2] * (colorAt ? colorAt(k, 2) : tone) * 65535;
      if (marks) color[n + 3] = marks[k];
      if (uv) {
        uv[(v + k) * 2] = uvAt ? uvAt(k, 0) : NO_PHOTO;
        uv[(v + k) * 2 + 1] = uvAt ? uvAt(k, 1) : NO_PHOTO;
      }
    }
    const total = part.index ? part.index.length : count;
    for (let k = 0; k < total; k++) index[i + k] = v + (part.index ? part.index[k] : k);
    v += count;
    i += total;
  }

  const kept = shareCorners([position, normal, color, uv], index, vertices);
  // slice は、使わなくなった後ろの部分を手放すため
  return {
    position: position.slice(0, kept * 3),
    normal: normal.slice(0, kept * 4),
    color: color.slice(0, kept * 4),
    uv: uv && uv.slice(0, kept * 2),
    index: kept > 65535 ? index : new Uint16Array(index),
    bounds: boundsOf(position, kept),
  };
}

export const buffersOf = (merged) => merged.flatMap(({ position, normal, color, uv, index }) => (
  [position, normal, color, uv, index].filter(Boolean).map(({ buffer }) => buffer)));

// 点ごとに、つながった三角形のまとまり（おおよそ建物 1 つ）で同じになる数 1〜65535 を返す
const GRID = 0.05, HALF = 2 ** 16; // m。これより近い点は同じ点とみる／1 つの向きのマスの数の半分
function markBuildings(at, count, index) {
  const parent = new Uint32Array(count), corners = new Map(), marks = new Uint16Array(count);
  const rootOf = (k) => { while (parent[k] !== k) k = parent[k] = parent[parent[k]]; return k; };
  const origin = [0, 1, 2].map((c) => (count ? at(0, c) : 0));
  for (let k = 0; k < count; k++) {
    let key = 0;
    for (let c = 0; c < 3; c++) key = key * HALF * 2 + Math.min(Math.max(Math.round((at(k, c) - origin[c]) / GRID) + HALF, 0), HALF * 2 - 1);
    const first = corners.get(key);
    parent[k] = first ?? k;
    if (first === undefined) corners.set(key, k);
  }
  const total = index ? index.length : count, cornerAt = (i) => (index ? index[i] : i);
  for (let i = 0; i < total; i += 3) {
    const root = rootOf(cornerAt(i));
    parent[rootOf(cornerAt(i + 1))] = root;
    parent[rootOf(cornerAt(i + 2))] = root;
  }
  // 読む順が変わっても同じ色になるよう、まとまりのいちばん端の点の場所から決める
  const edge = new Map();
  for (let k = 0; k < count; k++) {
    const root = rootOf(k), reach = at(k, 0) + at(k, 1) * 1.37 + at(k, 2) * 0.71;
    if (!(edge.get(root) >= reach)) edge.set(root, reach);
  }
  for (const [root, reach] of edge) edge.set(root, 1 + (Math.imul(Math.round(reach * 4), 0x9e3779b1) >>> 16) % 65535);
  for (let k = 0; k < count; k++) marks[k] = edge.get(rootOf(k));
  return marks;
}

// k 番目の点の、c 番目の数字を読む関数を返す。整数で入っている数字は 0〜1（符号つきなら -1〜1）に直す
function reader({ array, stride, offset, normalized }) {
  if (!normalized) return (k, c) => array[k * stride + offset + c];
  const largest = { 1: 127, 2: 32767, 4: 2147483647 }[array.BYTES_PER_ELEMENT];
  const signed = /^Int/.test(array.constructor.name);
  return signed
    ? (k, c) => Math.max(array[k * stride + offset + c] / largest, -1)
    : (k, c) => array[k * stride + offset + c] / (largest * 2 + 1);
}

// 面の向きを受け取っていない部品（fetchTile.js）で、三角形の 3 点の位置から向きを求める
function faceNormals(at, count, index) {
  const array = new Float32Array(count * 3);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    const x = at(a, 0), y = at(a, 1), z = at(a, 2);
    const bx = at(b, 0) - x, by = at(b, 1) - y, bz = at(b, 2) - z;
    const cx = at(c, 0) - x, cy = at(c, 1) - y, cz = at(c, 2) - z;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    for (const corner of [a, b, c]) {
      array[corner * 3] = nx / length;
      array[corner * 3 + 1] = ny / length;
      array[corner * 3 + 2] = nz / length;
    }
  }
  return { array, stride: 3, offset: 0 };
}

// 点を囲む箱と球（球は、箱の中心から求める。three.js と同じ求め方）。画面のスレッドで求めずに済むように、一緒に返す
function boundsOf(position, count) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count * 3; i++) {
    const c = i % 3;
    if (position[i] < min[c]) min[c] = position[i];
    if (position[i] > max[c]) max[c] = position[i];
  }
  const center = min.map((value, c) => (value + max[c]) / 2);
  let far = 0;
  for (let i = 0; i < count * 3; i += 3) {
    far = Math.max(far, (position[i] - center[0]) ** 2 + (position[i + 1] - center[1]) ** 2 + (position[i + 2] - center[2]) ** 2);
  }
  return { min, max, center, radius: Math.sqrt(far) };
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
