// 歩く街の地面と、重ねる水。道はアスファルト、そのほかは航空写真（地理院タイル）
import { Box3, Group, Sphere, Vector3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, LinearFilter, InstancedMesh, LinearMipmapLinearFilter, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, RedFormat, SRGBColorSpace, Vector4 } from 'three';
import { BLOCKED, KIND } from './kinds.js';
import { WALL_COLORS } from './wallColors.js';
import { describeLand, LEVELS, WATER } from './land.js';
import { REACH_COLORS } from './reach.js';
import { createNoise, passPlace, SURFACE_GLSL, WATER_GLSL } from './surface.js';

const GRID = 4; // m。地面と水の網の目
const UNDER_ROAD = 0.25; // m。細かい道路の形を上に重ねる所は、これだけ下げておく
const PHOTO_ZOOM = 18;
const PHOTO_URL = 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto';

// GRID m ごとの点の網。heightOf(マスの番号) が null の点を含む四角は作らない
function buildMesh(town, heightOf, extra) {
  const columns = Math.ceil(town.width / GRID) + 1, rows = Math.ceil(town.height / GRID) + 1;
  const position = new Float32Array(columns * rows * 3);
  const values = extra && new Float32Array(columns * rows);
  const missing = new Uint8Array(columns * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const column = Math.min(i * GRID, town.width - 1), row = Math.min(j * GRID, town.height - 1);
      const cell = row * town.width + column, k = j * columns + i;
      const y = heightOf(cell);
      missing[k] = y === null ? 1 : 0;
      position.set([town.left + column + 0.5, y ?? 0, town.top + row + 0.5], k * 3);
      if (extra) values[k] = extra(cell);
    }
  }
  const index = [];
  for (let j = 0; j + 1 < rows; j++) {
    for (let i = 0; i + 1 < columns; i++) {
      const a = j * columns + i, b = a + 1, c = a + columns, d = c + 1;
      if (missing[a] + missing[b] + missing[c] + missing[d]) continue;
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  if (extra) geometry.setAttribute('depth', new BufferAttribute(values, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// 1 枚の網を PIECE m 四方に分ける。画面に入らない所を、描かずに済ませるため。点は共有する
const PIECE = 144; // m
export function splitMesh(mesh, town, { sink = 0, size = PIECE } = {}) {
  const { geometry, material } = mesh, { array } = geometry.attributes.position, index = geometry.index.array;
  const across = Math.ceil(town.width / size) + 1, pieces = new Map(), group = new Group();
  for (let i = 0; i < index.length; i += 3) {
    // 四角の左上の角で分ける（1 つの四角の 2 枚が、別々の所に入らないように）
    const least = (axis) => Math.min(array[index[i] * 3 + axis], array[index[i + 1] * 3 + axis], array[index[i + 2] * 3 + axis]);
    const key = Math.floor((least(2) - town.top) / size) * across + Math.floor((least(0) - town.left) / size);
    if (!pieces.has(key)) pieces.set(key, []);
    pieces.get(key).push(index[i], index[i + 1], index[i + 2]);
  }
  for (const [key, list] of pieces) {
    const part = new BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute);
    part.setIndex(list);
    const box = new Box3(), point = new Vector3();
    for (const i of list) box.expandByPoint(point.fromArray(array, i * 3));
    box.min.y -= sink; // 頂点を動かす分
    part.boundingBox = box;
    part.boundingSphere = box.getBoundingSphere(new Sphere());
    const piece = new Mesh(part, material);
    piece.receiveShadow = mesh.receiveShadow;
    piece.renderOrder = mesh.renderOrder;
    piece.userData.key = key;
    group.add(piece);
  }
  group.visible = mesh.visible;
  return group;
}

// 遠くの地面を粗くする。高さのずれが ROUGH m までの 2×2 か 4×4 の四角を 1 つにまとめる。
// 分けた所（PIECE）の境目の点と、となりの細かい四角の点は残すので、すき間はできない
const ROUGH = 0.25, ROUGH_FROM = 200; // m
function addRough(group, town) {
  const columns = Math.ceil(town.width / GRID) + 1, rows = Math.ceil(town.height / GRID) + 1, side = PIECE / GRID, across = Math.ceil(town.width / PIECE) + 1;
  const { position } = group.children[0].geometry.attributes, heightAt = (i, j) => position.array[(j * columns + i) * 3 + 1];
  const isUsed = new Uint8Array(columns * rows), blocks = [], lists = new Map(), pairs = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) if (!(i % side && j % side)) isUsed[j * columns + i] = 1;
  const isEven = (i, j, size) => {
    if (i + size >= columns || j + size >= rows) return false;
    const a = heightAt(i, j), b = heightAt(i + size, j), c = heightAt(i, j + size), d = heightAt(i + size, j + size);
    for (let y = 0; y <= size; y++) {
      for (let x = 0; x <= size; x++) {
        const u = x / size, v = y / size;
        if (Math.abs((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v - heightAt(i + x, j + y)) > ROUGH) return false;
      }
    }
    return true;
  };
  const divide = (i, j, size) => {
    if (i + 1 >= columns || j + 1 >= rows) return;
    if (size > 1 && !isEven(i, j, size)) {
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) divide(i + x * size / 2, j + y * size / 2, size / 2);
      return;
    }
    blocks.push([i, j, size]);
    for (const [x, y] of [[0, 0], [size, 0], [0, size], [size, size]]) isUsed[(j + y) * columns + i + x] = 1;
  };
  for (let j = 0; j < rows; j += 4) for (let i = 0; i < columns; i += 4) divide(i, j, 4);
  for (const [i, j, size] of blocks) {
    const key = Math.floor(j / side) * across + Math.floor(i / side), at = (x, y) => (j + y) * columns + i + x, ring = [];
    if (!lists.has(key)) lists.set(key, []);
    for (let n = 0; n < size; n++) ring.push(at(0, n));
    for (let n = 0; n < size; n++) ring.push(at(n, size));
    for (let n = 0; n < size; n++) ring.push(at(size, size - n));
    for (let n = 0; n < size; n++) ring.push(at(size - n, 0));
    const edge = ring.filter((k) => isUsed[k]);
    if (edge.length === 4) lists.get(key).push(edge[0], edge[1], edge[3], edge[3], edge[1], edge[2]);
    else edge.forEach((k, n) => lists.get(key).push(at(size / 2, size / 2), k, edge[(n + 1) % edge.length]));
  }
  for (const piece of group.children) {
    const near = piece.geometry, far = new BufferGeometry();
    for (const [name, attribute] of Object.entries(near.attributes)) far.setAttribute(name, attribute);
    far.setIndex(lists.get(piece.userData.key));
    far.boundingBox = near.boundingBox;
    far.boundingSphere = near.boundingSphere;
    pairs.push({ piece, near, far });
  }
  return ({ x, y, z }) => {
    for (const { piece, near, far } of pairs) {
      const { min, max } = near.boundingBox, away = Math.hypot(Math.max(min.x - x, x - max.x, 0), Math.max(min.y - y, y - max.y, 0), Math.max(min.z - z, z - max.z, 0));
      piece.geometry = away > ROUGH_FROM ? far : near;
    }
  };
}

// 街灯が照らす明るさの絵（1 マス 1 m）
export function createLampMap(town, lamps) {
  const light = new Uint8Array(town.width * town.height);
  const REACH = 13;
  for (const [x, z, height] of lamps) {
    if (height < 2.5) continue;
    const column = Math.floor(x - town.left), row = Math.floor(z - town.top);
    for (let j = -REACH; j <= REACH; j++) {
      for (let i = -REACH; i <= REACH; i++) {
        const cx = column + i, cy = row + j;
        if (cx < 0 || cy < 0 || cx >= town.width || cy >= town.height) continue;
        const near = Math.max(0, 1 - Math.hypot(i, j) / REACH);
        const k = cy * town.width + cx;
        light[k] = Math.min(255, light[k] + 210 * near * near);
      }
    }
  }
  const texture = new DataTexture(light, town.width, town.height, RedFormat);
  Object.assign(texture, { magFilter: LinearFilter, minFilter: LinearFilter, unpackAlignment: 1, needsUpdate: true });
  return texture;
}
export const townBox = (town) => new Vector4(town.left, town.top, town.width, town.height);

// 範囲の航空写真を 1 枚にまとめる。届いた所から順に出す。戻り値の matrix は、場所から写真の座標への変換 [x の倍率, x のずれ, z の倍率, z のずれ]
export function createPhoto(bounds, toLocal, { zoom, anisotropy, colorSpace = SRGBColorSpace, onError }) {
  const n = 2 ** zoom;
  const xOf = (lon) => (lon + 180) / 360 * n;
  const yOf = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n;
  const left = Math.floor(xOf(bounds.west)), right = Math.floor(xOf(bounds.east));
  const top = Math.floor(yOf(bounds.north)), bottom = Math.floor(yOf(bounds.south));
  const canvas = document.createElement('canvas');
  canvas.width = (right - left + 1) * 256;
  canvas.height = (bottom - top + 1) * 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#8b8a84';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const map = new CanvasTexture(canvas);
  Object.assign(map, { colorSpace, anisotropy, flipY: false, minFilter: LinearMipmapLinearFilter });

  const a = toLocal(bounds.west, bounds.north, 0).clone(), b = toLocal(bounds.east, bounds.south, 0).clone();
  const wide = right - left + 1, tall = bottom - top + 1;
  const ua = (xOf(bounds.west) - left) / wide, ub = (xOf(bounds.east) - left) / wide;
  const va = (yOf(bounds.north) - top) / tall, vb = (yOf(bounds.south) - top) / tall;
  const scaleU = (ub - ua) / (b.x - a.x), scaleV = (vb - va) / (b.z - a.z);

  const jobs = [];
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      jobs.push(fetch(`${PHOTO_URL}/${zoom}/${x}/${y}.jpg`).then(async (response) => {
        if (!response.ok) throw new Error(`航空写真 ${response.status}`);
        context.drawImage(await createImageBitmap(await response.blob()), (x - left) * 256, (y - top) * 256);
      }).catch((error) => { console.warn(error); onError(); }));
    }
  }
  const ready = Promise.all(jobs).then(() => { map.needsUpdate = true; });
  return { map, ready, matrix: new Vector4(scaleU, ua - a.x * scaleU, scaleV, va - a.z * scaleV) };
}

// どのマスも、いちばん近い inside でないマスまでのおよその距離（m）
function distanceFrom(town, inside) {
  const { width, height } = town;
  const far = new Float32Array(width * height);
  for (let i = 0; i < far.length; i++) far[i] = inside(i) ? 1e6 : 0;
  const pass = (from, to, step, around) => {
    for (let i = from; i !== to; i += step) for (const [move, cost] of around) far[i] = Math.min(far[i], (far[i + move] ?? 0) + cost);
  };
  const D = Math.SQRT2;
  pass(0, far.length, 1, [[-1, 1], [-width, 1], [-width - 1, D], [-width + 1, D]]);
  pass(far.length - 1, -1, -1, [[1, 1], [width, 1], [width + 1, D], [width - 1, D]]);
  return far;
}

// 細かい形のデータが無い広い道の、両はじを歩道の色にする（歩道の幅は、計算で決めた飾り）
const WALK_WIDTH = 3; // m
function sidewalksOf(town) {
  const isStreet = (i) => (town.kinds[i] & ~BLOCKED) === KIND.street;
  const edge = distanceFrom(town, isStreet);
  const middle = distanceFrom(town, (i) => edge[i] < 6.5); // 幅 13 m 以上の道の真ん中まで
  return (i) => isStreet(i) && edge[i] <= WALK_WIDTH && middle[i] < 8;
}

// 広い道の中央の破線（飾り）。細かい道路のある所では、実物の線を使う
const LINE_CELL = 150, LINE_FAR = 220; // m。まとめて描く四角の大きさ／細くて見えなくなるので、これより遠くは描かない
export function createCenterLines(town, roads) {
  const spots = [];
  for (const { wide, line } of roads) {
    if (!wide) continue;
    let rest = 0;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [x, z, nx, nz] = line.slice(i, i + 4), length = Math.hypot(nx - x, nz - z);
      for (; rest < length; rest += 10) {
        const px = x + (nx - x) * rest / length, pz = z + (nz - z) * rest / length;
        if ((town.kinds[town.cellAt(px, pz)] & ~BLOCKED) === KIND.street) spots.push([px, pz, Math.atan2(nx - x, nz - z)]);
      }
      rest -= length;
    }
  }
  const geometry = new PlaneGeometry(0.15, 5).rotateX(-Math.PI / 2), material = new MeshLambertMaterial({ color: '#c9c9c4', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const matrix = new Matrix4(), cells = new Map(), group = new Group();
  for (const spot of spots) {
    const key = `${Math.floor(spot[0] / LINE_CELL)}/${Math.floor(spot[1] / LINE_CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(spot);
  }
  for (const members of cells.values()) {
    const mesh = new InstancedMesh(geometry, material, members.length);
    members.forEach(([x, z, angle], i) => mesh.setMatrixAt(i, matrix.makeRotationY(angle).setPosition(x, town.heightAt(x, z) + 0.05, z)));
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    group.add(mesh);
  }
  return {
    group,
    update(eye) { for (const mesh of group.children) mesh.visible = eye.distanceTo(mesh.boundingSphere.center) - mesh.boundingSphere.radius < LINE_FAR; },
  };
}

export function createGround(town, { bounds, toLocal, uniforms, anisotropy, onError }) {
  // 種類の濃さの絵。R：車の道、G：歩道や人の通る道、B：水面、A：植え込み
  const pixels = new Uint8Array(town.width * town.height * 4);
  const channel = { [KIND.road]: 0, [KIND.street]: 0, [KIND.motorway]: 0, [KIND.sidewalk]: 1, [KIND.water]: 2, [KIND.planting]: 3 };
  const isSidewalk = sidewalksOf(town);
  town.kinds.forEach((kind, i) => { const c = channel[kind & ~BLOCKED]; if (c !== undefined) pixels[i * 4 + (isSidewalk(i) ? 1 : c)] = 255; });
  const kindMap = new DataTexture(pixels, town.width, town.height);
  Object.assign(kindMap, { magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy, needsUpdate: true });
  const photo = createPhoto(bounds, toLocal, { zoom: PHOTO_ZOOM, anisotropy, onError });

  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { kindMap: { value: kindMap }, photoMap: { value: photo.map }, photoPlace: { value: photo.matrix } });
    passPlace(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${SURFACE_GLSL}
        ${WATER_GLSL}
        uniform sampler2D kindMap;
        uniform sampler2D photoMap;
        uniform vec4 photoPlace;
        vec4 kinds;`)
      .replace('#include <color_fragment>', /* glsl */`
        vec2 p = vPlace.xz;
        float away = distance(vPlace, cameraPosition);
        bool isFar = away > 60.0; // 遠くでは、細かい模様は平均の明るさにならされて見えない。計算を省く
        // 1 m のマスの階段が目立たないよう、まわりとならしてから境目を決める。まわり 4 m ほどが同じ種類の所と、遠くでは 1 回だけ読む
        vec2 spot = (p - townBox.xy) / townBox.zw;
        kinds = textureLod(kindMap, spot, 2.0);
        vec4 mixed = kinds * (1.0 - kinds);
        if (max(max(mixed.r, mixed.g), max(mixed.b, mixed.a)) > 0.004) {
          if (away > 120.0) kinds = texture2D(kindMap, spot);
          else {
            kinds = vec4(0.0);
            for (int i = 0; i < 4; i++) {
              vec2 step_ = vec2(i < 2 ? 0.9 : -0.9, i % 2 == 0 ? 0.9 : -0.9);
              kinds += 0.25 * texture2D(kindMap, (p + step_ - townBox.xy) / townBox.zw);
            }
          }
        }
        kinds = smoothstep(0.44, 0.56, kinds);
        float rest = 1.0 - max(max(kinds.r, kinds.g), max(kinds.b, kinds.a));
        diffuseColor.rgb = vec3(0.0);
        if (rest < 1.0) { // 要る質感だけを計算する
          if (kinds.r > 0.0) diffuseColor.rgb = isFar ? farAsphalt(p) : asphalt(p);
          if (kinds.g > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, isFar ? farPaving(p) : paving(p), kinds.r > 0.0 ? kinds.g : 1.0);
          if (kinds.b > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3), kinds.b); // 水が受ける光を測るための色
          if (kinds.a > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, grass(p), kinds.a);
        }
        if (rest > 0.0) {
          // 航空写真は 1 画素が約 50 cm なので、近くでは細かい模様を足す
          vec3 land = pow(texture2D(photoMap, p * photoPlace.xz + photoPlace.yw).rgb, vec3(0.85));
          if (!isFar) land *= 0.79 + 0.28 * fine(p, 22.0) + 0.14 * fine(p, 5.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, land, rest);
        }`)
      .replace('#include <opaque_fragment>', /* glsl */`
        outgoingLight += diffuseColor.rgb * lampLight(vPlace.xz);
        if (kinds.b > 0.0) outgoingLight = mix(outgoingLight, waterLook(vPlace, 9.0, reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.01))).rgb, kinds.b);
        outgoingLight = withReach(outgoingLight, vPlace.xz);
        #include <opaque_fragment>`);
  };
  const hasFineRoad = (kind) => [KIND.road, KIND.sidewalk, KIND.planting].includes(kind & ~BLOCKED);
  const mesh = new Mesh(buildMesh(town, (cell) => town.heights[cell] - (hasFineRoad(town.kinds[cell]) ? UNDER_ROAD : 0)), material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1; // 建物に隠れる所を描かずに済むように、後で描く
  const group = splitMesh(mesh, town);
  return { mesh: group, update: addRough(group, town), ready: photo.ready };
}

// 想定される水。rise を 0〜1 に変えると、地面から想定の高さまで上がる
export function createFlood(town, index, shared) {
  const deepest = (cell) => { // 網の目より細かい低い所も、水がとぎれないようにまわりの深さを使う
    let most = 0;
    for (const step of [0, 2, -2, 2 * town.width, -2 * town.width]) most = Math.max(most, town.depths[(cell + step) * 3 + index] ?? 0);
    return most / 25;
  };
  const rise = { value: 0 };
  const material = new MeshLambertMaterial({ transparent: true, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { rise });
    passPlace(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float depth;\nuniform float rise;\nvarying float vDepth;')
      // 水の来ない所では地面の下にもぐらせる
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vDepth = depth * rise;
        transformed.y += depth > 0.0 ? depth * (rise - 1.0) - 0.3 * (1.0 - rise) : 0.0;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}\n${WATER_GLSL}\nvarying float vDepth;`)
      .replace('#include <opaque_fragment>', /* glsl */`
        vec4 flood = waterLook(vPlace, vDepth, reflectedLight.indirectDiffuse + reflectedLight.directDiffuse + lampLight(vPlace.xz));
        outgoingLight = flood.rgb;
        diffuseColor.a = flood.a * (reachPower > 0.0 ? 0.6 : 1.0); // 範囲を見るときは、下の街も読めるように薄くする
        outgoingLight = withReach(outgoingLight, vPlace.xz);
        #include <opaque_fragment>`);
  };
  const mesh = new Mesh(buildMesh(town, (cell) => {
    const depth = deepest(cell);
    return town.heights[cell] + (depth || -0.6);
  }, deepest), material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  mesh.visible = false;
  return { mesh: splitMesh(mesh, town, { sink: 12 }), rise };
}

// 地面に薄く重ねる色。show('land') で液状化の傾向、show('wall') で建物に近い所、show(null) で消す
export function createTint(town, opacity) {
  const count = town.width * town.height;
  const rgb = (color) => { const value = parseInt(color.slice(1), 16); return [value >> 16, value >> 8 & 255, value & 255]; };
  const isWater = (i) => (town.kinds[i] & ~BLOCKED) === KIND.water;
  // colorAt は、マスの番号から [赤, 緑, 青] を答える。null なら塗らない
  function paint(colorAt) {
    const pixels = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const color = isWater(i) ? null : colorAt(i);
      if (color) { pixels.set(color, i * 4); pixels[i * 4 + 3] = 255; }
    }
    const map = new DataTexture(pixels, town.width, town.height);
    return Object.assign(map, { colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearFilter, needsUpdate: true });
  }
  const levels = LEVELS.map(({ color }) => rgb(color)), known = new Map();
  const near = rgb(WALL_COLORS.near), away = rgb(WALL_COLORS.away);
  const colors = {
    land(i) {
      const natural = town.lands[i * 3], made = town.lands[i * 3 + 1], key = natural * 256 + made;
      if (!key || (natural === WATER && !made)) return null;
      if (!known.has(key)) known.set(key, levels[describeLand(natural, made)?.level ?? 0]);
      return known.get(key);
    },
    wall: (i) => (town.nearWall[i] ? near : away),
  };
  const maps = {}; // 初めて見せるときに作る
  let mesh = null;
  const group = new Group();
  function build(map) {
    const geometry = buildMesh(town, (cell) => town.heights[cell] + 0.06);
    const { position } = geometry.attributes, uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) uv.set([(position.getX(i) - town.left) / town.width, (position.getZ(i) - town.top) / town.height], i * 2);
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    mesh = new Mesh(geometry, new MeshLambertMaterial({ map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }));
    mesh.renderOrder = 2;
    group.add(mesh);
  }
  return {
    group,
    show(name) {
      group.visible = Boolean(name);
      if (!name) return;
      maps[name] ??= paint(colors[name]);
      if (!mesh) build(maps[name]);
      mesh.material.map = maps[name];
    },
    setOpacity(value) { opacity = value; if (mesh) mesh.material.opacity = value; },
  };
}

export const createSurfaceUniforms = () => ({
  overPhoto: { value: null }, overPlace: { value: new Vector4() }, overPower: { value: 0 }, // 屋根に使う航空写真と、その置き方。読めたら overPower を 1 にする（outside.js）
  noiseMap: { value: createNoise() }, night: { value: 0 }, time: { value: 0 }, lampMap: { value: null }, reachMap: { value: null }, reachPower: { value: 0 }, reachColors: { value: REACH_COLORS.map((color) => new Color(color)) }, townBox: { value: new Vector4() },
  waterBody: { value: new Color('#5d6350') }, // 街にあふれた水は、泥でにごっている
});
