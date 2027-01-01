import {
  DirectionalLight, Fog, HemisphereLight, MathUtils, Matrix4, MeshLambertMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/three/plugins';
import { createFlight } from './flight.js';
import { createFrame } from './frame.js';
import { ShrinkTexturesPlugin } from './ShrinkTexturesPlugin.js';
import { createGround } from './ground.js';
import { createMeasure } from './measure.js';
import { mergeTile, skipPhotoOnPlain } from './mergeTile.js';
import { DEFAULT_LOOK, LOOKS } from './looks.js';
import { photoLoaderPlugin } from './photos.js';
import { createShadows } from './shadows.js';
import { FarPhotosPlugin, openFarPhotos } from './farPhotos.js';
import { FetchTilePlugin } from './receiveTile.js';
import { createPlaces, describe } from './places.js';
import { createResolution } from './resolution.js';
import { createRoam } from './roam.js';
import { createSky, createSkyUniforms } from './sky.js';
import { createWaterUniforms } from './water.js';
import { HiddenTilesPlugin, tileKey } from './hiddenTiles.js';
import { createReader, startFurigana } from './furigana.js';
import './furigana.css';
import { addWindows, createNightUniforms, setFloodlit } from './windows.js';

const treeFiles = import.meta.glob('../areas/*/trees/*.bin', { eager: true, query: '?url', import: 'default' });
const farFiles = import.meta.glob('../areas/*/far/*.bin', { eager: true, query: '?url', import: 'default' });
const scenes = import.meta.glob('../areas/*/scenes/*.json', { eager: true, import: 'default' });
const catalogs = import.meta.glob('../areas/*/datasets_*.json', { eager: true, import: 'default' });
const hiddenTiles = import.meta.glob('../areas/*/hidden/*.json', { eager: true, import: 'default' });
const walks = import.meta.glob('../areas/*/walks/*/scene.json'); // 街を歩く画面（walk.html）がある場所
const readings = import.meta.glob('../areas/*/readings.json', { eager: true, import: 'default' }); // 地名の読み
const DEFAULT_AREA = 'yokohama/minatomirai'; // <街>/<場所>

const params = new URLSearchParams(location.search);
const scenePath = (id) => `../areas/${id.replace('/', '/scenes/')}.json`;
const requested = params.get('area') ?? DEFAULT_AREA;
const areaId = scenes[scenePath(requested)] ? requested : DEFAULT_AREA;
const area = scenes[scenePath(areaId)];
const catalog = catalogs[`../areas/${areaId.split('/')[0]}/${area.datasets_file}`];
const $ = (id) => document.getElementById(id);

// 同じ街に、歩ける場所があれば案内する
const walkPath = Object.keys(walks).find((path) => path.startsWith(`../areas/${areaId.split('/')[0]}/`));
if (walkPath) {
  $('walk').href = `walk.html?area=${walkPath.match(/areas\/(.+)\/walks\/(.+)\/scene\.json$/).slice(1).join('/')}`;
  $('walk').hidden = false;
}

startFurigana(document.body, document.querySelectorAll('.furigana'), ...Object.values(readings));

const initialLook = Object.hasOwn(LOOKS, params.get('look') ?? '') ? params.get('look') : DEFAULT_LOOK;
let lookId = initialLook;

// 3D を出せないブラウザでも、場所の名前と一覧は見せる
document.title = area.title;
document.querySelectorAll('.name').forEach((element) => { element.textContent = area.name; });
document.querySelectorAll('.where').forEach((element) => {
  element.append(...describe(area).map((text) => Object.assign(document.createElement('span'), { textContent: text })));
});
const read = createReader(...Object.values(readings));
const places = createPlaces({
  readingOf: (text) => read(text).map(([part, reading]) => reading ?? part).join(''),
  places: Object.fromEntries(Object.entries(scenes).map(([path, value]) => [path.match(/areas\/(.+)\/scenes\/(.+)\.json$/).slice(1).join('/'), value])),
  currentId: areaId,
  // ほかの場所へ移っても、時間帯はそのまま引き継ぐ
  urlOf(id) {
    const next = new URL(location.href);
    next.searchParams.set('area', id);
    next.searchParams.set('look', lookId);
    return next.href;
  },
});

// 3D を描く枠の大きさ。画面の残りは、場所の一覧と操作に使う
const stage = $('stage');
const stageSize = () => ({ width: Math.max(1, stage.clientWidth), height: Math.max(1, stage.clientHeight) });
let size = stageSize();

// スマホなどは、画像・影・画面の細かさを抑えて軽くする
const isSmallDevice = matchMedia('(pointer: coarse)').matches;
const quality = isSmallDevice
  ? { textures: { minSize: 256, maxSize: 2048, pixelsPerMeter: 3.2 }, cacheBytes: 0.5e9, pixelRatio: 1.5, shadowSize: 2048, treeDensity: 0.3, unpackAtOnce: 5 }
  : { textures: { minSize: 512, maxSize: 2048, pixelsPerMeter: 5 }, cacheBytes: 1.5e9, pixelRatio: 2, shadowSize: 4096, treeDensity: 0.55, unpackAtOnce: 8 };

function createRenderer() {
  try {
    return new WebGLRenderer({ antialias: true });
  } catch (error) {
    $('status').textContent = 'このブラウザでは 3D を表示できません（WebGL が使えません）。別のブラウザか端末で開いてください。';
    throw error;
  }
}
const renderer = createRenderer();
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(size.width, size.height);
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
// 描く順番：同じ種類の材質を続けて（切り替えが重い）、その中では手前から（隠れる所を塗らずに済む）。
// 標準では材質ごとの番号順で、建物は届いた順になる
renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder
  || kindOf(a.material) - kindOf(b.material) || a.z - b.z || a.id - b.id);
const kindOf = ({ userData, id }) => userData.kind ?? id;
stage.prepend(renderer.domElement);

const scene = new Scene();
scene.fog = new Fog('#fff', 2500, 5500);
const ambient = new HemisphereLight();
scene.add(ambient);

const SHADOW_RANGE = 1600;
const SUN_DISTANCE = 3000;
const sun = new DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
sun.shadow.normalBias = 1;
Object.assign(sun.shadow.camera, {
  left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 100, far: 6000,
});
const fill = new DirectionalLight();
scene.add(sun, sun.target, fill);

const skyUniforms = createSkyUniforms();
const waterUniforms = { ...skyUniforms, ...createWaterUniforms() };
scene.add(createSky(skyUniforms, 10000));

const nightUniforms = createNightUniforms();

const shadows = createShadows(renderer, sun, scene);
let shadowsDirty = false; // 影を全部描き直す
let tilesChanged = false; // 建物が出入りした
let tilesArrived = false; // 飛んでいる間に建物が出入りし、影をまだ描き足していない
let drawnTime = -Infinity; // 最後に描いた時刻。-Infinity にすると、すぐ描き直す

// 影を描く範囲の中心。中心から離れた所を見て回るときは、付いていく
const SHADOW_STEP = 500; // m。これより離れたら動かす（影の描き直しは重いので、少しずつは動かさない）
function placeSun() {
  sun.position.copy(skyUniforms.sunDirection.value).multiplyScalar(SUN_DISTANCE).add(sun.target.position);
}
function followShadow() {
  const { x, z } = flight?.active ? { x: 0, z: 0 } : controls.target;
  if (Math.hypot(x - sun.target.position.x, z - sun.target.position.z) < SHADOW_STEP) return;
  sun.target.position.set(x, 0, z);
  placeSun();
  shadowsDirty = true;
}

function setLook(id) {
  lookId = id;
  const look = LOOKS[id];
  const azimuth = look.sun.azimuth * MathUtils.DEG2RAD;
  const altitude = look.sun.altitude * MathUtils.DEG2RAD;
  sun.position.set(Math.sin(azimuth) * Math.cos(altitude), Math.sin(altitude), -Math.cos(azimuth) * Math.cos(altitude));
  skyUniforms.sunDirection.value.copy(sun.position);
  fill.position.set(-sun.position.x, 0.5, -sun.position.z);
  placeSun();
  sun.color.set(look.sun.color);
  sun.intensity = look.sun.intensity;
  fill.color.set(look.fill.color);
  fill.intensity = look.fill.intensity;
  ambient.color.set(look.ambient.sky);
  ambient.groundColor.set(look.ambient.ground);
  ambient.intensity = look.ambient.intensity;
  scene.fog.color.set(look.sky.horizon);
  skyUniforms.skyHorizon.value.set(look.sky.horizon);
  skyUniforms.skyZenith.value.set(look.sky.zenith);
  skyUniforms.skyGlow.value.set(look.sky.glow).multiplyScalar(look.sky.glowStrength);
  skyUniforms.skyGlowPower.value = look.sky.glowPower;
  waterUniforms.waterColor.value.set(look.water.color);
  waterUniforms.waterSun.value.set(look.sun.color).multiplyScalar(look.water.glint);
  nightUniforms.windowLight.value = look.windows?.light ?? 0;
  nightUniforms.streetGlow.value = look.windows?.street ?? 0;
  waterUniforms.shoreGlow.value.set(look.water.shore ?? '#000');
  shadowsDirty = true;
  drawnTime = -Infinity;
}
setLook(initialLook);

const camera = new PerspectiveCamera(45, size.width / size.height, 2, 12000);
// 画面より少し広い範囲を写すカメラ。向きを変えたときに端の建物が欠けないよう、タイルはこの範囲で読む
const LOAD_MARGIN = 1.2;
const loadCamera = new PerspectiveCamera();
function followCamera() {
  loadCamera.copy(camera, false);
  loadCamera.zoom = camera.zoom / LOAD_MARGIN;
  loadCamera.updateProjectionMatrix();
  loadCamera.updateMatrixWorld();
}
// 広く写す分だけ画素も多いとみなし、建物の細かさは画面と同じにする
function setLoadResolution(tiles) {
  tiles.setResolution(loadCamera, size.width * LOAD_MARGIN, size.height * LOAD_MARGIN);
}
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 30;
controls.maxDistance = 4000;
controls.maxPolarAngle = Math.PI / 2 - 0.03;

const frame = createFrame(area);
setFloodlit(nightUniforms, area.floodlit ?? [], frame.toLocal);

const flight = area.flight && createFlight(area.flight, frame.toLocal);

function startFlight() {
  startSpot = viewSpot();
  flight.start(camera);
  controls.enabled = false;
  tilesets.forEach((tiles) => {
    tiles.setCamera(flight.scout);
    tiles.setResolutionFromRenderer(flight.scout, renderer);
  });
  labelFly('止まる', 'M7 7h10v10H7z');
  markView(null);
}

// 飛んでいる向きのまま、その場から自由に見られるようにする
function stopFlight() {
  if (!flight?.active) return;
  flight.stop();
  tilesets.forEach((tiles) => tiles.deleteCamera(flight.scout));
  roam.anchor();
  controls.enabled = true;
  labelFly('空を飛ぶ', 'M7 5l12 7-12 7z');
}

function setView(view) {
  stopFlight();
  frame.toLocal(...view.camera, camera.position);
  frame.toLocal(...view.target, controls.target);
  roam.holdRange();
  controls.update();
  markView(view);
}

// 建物の写真は日陰が黒くつぶれているので、白い所を変えずに暗い所だけ起こす
// （街によって写真の暗さが違う。1 より小さいほど明るい）
const BRIGHTEN_DARKS = `diffuseColor.rgb = pow(diffuseColor.rgb, vec3(${(area.photo_gamma ?? 0.78).toFixed(2)}));`;

// 木の緑（頂点の色）は鮮やかすぎて浮くので、灰色に寄せて少し暗くする
function calmGreens(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <color_fragment>',
    '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.5) * 0.7;',
  );
}

// 今の視点（隠れたタイルの一覧の、どの桁を見るか）。自分で動かした後は 0。
// 飛び始めて道すじに乗るまでは、元の視点と飛行のどちらからも見えないタイルだけを省く
const hidden = params.has('all') ? {} : hiddenTiles[`../areas/${areaId.replace('/', '/hidden/')}.json`] ?? {};
let shownView = -1;
let startSpot = 0;
const viewSpot = () => (shownView < 0 ? 0 : 1 << shownView);
const currentSpot = () => {
  if (!flight?.active) return viewSpot();
  const flying = 1 << area.views.length;
  return flight.joining ? startSpot && (startSpot | flying) : flying;
};

// 遠くの建物に使う、小さく縮めた写真
const farUrl = !params.has('all') && farFiles[`../areas/${areaId.replace('/', '/far/')}.bin`];
const farPhotos = farUrl && openFarPhotos(farUrl);

const dracoLoader = new DRACOLoader();
let tilesFailed = 0;
const tilesets = area.dataset_ids.map((id) => {
  const dataset = catalog.datasets.find((d) => d.id === id);
  if (!dataset) throw new Error(`データの一覧に ${id} がありません`);
  const isBuilding = id.includes('_bldg_');
  const isPlant = id.includes('_veg_');
  const tiles = new TilesRenderer(dataset.url);
  // 橋や木の写真は、空からはほとんど見えないわりに大きいので、建物より粗くする
  const detail = (isBuilding ? 1 : 0.4) * (area.texture_detail ?? 1);
  const shrink = new ShrinkTexturesPlugin({
    ...quality.textures,
    minSize: quality.textures.minSize * (detail < 1 ? 0.5 : 1),
    pixelsPerMeter: quality.textures.pixelsPerMeter * detail,
  });
  tiles.registerPlugin(new GLTFExtensionsPlugin({
    dracoLoader, autoDispose: false, plugins: [photoLoaderPlugin((radius) => shrink.limitOf(radius))],
  }));
  tiles.registerPlugin(shrink);
  // 配信元に gzip で置いてあるデータは、一部だけを頼むと圧縮されずに届いて増えるので、丸ごと受け取る
  if (!dataset.gzip) {
    const mixed = dataset.mixed_colors && new Set(dataset.mixed_colors);
    const isOneGray = (url) => Boolean(mixed) && !mixed.has(tileKey({ content: { uri: url } }));
    tiles.registerPlugin(farPhotos && isBuilding
      ? new FarPhotosPlugin(farPhotos, id, { isOneGray, limitOf: (radius) => shrink.limitOf(radius), onChange: () => { drawnTime = -Infinity; } })
      : new FetchTilePlugin(isOneGray));
  }
  if (hidden[id]) tiles.registerPlugin(new HiddenTilesPlugin(hidden[id], currentSpot));
  // 読み込みの途中で、部品をまとめて材質を替える（ここで替えたものは、タイルと一緒に片付けられる）
  tiles.registerPlugin({ name: 'MATERIAL_PLUGIN', async processTileModel(model) {
    await mergeTile(model, {
      photoColor: '#fff',
      plainColor: isPlant ? '#fff' : '#cfc9be', // 灰色は画像の無い建物
      // 元の材質は金属の反射つきで、映り込む景色が無いと黒く沈み、計算も重い
      createMaterial(map, side) {
        const material = new MeshLambertMaterial({ map, side, vertexColors: true });
        material.onBeforeCompile = (shader) => {
          skipPhotoOnPlain(shader, isPlant ? '' : BRIGHTEN_DARKS);
          if (isPlant) calmGreens(shader);
          if (isBuilding) addWindows(shader, nightUniforms);
        };
        const key = `${Boolean(map)}/${isBuilding}/${isPlant}`;
        material.customProgramCacheKey = () => key;
        material.userData.kind = -(1 + Boolean(map) + 2 * isBuilding + 4 * isPlant); // 描く順番（ほかの材質の番号と重ならないよう、負の数）
        return material;
      },
    });
    model.traverse((mesh) => {
      if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
    });
  } });
  // キャッシュは全 tileset で共有される
  tiles.errorTarget = area.tile_error ?? 32; // 画面での粗さの目安（px）。大きいほど、遠くの建物を粗いまま使う
  tiles.lruCache.maxBytesSize = quality.cacheBytes;
  tiles.lruCache.minBytesSize = quality.cacheBytes * 0.75;
  // 届いた建物を同時に仕上げる数（全 tileset で共有）。増やすと早くそろうが、写真を広げるメモリと引っかかりも増える
  tiles.parseQueue.maxJobs = quality.unpackAtOnce;
  // 画面の外の建物も残し、その影が消えないようにする
  tiles.displayActiveTiles = true;
  // 残したぶんを画面には描かないよう、three.js 側で画面の外を省く
  tiles.autoDisableRendererCulling = false;
  // 画面に出すタイルだけを読む。標準では、途中の粗いタイルと画面の外の隣も全部読み、通信量が 2 倍近くになる
  tiles.loadAncestors = false;
  tiles.loadSiblings = false;
  tiles.setCamera(loadCamera);
  setLoadResolution(tiles);
  frame.ecefToLocal.decompose(tiles.group.position, tiles.group.quaternion, tiles.group.scale);
  tiles.addEventListener('tile-visibility-change', () => { tilesChanged = tilesArrived = true; });
  tiles.addEventListener('load-error', ({ error }) => {
    console.warn(error);
    tilesFailed++;
  });
  scene.add(tiles.group);
  return tiles;
});

const HINT = isSmallDevice ? '1 本指で回転、2 本指で移動と拡大' : 'ドラッグで回転、右ドラッグで移動、ホイールで拡大';

let ground;
let cullTrees = () => {};
const roam = createRoam(camera, controls, {
  solids: () => [...tilesets.map((tiles) => tiles.group), ...(ground?.children ?? []).filter((child) => child.isMesh)],
  buildings: tilesets.filter((_, i) => area.dataset_ids[i].includes('_bldg_')),
});

let groundReady = false;
let groundFailed = 0;
const treesUrl = treeFiles[`../areas/${areaId.replace('/', '/trees/')}.bin`];
const trees = treesUrl && { url: treesUrl, density: quality.treeDensity };
createGround(area, frame.toLocal, { anisotropy: 4, waterUniforms, nightUniforms, trees })
  .then(({ group, failed, cull }) => {
    // 建物で隠れる所を描かずに済むよう、地面は建物の後、空は最後に描く
    group.children.forEach((mesh) => { mesh.renderOrder = 1; });
    scene.add(group);
    ground = group;
    cullTrees = cull;
    groundFailed = failed;
    shadowsDirty = true;
  })
  .catch((error) => {
    console.error(error);
    groundFailed++;
  })
  .finally(() => { groundReady = true; });

const makeButton = (text, onClick) => {
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
  button.addEventListener('click', onClick);
  return button;
};

function labelFly(text, icon) {
  $('fly-label').textContent = text;
  $('fly-icon').setAttribute('d', icon);
}
if (flight) {
  labelFly('空を飛ぶ', 'M7 5l12 7-12 7z');
  $('fly').addEventListener('click', () => (flight.active ? stopFlight() : startFlight()));
  $('fly').hidden = false;
  // 画面に触れたら止める。先に止めてから、同じ操作を controls に渡す
  for (const type of ['pointerdown', 'wheel']) {
    renderer.domElement.addEventListener(type, stopFlight, { capture: true, passive: true });
  }
}

// 見る向き。自分で動かしたり飛んだりしたら、どれも選んでいない状態に戻す
const viewButtons = area.views.map((view) => {
  const button = makeButton(view.name.replace(/^真上に近い/, ''), () => setView(view));
  if (button.textContent !== view.name) { // 短くしたときは、元の名前も読み上げなどに残す
    button.title = view.name;
    button.setAttribute('aria-label', view.name);
  }
  return button;
});
function markView(chosen) {
  shownView = area.views.indexOf(chosen);
  viewButtons.forEach((button, i) => { button.setAttribute('aria-pressed', area.views[i] === chosen); });
}
$('views').append(...viewButtons);
$('view-group').hidden = false;
controls.addEventListener('start', () => markView(null));

// 時間帯
const lookButtons = Object.entries(LOOKS).map(([id, look]) => makeButton(look.name, () => {
  setLook(id);
  markLook();
}));
function markLook() {
  Object.keys(LOOKS).forEach((id, i) => { lookButtons[i].setAttribute('aria-pressed', id === lookId); });
  places.refresh();
}
markLook();
$('looks').append(...lookButtons);
$('look-group').hidden = false;

const link = (text, href) => Object.assign(document.createElement('a'), { textContent: text, href, target: '_blank', rel: 'noopener' });
$('credit').append(
  '出典：', ...[area.credit].flat().flatMap(({ text, url }, i) => [i ? '、' : '', link(text, url)]),
  '、', link('地理院タイル（全国最新写真・標高タイル）', 'https://maps.gsi.go.jp/development/ichiran.html'),
  'を加工して作成',
);

new ResizeObserver(() => {
  const next = stageSize();
  if (next.width === size.width && next.height === size.height) return;
  size = next;
  camera.aspect = size.width / size.height;
  camera.updateProjectionMatrix();
  renderer.setSize(size.width, size.height);
  tilesets.forEach((tiles) => {
    setLoadResolution(tiles);
    drawnTime = -Infinity; // 大きさが変わると画面が消えるので、すぐ描き直す
    if (flight?.active) tiles.setResolutionFromRenderer(flight.scout, renderer);
  });
}).observe(stage);

const countPending = () => tilesets.reduce((sum, { stats }) => sum + stats.queued + stats.downloading + stats.parsing, 0);
const isLoading = () => countPending() > 0 || !groundReady || tilesets.some((t) => !t.root);

function updateStatus(now) {
  const pending = countPending();
  const errors = tilesFailed + groundFailed;
  const memoryFull = tilesets.some(({ stats }) => stats.refused > 0);
  const loading = isLoading();
  const text = (loading ? `読み込み中…${pending ? `（建物 残り ${pending}）` : ''}` : flight?.active ? '画面に触れると、その場で止まります' : HINT)
    + (!loading && memoryFull ? '　メモリの上限のため、一部の建物を省いています' : '')
    + (errors ? `　読み込めなかったタイル：${errors}` : '');
  if ($('status').textContent !== text) $('status').textContent = text;
  const notice = flight?.active ? '' : roam.notice(now, loading);
  if ($('notice').textContent !== notice) $('notice').textContent = notice;
}

const SHADOW_INTERVAL = 1500; // ms。建物の出入りが続く間は、影の描き直しをまとめる
let shadowTime = -Infinity;
// 飛んでいる間は描き足すだけにし、止まったら描き直す（1 コマずつ書き出すときは、いつも描き直す）
const isFlying = () => flight?.active && !params.has('capture');

// 画面が動いていない間は、描く回数を減らす。描画が軽くなるぶん、建物の解凍（1 コマごとに少しずつ進む）が早く終わる
// 描くのに時間がかかる端末ほど、間を空ける
const STILL_INTERVAL = { min: 700, max: 4000, perDraw: 5 }; // ms。perDraw は、1 回描くのにかかった時間の何倍空けるか
let stillInterval = STILL_INTERVAL.min;
let drawnLastFrame = false;
const drawnView = new Matrix4();

function isStill(now) {
  if (flight?.active || !drawnView.equals(camera.matrixWorld)) return false;
  if (shadowsDirty && !isLoading()) return false; // 最後に届いた建物と影は、待たせずに描く
  return now - drawnTime < stillInterval;
}

// 飛んでいる間は、毎コマしなくても見た目の変わらない処理の間を空ける
const PICK_INTERVAL = 60; // ms。画面に出す建物の選び直し（この間に進むのは数 m）
const STATUS_INTERVAL = 250; // ms。画面の下の文字（書き換えるたびに、画面の並べ直しが起きる）
const SHADOW_ADD_INTERVAL = 150; // ms。続けて届いた建物の影は、まとめて描き足す
const TREE_SHADOW_INTERVAL = 500; // ms。近づいて影ありに切り替わった木を探す
let pickTime = -Infinity;
let statusTime = -Infinity;
let addTime = -Infinity;

function renderFrame(now) {
  camera.updateMatrixWorld();
  if (!isFlying() || now - pickTime >= PICK_INTERVAL) {
    pickTime = now;
    followCamera();
    tilesets.forEach((tiles) => {
      tiles.update();
      tiles.getPluginByName('FAR_PHOTOS_PLUGIN')?.update();
    });
  }
  if (!isFlying() || now - statusTime >= STATUS_INTERVAL) {
    statusTime = now;
    updateStatus(now);
  }
  if (drawnLastFrame) { // 描いた直後のコマが来るまでの時間を、描くのにかかった時間とみなす
    stillInterval = MathUtils.clamp((now - drawnTime) * STILL_INTERVAL.perDraw, STILL_INTERVAL.min, STILL_INTERVAL.max);
  }
  drawnLastFrame = false;
  followShadow();
  if (tilesChanged && !isFlying()) {
    shadowsDirty = true;
    tilesChanged = false;
  }
  if (isStill(now)) return;
  if (shadowsDirty && now - shadowTime > SHADOW_INTERVAL) {
    shadows.redraw();
    shadowsDirty = false;
    shadowTime = now;
    tilesArrived = false;
  } else if (isFlying() && now - addTime >= (tilesArrived ? SHADOW_ADD_INTERVAL : TREE_SHADOW_INTERVAL)) {
    shadows.add();
    addTime = now;
    tilesArrived = false;
  }
  cullTrees(camera);
  renderer.render(scene, camera);
  shadows.finish();
  drawnView.copy(camera.matrixWorld);
  drawnTime = now;
  drawnLastFrame = true;
}

const measure = params.has('measure') ? createMeasure($('measure')) : null;
$('measure').hidden = !measure;

setView(area.views[0]);
if (flight && params.has('capture')) {
  // ?capture：外から時刻を指定して 1 コマずつ描く（画面の確認や動画の書き出し用）
  startFlight();
  const drawNow = () => {
    const idle = !isLoading();
    drawnTime = -Infinity;
    shadowTime = -Infinity; // 影の描き直しを後回しにしない
    renderFrame(performance.now());
    return idle && !isLoading() && !shadowsDirty;
  };
  globalThis.capture = {
    seconds: flight.length / flight.speed,
    views: area.views.length,
    datasets: area.dataset_ids,
    isLoading,
    // 戻り値は、建物も影もそろった絵になったか
    draw(seconds) {
      if (!flight.active) startFlight();
      flight.seek(seconds, camera);
      return drawNow();
    },
    // 決まった視点から描く
    look(index) {
      if (shownView !== index) setView(area.views[index]);
      return drawNow();
    },
    tilesInUse: async () => (await import('./makeFarPhotos.js')).tilesInUse(tilesets),
    shrinkPhoto: async (...values) => (await import('./makeFarPhotos.js')).shrinkPhoto(...values),
    countSeen: async () => (await import('./countSeen.js')).countSeen(renderer, scene, camera, tilesets),
  };
} else {
  let last = performance.now();
  const fitResolution = createResolution(renderer);
  renderer.setAnimationLoop((now) => {
    const seconds = Math.min((now - last) / 1000, 0.1); // 重いときは、飛ばずにゆっくり進む
    last = now;
    if (flight?.active) flight.update(seconds, camera);
    else roam.update(now);
    if (fitResolution(now, Boolean(flight?.active))) drawnTime = -Infinity;
    renderFrame(now);
    measure?.(now, {
      loading: isLoading(),
      flying: Boolean(flight?.active),
      memoryBytes: tilesets[0].lruCache.resourceTracker.getTotalBytes(), // 全 tileset で共有
    });
  });
}
