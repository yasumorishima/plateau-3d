// 街の範囲の外の地面と海。空を飛ぶと外まで見えるので、外の建物が宙に浮いて見えないように敷く。
// 初めて飛び立つときか、範囲の端に近づいたときに読む。標高（10 m メッシュ）と航空写真は地理院タイル
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshLambertMaterial, NoColorSpace } from 'three';
import { decodePng } from '../png.js';
import { createPhoto, splitMesh } from './ground.js';
import { BLOCKED, KIND } from './kinds.js';
import { passPlace, SURFACE_GLSL, WATER_GLSL } from './surface.js';
import { createSkyline } from './skyline.js';
import { createFarTrees } from './trees.js';

const MARGIN = 1300; // m。範囲の外へ、ここまで敷く
const STEP = 25; // m。網の目
const PHOTO_ZOOM = 16; // 17 にすると PC で約 5% 重く、通信も 3.7 MB 増える
const DEM_ZOOM = 14;
const DEM_URL = 'https://cyberjapandata.gsi.go.jp/xyz/dem_png';
const SIZE = 256;

const lonToX = (lon) => (lon + 180) / 360 * 2 ** DEM_ZOOM;
const latToY = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** DEM_ZOOM;

// 標高を返す関数。海など、値の無い所は null
async function loadHeights({ west, east, north, south }, onError) {
  const tiles = new Map(), jobs = [];
  for (let y = Math.floor(latToY(north)); y <= Math.floor(latToY(south)); y++) {
    for (let x = Math.floor(lonToX(west)); x <= Math.floor(lonToX(east)); x++) {
      jobs.push(fetch(`${DEM_URL}/${DEM_ZOOM}/${x}/${y}.png`).then(async (response) => {
        if (response.status === 404) return; // 海だけの所
        if (!response.ok) throw new Error(`標高 ${response.status}`);
        tiles.set(`${x}/${y}`, await decodePng(await response.arrayBuffer()));
      }).catch((error) => { console.warn(error); onError(); }));
    }
  }
  await Promise.all(jobs);
  return (px, py) => {
    const x = Math.floor(px), y = Math.floor(py), tile = tiles.get(`${x}/${y}`);
    if (!tile) return null;
    const at = (Math.floor((py - y) * SIZE) * SIZE + Math.floor((px - x) * SIZE)) * tile.channels;
    const value = tile.data[at] * 65536 + tile.data[at + 1] * 256 + tile.data[at + 2];
    return value === 2 ** 23 ? null : (value < 2 ** 23 ? value : value - 2 ** 24) * 0.01;
  };
}

// 端の線が範囲の端と重なる、網の目の位置
function linesOf(from, size) {
  const inner = Math.round(size / STEP), outer = Math.round(MARGIN / STEP);
  return Array.from({ length: inner + outer * 2 + 1 }, (_, i) => from + (i < outer ? (i - outer) * STEP : i > outer + inner ? size + (i - outer - inner) * STEP : (i - outer) / inner * size));
}

export async function createOutside(town, { bounds, toLocal, uniforms, nightUniforms, treesUrl, skylineUrl, onError }) {
  const a = toLocal(bounds.west, bounds.north, 0).clone(), b = toLocal(bounds.east, bounds.south, 0).clone();
  const lonPerMeter = (bounds.east - bounds.west) / (b.x - a.x), latPerMeter = (bounds.south - bounds.north) / (b.z - a.z);
  const lonAt = (x) => bounds.west + (x - a.x) * lonPerMeter, latAt = (z) => bounds.north + (z - a.z) * latPerMeter;
  const right = town.left + town.width, bottom = town.top + town.height;
  const wide = { west: lonAt(town.left - MARGIN), east: lonAt(right + MARGIN), north: latAt(town.top - MARGIN), south: latAt(bottom + MARGIN) };
  const photo = createPhoto(wide, toLocal, { zoom: PHOTO_ZOOM, anisotropy: 2, colorSpace: NoColorSpace, onError }); // 色の変換は farPhoto でする
  const loadTrees = async () => (treesUrl ? new DataView(await (await fetch(treesUrl)).arrayBuffer()) : null);
  const [heightOf, , forest] = await Promise.all([loadHeights(wide, onError), photo.ready, loadTrees().catch((error) => { console.warn(error); return null; })]);

  // 海の高さは、範囲の中の水面にそろえる
  const levels = Array.from(town.heights.filter((_, i) => (town.kinds[i] & ~BLOCKED) === KIND.water)).sort((p, q) => p - q), seaLevel = levels[levels.length >> 1] ?? 0;
  const xs = linesOf(town.left, town.width), zs = linesOf(town.top, town.height), position = [], sea = [], index = [];
  const isInside = (x, z) => x > town.left && x < right && z > town.top && z < bottom;
  const onEdge = (x, z) => x >= town.left && x <= right && z >= town.top && z <= bottom;
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const height = heightOf(lonToX(lonAt(x)), latToY(latAt(z)));
    // 範囲の端では、街の地面の高さにそろえる
    position.push(x, onEdge(x, z) ? town.heightAt(Math.min(x, right - 1), Math.min(z, bottom - 1)) - 0.1 : height === null ? seaLevel : Math.max(height, seaLevel), z);
    sea.push(height === null ? 1 : 0);
    if (!i || !j || isInside((x + xs[i - 1]) / 2, (z + zs[j - 1]) / 2)) return;
    const d = j * xs.length + i, c = d - 1, up = d - xs.length;
    index.push(up - 1, c, up, up, c, d);
  }));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('sea', new BufferAttribute(new Float32Array(sea), 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { photoMap: { value: photo.map }, photoPlace: { value: photo.matrix } });
    passPlace(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sea;\nvarying float vSea;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = sea;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}\n${WATER_GLSL}\nuniform sampler2D photoMap;\nuniform vec4 photoPlace;\nvarying float vSea;`)
      .replace('#include <color_fragment>', /* glsl */`
        float isSea = smoothstep(0.4, 0.6, vSea);
        diffuseColor.rgb = mix(farPhoto(texture2D(photoMap, vPlace.xz * photoPlace.xz + photoPlace.yw).rgb), vec3(0.3), isSea);`)
      .replace('#include <opaque_fragment>', /* glsl */`
        if (isSea > 0.0) outgoingLight = mix(outgoingLight, waterLook(vPlace, 9.0, reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.01))).rgb, isSea);
        #include <opaque_fragment>`);
  };
  // 写真の無い建物の屋根にも、同じ航空写真を使う（tiles.js）
  uniforms.overPhoto.value = photo.map;
  uniforms.overPlace.value.copy(photo.matrix);
  uniforms.overPower.value = 1;
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 1;
  // 網の目をつないだ地面の高さ。海の上は null
  const heightAt = (x, z) => {
    const i = xs.findIndex((line) => line > x) - 1, j = zs.findIndex((line) => line > z) - 1;
    if (i < 0 || j < 0) return null;
    const corners = [j * xs.length + i, j * xs.length + i + 1, (j + 1) * xs.length + i, (j + 1) * xs.length + i + 1];
    const u = (x - xs[i]) / (xs[i + 1] - xs[i]), v = (z - zs[j]) / (zs[j + 1] - zs[j]);
    const between = ([p, q, r, s]) => (p + (q - p) * u) * (1 - v) + (r + (s - r) * u) * v;
    return between(corners.map((k) => sea[k])) > 0.4 ? null : between(corners.map((k) => position[k * 3 + 1]));
  };
  const list = [];
  for (let i = 0; forest && i < forest.byteLength; i += 5) {
    const x = forest.getInt16(i, true), z = forest.getInt16(i + 2, true), ground = heightAt(x, z);
    if (ground !== null) list.push([x, z, forest.getUint8(i + 4) / 10, ground]);
  }
  const trees = createFarTrees(list), group = new Group();
  const skyline = skylineUrl && await createSkyline(skylineUrl, { groundAt: (x, z) => heightAt(x, z) ?? seaLevel, uniforms, nightUniforms }).catch((error) => { console.warn(error); onError(); });
  if (skyline) group.add(...skyline.meshes, skyline.leaving);
  group.add(trees.group, splitMesh(mesh, { left: town.left - MARGIN, top: town.top - MARGIN, width: town.width + MARGIN * 2 }, { size: 500 }));
  return {
    group, trees: list.length, boxes: skyline?.count ?? 0, paintedBoxes: skyline?.painted ?? 0,
    boxesNear: skyline?.countNear, spare: skyline?.spare,
    // far は霧に隠れる距離 m、tilesets は建物のタイル
    update(camera, far, tilesets) { trees.update(camera, far); skyline?.update(camera, far, tilesets); },
  };
}
