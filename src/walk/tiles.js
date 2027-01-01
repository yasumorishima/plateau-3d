// 歩く街の建物・道・信号や標識。PLATEAU のデータを、歩く人の近くから細かく読む
import { BufferAttribute, MeshLambertMaterial, Vector4 } from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/three/plugins';
import { mergeTile, skipPhotoOnPlain } from '../mergeTile.js';
import { photoLoaderPlugin } from '../photos.js';
import { FetchTilePlugin } from '../receiveTile.js';
import { ShrinkTexturesPlugin } from '../ShrinkTexturesPlugin.js';
import { addWindows } from '../windows.js';
import { cutBuilding } from './model.js';
import { castShadow } from './shadows.js';
import { passPlace, SURFACE_GLSL } from './surface.js';

// 縮めてまとめたタイルの一覧（scripts/bake-tilesets.mjs）。{ 配信 URL: 中身 } を返す
export async function loadTilesets(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return new Response(res.body.pipeThrough(new DecompressionStream('deflate'))).json();
}

const ROAD_LOOK = { 歩道部: 1, 歩道部の段差: 2, 島: 2, 植栽: 3 }; // surface.js の質感。書いていないものは 0（アスファルト）

const dracoLoader = new DRACOLoader();

// 建物の写真の直し。街の日陰が黒くつぶれているので、暗い所を起こす。
// 空から撮った写真の壁は、歩く高さではぼけて見える。写真の細かさ（1 m あたりの画素数）を測り、
// 粗い壁だけ、写真の色のまま、窓と目地を計算で重ねる（実際の窓の位置を表すものではない）
const WALL_PHOTO = /* glsl */`
  bool isPlain = plainBox.z > plainBox.x && length((vPlace.xz - (plainBox.xy + plainBox.zw) * 0.5) / (plainBox.zw - plainBox.xy)) < 0.57; // 四角に内側から接する楕円より、少し広く。球場など、窓の並ぶ建物ではない所
  if (isPlain) diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), pow(diffuseColor.rgb, vec3(0.88)), diffuseColor.r < max(diffuseColor.g, diffuseColor.b) ? 1.7 : 1.1), 0.0); // 客席と芝の色を、白っぽくしない
  else { vec3 root = sqrt(diffuseColor.rgb); diffuseColor.rgb = root * sqrt(root); } // 0.75 乗。pow より軽い
  float near = 1.0 - smoothstep(30.0, 75.0, distance(vPlace, cameraPosition));
  vec3 dx = dFdx(vPlace), dy = dFdy(vPlace);
  vec2 slideX = dFdx(vMapUv), slideY = dFdy(vMapUv);
  if (near > 0.0) { // 遠い壁には、窓も細かいざらつきも見えない
    float meters = max(length(dx) + length(dy), 1e-5);
    float pixels = (length(slideX * vec2(textureSize(map, 0))) + length(slideY * vec2(textureSize(map, 0)))) / meters;
    vec3 face = normalize(cross(dx, dy));
    float coarse = (1.0 - smoothstep(14.0, 20.0, pixels)) * (1.0 - smoothstep(0.25, 0.4, abs(face.y)));
    if (isPlain) coarse = 0.0;
    vec2 grain = vec2(vPlace.x + vPlace.z, vPlace.y);
    diffuseColor.rgb *= 1.0 + 0.16 * (fine(grain, 16.0) - 0.5) * near;
    if (coarse * near > 0.0) {
      vec3 flat_ = pow(textureLod(map, vMapUv, max(log2(pixels * 4.0), 0.0)).rgb, vec3(0.74)); // まわり数 m の平均の色
      flat_ = mix(flat_, vec3(dot(flat_, vec3(0.33))) + 0.04, 0.35) + 0.05;
      float angle = floor(atan(face.z, face.x) * 36.0 / 3.14159265 + 0.5) * 3.14159265 / 36.0;
      vec2 cell = vec2(dot(vPlace.xz, vec2(-sin(angle), cos(angle))) / 2.4, (vPlace.y - 0.6) / 3.3);
      vec2 f = fract(cell), w = max(fwidth(cell), vec2(1e-4));
      vec2 inside = smoothstep(vec2(0.17, 0.30) - w, vec2(0.17, 0.30) + w, f) * (1.0 - smoothstep(vec2(0.83, 0.82) - w, vec2(0.83, 0.82) + w, f));
      vec2 rim = smoothstep(vec2(0.145, 0.28) - w, vec2(0.145, 0.28) + w, f) * (1.0 - smoothstep(vec2(0.855, 0.84) - w, vec2(0.855, 0.84) + w, f));
      float split = 1.0 - smoothstep(0.010, 0.010 + w.x, abs(f.x - 0.5));
      float joint = 1.0 - smoothstep(0.004, 0.004 + w.y, min(f.y, 1.0 - f.y));
      vec3 toEye = normalize(cameraPosition - vPlace);
      float shine = 0.12 + 0.5 * pow(1.0 - abs(dot(toEye, face)), 3.0);
      float curtain = 0.6 + 0.8 * hash2(floor(cell) + angle);
      vec3 glass = mix(vec3(0.045, 0.055, 0.062) * curtain, vec3(0.42, 0.52, 0.60), shine * (0.6 + 0.4 * f.y));
      vec3 wall = flat_ * (0.93 + 0.12 * (fine(grain, 9.0) - 0.5) + 0.1 * (stain(grain) - 0.5)) * (1.0 - 0.25 * joint);
      wall = mix(wall, flat_ * 0.55 + 0.08, rim.x * rim.y);
      wall = mix(wall, mix(glass, vec3(0.2), split), inside.x * inside.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, wall, coarse * near * 0.85);
    }
  }`;

// 写真の無い建物。白い箱に見えないよう、壁には建物ごとの色と窓の列を計算で付け、屋根は航空写真の色にする（実際の色や窓を表すものではない）
const PLAIN_LOOK = /* glsl */`
  #include <color_fragment>
  if (vColor.a > 0.0
    #ifdef USE_MAP
    && vMapUv.x < -50.0
    #endif
  ) {
    vec3 wall = vWall.rgb;
    float age = vWall.a;
    if (vCell.z > 0.5) {
      if (overPower > 0.0) diffuseColor.rgb = farPhoto(texture2D(overPhoto, vPlace.xz * overPlace.xz + overPlace.yw).rgb);
      else diffuseColor.rgb = mix(vec3(0.27, 0.27, 0.265), wall, 0.25) * (0.8 + 0.4 * stain(vPlace.xz));
    } else {
      bool isNear = distance(vPlace, cameraPosition) < 90.0; // 遠くでは見えない細かい違いは、計算しない
      vec2 cell = vCell.xy;
      vec2 f = fract(cell), w = min(max(fwidth(cell), vec2(1e-4)), vec2(1.0));
      float isRow = step(0.62, age); // 横に続く窓の建物
      float pane = mix(windowBand(f.x, 0.2, 0.8, w.x), windowBand(f.x, 0.03, 0.97, w.x), isRow) * windowBand(f.y, 0.3, mix(0.78, 0.7, isRow), w.y);
      vec3 glass = vec3(0.09, 0.105, 0.125);
      if (isNear) {
        glass *= 0.6 + 0.7 * hash2(floor(cell) + vColor.a);
        wall *= 0.92 + 0.16 * stain(vPlace.xz + vPlace.y);
      }
      float joint = windowBand(f.y, 0.0, 0.05, w.y);
      diffuseColor.rgb = mix(wall * (1.0 - 0.2 * joint), glass, pane * 0.85);
    }
  }`;

// 壁の色と窓の番号は、点ごとに先に求めておく（画素ごとに求めると重い）。vWall は色と新しさ、vCell は窓の番号と、屋根なら 1
const PLAIN_VERTEX = /* glsl */`
  #include <project_vertex>
  vCell = vec3(0.0);
  vWall = vec4(0.0);
  if (vColor.a > 0.0) {
    float mark = vColor.a, kind = fract(mark * 17.3), age = fract(mark * 131.7);
    vec3 facing = normalize(mat3(modelMatrix) * normal), at = (modelMatrix * vec4(transformed, 1.0)).xyz;
    vec3 wall = kind < 0.28 ? vec3(0.50, 0.47, 0.41) : kind < 0.52 ? vec3(0.40, 0.40, 0.39) : kind < 0.72 ? vec3(0.58, 0.56, 0.52) : kind < 0.88 ? vec3(0.40, 0.32, 0.24) : vec3(0.25, 0.17, 0.13);
    vWall = vec4(wall * (0.82 + 0.45 * age), age);
    vec2 along = normalize(vec2(-facing.z, facing.x) + vec2(1e-5, 0.0));
    along = normalize(floor(along * 24.0 + 0.5)); // 同じ壁の中で、窓の並びがずれないようにする
    vCell = vec3(dot(at.xz, along) / mix(2.2, 3.6, age), (at.y + mark * 3.0) / mix(3.0, 3.6, kind), step(0.5, abs(facing.y)));
  }`;

// 信号や標識のデータには、種類ごとの仮の色が付いている。実物に近い色に替える（値は横浜のデータで調べた）
const THING_COLOR = /* glsl */`
  #include <color_fragment>
  #ifdef USE_MAP
  if (vMapUv.x < -50.0)
  #endif
  {
    vec3 mark = vColor.rgb;
    #define IS(r, g, b) (distance(mark, vec3(r, g, b)) < 0.03)
    float worn = 0.72 + 0.35 * stain(vPlace.xz * 3.0) + 0.25 * (fine(vPlace.xz, 24.0) - 0.5);
    if (IS(0.80, 0.52, 0.24) || IS(0.47, 0.32, 0.0) || IS(0.0, 0.0, 1.0) || IS(0.76, 0.42, 0.0) || IS(0.88, 0.88, 0.88)) { // マンホールや排水のふた
      vec2 grid = abs(fract(vPlace.xz * 11.0) - 0.5);
      diffuseColor.rgb = vec3(0.13, 0.125, 0.12) * (0.75 + 0.5 * mix(step(0.25, max(grid.x, grid.y)), 0.5, smoothstep(0.02, 0.06, fwidth(vPlace.x))));
    } else if (IS(1.0, 0.78, 0.0) || IS(0.88, 0.88, 0.0)) { // 点字ブロック
      vec2 dots = fract(vPlace.xz / 0.06) - 0.5;
      diffuseColor.rgb = vec3(0.60, 0.40, 0.05) * worn * (1.0 + 0.25 * (1.0 - smoothstep(0.02, 0.05, fwidth(vPlace.x))) * step(length(dots), 0.3));
    } else if (IS(1.0, 1.0, 1.0)) {
      diffuseColor.rgb = vec3(0.70, 0.70, 0.68) * worn;
    } else if (IS(1.0, 0.0, 0.0) || IS(1.0, 1.0, 0.0) || IS(0.0, 1.0, 1.0)) { // 信号の灯り。どれが点くかはデータに無いので、消えている色にする
      diffuseColor.rgb = mark * 0.22 + 0.03;
    } else if (IS(0.40, 0.26, 0.12) || IS(0.21, 0.14, 0.06)) {
      diffuseColor.rgb = vec3(0.17, 0.13, 0.10);
    } else if (max(mark.r, max(mark.g, mark.b)) - min(mark.r, min(mark.g, mark.b)) > 0.15 && mark.r < 0.95) { // 箱や柱の仮の色
      diffuseColor.rgb = vec3(dot(mark, vec3(0.33))) * 0.75;
    } else {
      diffuseColor.rgb = mark * mark * 0.85;
    }
  }`;

// far() m より遠いタイルは読まない（信号や標識は小さくて数が多いため）
const nearOnly = (tiles, far) => ({
  name: 'NEAR_ONLY_PLUGIN',
  calculateTileViewError(tile, target) {
    let nearest = Infinity;
    for (const camera of tiles.cameras) {
      const { position } = tiles.cameraInfo[tiles.cameras.indexOf(camera)];
      nearest = Math.min(nearest, tile.engineData.boundingVolume.distanceToPoint(position));
    }
    if (nearest > far()) { target.inView = false; return true; }
    return false;
  },
});

function createRoadMaterial(uniforms) {
  const material = new MeshLambertMaterial({ side: 2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    passPlace(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float look;\nvarying float vLook;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = look;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}\nvarying float vLook;`)
      .replace('#include <color_fragment>', /* glsl */`
        vec2 p = vPlace.xz;
        diffuseColor.rgb = vLook < 0.5 ? asphalt(p) : vLook < 1.5 ? paving(p) : vLook < 2.5 ? concrete(p) : grass(p);`)
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * lampLight(vPlace.xz);\noutgoingLight = withReach(outgoingLight, vPlace.xz);\n#include <opaque_fragment>');
  };
  return material;
}

// 道の種類（車道・歩道など）を、点ごとの番号にする
function markRoad(model) {
  const functions = model.batchTable.getPropertyArray('tran:function');
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { position, _batchid: ids } = mesh.geometry.attributes;
    const look = new Uint8Array(position.count);
    for (let i = 0; i < look.length; i++) look[i] = ROAD_LOOK[functions[ids ? ids.getX(i) : 0]] ?? 0;
    mesh.geometry.setAttribute('look', new BufferAttribute(look, 1));
  });
}

export function createTiles({ walk, catalog, frame, camera, renderer, quality, uniforms, nightUniforms, model, tilesets, onChange, onError }) {
  const roadMaterial = createRoadMaterial(uniforms);
  const plainBox = { value: new Vector4(...(model?.box ?? [0, 0, 0, 0])) };

  // kind：building・road・thing（信号や標識）
  const add = (id, kind, { far, photos, error }) => {
    const dataset = catalog.datasets.find((d) => d.id === id);
    if (!dataset) throw new Error(`データの一覧に ${id} がありません`);
    const tiles = new TilesRenderer(dataset.url);
    // 一覧は、手元にあればそれを使う。無ければ null を返し、配信元から読む
    tiles.registerPlugin({ name: 'TILESET_PLUGIN', fetchData: (url) => (tilesets[url] ? Promise.resolve(tilesets[url]) : null) });
    const shrink = new ShrinkTexturesPlugin(photos);
    tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader, autoDispose: false, plugins: [photoLoaderPlugin((radius) => shrink.limitOf(radius))] }));
    tiles.registerPlugin(shrink);
    if (kind !== 'road' && !dataset.gzip) tiles.registerPlugin(new FetchTilePlugin(() => false)); // 道は、属性の表も要る
    if (far) tiles.registerPlugin(nearOnly(tiles, far));
    tiles.registerPlugin({ name: 'WALK_PLUGIN', async processTileModel(scene) {
      if (kind === 'road') {
        markRoad(scene);
      } else {
        if (kind === 'building' && model) cutBuilding(model, scene, frame.ecefToLocal);
        await mergeTile(scene, {
          photoColor: '#fff',
          plainColor: kind === 'building' ? '#cfc9be' : '#fff',
          isVaried: kind === 'building',
          createMaterial(map, side) {
            const material = new MeshLambertMaterial({ map, side, vertexColors: true });
            material.onBeforeCompile = (shader) => {
              Object.assign(shader.uniforms, uniforms, { plainBox });
              passPlace(shader);
              shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${SURFACE_GLSL}\nuniform vec4 plainBox;\nuniform sampler2D overPhoto;\nuniform vec4 overPlace;\nuniform float overPower;`);
              skipPhotoOnPlain(shader, kind === 'building' ? WALL_PHOTO : '');
              if (kind === 'thing') shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', THING_COLOR);
              if (kind === 'building') {
                addWindows(shader, nightUniforms);
                shader.vertexShader = shader.vertexShader
                  .replace('#include <common>', '#include <common>\nvarying vec4 vWall;\nvarying vec3 vCell;')
                  .replace('#include <project_vertex>', PLAIN_VERTEX);
                shader.fragmentShader = shader.fragmentShader
                  .replace('#include <common>', '#include <common>\nvarying vec4 vWall;\nvarying vec3 vCell;')
                  .replace('#include <color_fragment>', PLAIN_LOOK);
                // addWindows の位置は vPlace と同じなので、2 つは渡さない
                for (const stage of ['vertexShader', 'fragmentShader']) shader[stage] = shader[stage].replace('varying vec3 vWallPosition;', '').replaceAll('vWallPosition', 'vPlace');
                // 近くでは、写真の暗い所（ガラス）だけを光らせる。白い壁に四角い灯りが浮かないように
                shader.fragmentShader = shader.fragmentShader.replace('outgoingLight += lights * upright * windowLight;', `
                  float glassy = 1.0 - smoothstep(0.03, 0.14, dot(diffuseColor.rgb, vec3(0.33)));
                  lights *= mix(glassy * 0.6, 1.0, smoothstep(30.0, 90.0, distance(vPlace, cameraPosition)));
                  outgoingLight += lights * upright * windowLight;`);
              } else shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * lampLight(vPlace.xz);\n#include <opaque_fragment>');
            };
            const key = `walk/${kind}/${Boolean(map)}`;
            material.customProgramCacheKey = () => key;
            material.userData.kind = kind === 'building' ? -2 : -1; // 描く順番（main.js の setOpaqueSort）
            return material;
          },
        });
      }
      scene.traverse((mesh) => {
        if (!mesh.isMesh) return;
        if (kind === 'road') {
          mesh.material.dispose();
          mesh.material = roadMaterial;
        }
        if (kind !== 'road') castShadow(mesh);
        mesh.receiveShadow = true;
      });
    } });
    tiles.errorTarget = error;
    tiles.lruCache.maxBytesSize = quality.cacheBytes;
    tiles.lruCache.minBytesSize = quality.cacheBytes * 0.75;
    tiles.displayActiveTiles = true;
    tiles.autoDisableRendererCulling = false;
    tiles.loadAncestors = false;
    tiles.loadSiblings = false;
    tiles.setCamera(camera);
    tiles.setResolutionFromRenderer(camera, renderer);
    frame.ecefToLocal.decompose(tiles.group.position, tiles.group.quaternion, tiles.group.scale);
    tiles.addEventListener('tile-visibility-change', onChange);
    tiles.addEventListener('load-error', ({ error: reason }) => { console.warn(reason); onError(); });
    return tiles;
  };
  const { wall, thing } = quality;
  return [
    ...walk.buildings.map((id) => add(id, 'building', { photos: wall, error: quality.wallError, far: () => quality.wallRange * quality.reach })),
    add(walk.roads.fine, 'road', { photos: thing, error: 16 }),
    add(walk.furniture, 'thing', { photos: thing, error: 16, far: () => quality.thingRange }),
  ];
}
