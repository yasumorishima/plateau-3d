import {
  DirectionalLight, Fog, HemisphereLight, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene,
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
import { createSky } from './sky.js';

const scenes = import.meta.glob('../areas/*/scenes/*.json', { eager: true, import: 'default' });
const catalogs = import.meta.glob('../areas/*/datasets_*.json', { eager: true, import: 'default' });
const DEFAULT_AREA = 'yokohama/minatomirai'; // <街>/<場所>

const params = new URLSearchParams(location.search);
const scenePath = (id) => `../areas/${id.replace('/', '/scenes/')}.json`;
const requested = params.get('area') ?? DEFAULT_AREA;
const areaId = scenes[scenePath(requested)] ? requested : DEFAULT_AREA;
const area = scenes[scenePath(areaId)];
const catalog = catalogs[`../areas/${areaId.split('/')[0]}/${area.datasets_file}`];
const $ = (id) => document.getElementById(id);

// スマホなどは、画像・影・画面の細かさを抑えて軽くする
const isSmallDevice = matchMedia('(pointer: coarse)').matches;
const quality = isSmallDevice
  ? { textures: { minSize: 256, maxSize: 1024, pixelsPerMeter: 2.5 }, cacheBytes: 0.5e9, pixelRatio: 1.5, shadowSize: 2048 }
  : { textures: { minSize: 512, maxSize: 2048, pixelsPerMeter: 5 }, cacheBytes: 1.5e9, pixelRatio: 2, shadowSize: 4096 };

function createRenderer() {
  try {
    return new WebGLRenderer({ antialias: true });
  } catch (error) {
    $('title').textContent = area.title;
    $('status').textContent = 'このブラウザでは 3D を表示できません（WebGL が使えません）。別のブラウザか端末で開いてください。';
    throw error;
  }
}
const renderer = createRenderer();
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
document.body.prepend(renderer.domElement);

const scene = new Scene();
const HORIZON = '#c9dcea';
scene.fog = new Fog(HORIZON, 2500, 5500);
scene.add(new HemisphereLight('#e6f1ff', '#b3aa9c', 2.7));

const SHADOW_RANGE = 1600;
const sun = new DirectionalLight('#fff1dc', 2.3);
sun.position.set(1500, 2000, 1400); // 南東の空
sun.castShadow = true;
sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
sun.shadow.normalBias = 1;
Object.assign(sun.shadow.camera, {
  left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 100, far: 6000,
});
scene.add(sun);
scene.add(createSky({ horizon: HORIZON, zenith: '#3f83c4', sunDirection: sun.position, radius: 10000 }));

const camera = new PerspectiveCamera(45, innerWidth / innerHeight, 2, 12000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 30;
controls.maxDistance = 4000;
controls.maxPolarAngle = Math.PI / 2 - 0.03;

const frame = createFrame(area);

const flight = area.flight && createFlight(area.flight, frame.toLocal);

function startFlight() {
  flight.start(camera);
  controls.enabled = false;
  tilesets.forEach((tiles) => {
    tiles.setCamera(flight.scout);
    tiles.setResolutionFromRenderer(flight.scout, renderer);
  });
  flyButton.textContent = '止まる';
}

// 飛んでいる向きのまま、その場から自由に見られるようにする
function stopFlight() {
  if (!flight?.active) return;
  flight.stop();
  tilesets.forEach((tiles) => tiles.deleteCamera(flight.scout));
  camera.getWorldDirection(controls.target).multiplyScalar(400).add(camera.position);
  controls.target.y = Math.min(controls.target.y, camera.position.y - 20);
  controls.enabled = true;
  flyButton.textContent = '空を飛ぶ';
}

function setView(view) {
  stopFlight();
  frame.toLocal(...view.camera, camera.position);
  frame.toLocal(...view.target, controls.target);
  controls.update();
}

const dracoLoader = new DRACOLoader();
let tilesFailed = 0;
let shadowsDirty = false;
const tilesets = area.dataset_ids.map((id) => {
  const dataset = catalog.datasets.find((d) => d.id === id);
  if (!dataset) throw new Error(`データの一覧に ${id} がありません`);
  const tiles = new TilesRenderer(dataset.url);
  tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader, autoDispose: false }));
  tiles.registerPlugin(new ShrinkTexturesPlugin(quality.textures));
  // キャッシュは全 tileset で共有される
  tiles.lruCache.maxBytesSize = quality.cacheBytes;
  tiles.lruCache.minBytesSize = quality.cacheBytes * 0.75;
  // 画面の外の建物も残し、その影が消えないようにする
  tiles.displayActiveTiles = true;
  // 残したぶんを画面には描かないよう、three.js 側で画面の外を省く
  tiles.autoDisableRendererCulling = false;
  tiles.setCamera(camera);
  tiles.setResolutionFromRenderer(camera, renderer);
  frame.ecefToLocal.decompose(tiles.group.position, tiles.group.quaternion, tiles.group.scale);
  tiles.addEventListener('load-model', ({ scene: model }) => {
    model.traverse((mesh) => {
      if (!mesh.isMesh) return;
      // 元の値は金属の反射つきで、映り込む景色が無いと黒く沈む
      mesh.material.metalness = 0;
      mesh.material.roughness = 1;
      if (!mesh.material.map) mesh.material.color.set('#cfc9be'); // 画像の無い建物
      mesh.castShadow = mesh.receiveShadow = true;
    });
  });
  tiles.addEventListener('tile-visibility-change', () => { shadowsDirty = true; });
  tiles.addEventListener('load-error', ({ error }) => {
    console.warn(error);
    tilesFailed++;
  });
  scene.add(tiles.group);
  return tiles;
});

const HINT = isSmallDevice ? '1 本指で回転、2 本指で移動と拡大' : 'ドラッグで回転、右ドラッグで移動、ホイールで拡大';

let groundReady = false;
let groundFailed = 0;
createGround(area, frame.toLocal, { anisotropy: 4 })
  .then(({ group, failed }) => {
    scene.add(group);
    groundFailed = failed;
    shadowsDirty = true;
  })
  .catch((error) => {
    console.error(error);
    groundFailed++;
  })
  .finally(() => { groundReady = true; });

document.title = $('title').textContent = area.title;
const flyButton = document.createElement('button');
if (flight) {
  flyButton.id = 'fly';
  flyButton.textContent = '空を飛ぶ';
  flyButton.addEventListener('click', () => (flight.active ? stopFlight() : startFlight()));
  $('views').append(flyButton);
  // 画面に触れたら止める。先に止めてから、同じ操作を controls に渡す
  for (const type of ['pointerdown', 'wheel']) {
    renderer.domElement.addEventListener(type, stopFlight, { capture: true, passive: true });
  }
}
for (const view of area.views) {
  const button = document.createElement('button');
  button.textContent = view.name;
  button.addEventListener('click', () => setView(view));
  $('views').append(button);
}
const link = (text, href) => Object.assign(document.createElement('a'), { textContent: text, href, target: '_blank', rel: 'noopener' });
$('credit').append(
  '出典：', link(area.credit.text, area.credit.url),
  '、', link('地理院タイル（全国最新写真・標高タイル）', 'https://maps.gsi.go.jp/development/ichiran.html'),
  'を加工して作成',
);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  tilesets.forEach((tiles) => {
    tiles.setResolutionFromRenderer(camera, renderer);
    if (flight?.active) tiles.setResolutionFromRenderer(flight.scout, renderer);
  });
});

const countPending = () => tilesets.reduce((sum, { stats }) => sum + stats.queued + stats.downloading + stats.parsing, 0);
const isLoading = () => countPending() > 0 || !groundReady || tilesets.some((t) => !t.root);

function updateStatus() {
  const pending = countPending();
  const errors = tilesFailed + groundFailed;
  const memoryFull = tilesets.some(({ stats }) => stats.refused > 0);
  const loading = isLoading();
  const text = (loading ? `読み込み中…${pending ? `（建物 残り ${pending}）` : ''}` : flight?.active ? '画面に触れると、その場で止まります' : HINT)
    + (!loading && memoryFull ? '　メモリの上限のため、一部の建物を省いています' : '')
    + (errors ? `　読み込めなかったタイル：${errors}` : '');
  if ($('status').textContent !== text) $('status').textContent = text;
}

const SHADOW_INTERVAL = 500; // ms。飛んでいる間は建物の出入りが続くので、影の描き直しをまとめる
let shadowTime = -Infinity;

function renderFrame(now) {
  camera.updateMatrixWorld();
  tilesets.forEach((tiles) => tiles.update());
  if (shadowsDirty && now - shadowTime > SHADOW_INTERVAL) {
    renderer.shadowMap.needsUpdate = true;
    shadowsDirty = false;
    shadowTime = now;
  }
  updateStatus();
  renderer.render(scene, camera);
}

const measure = params.has('measure') ? createMeasure($('measure')) : null;
$('measure').hidden = !measure;

setView(area.views[0]);
if (flight && params.has('capture')) {
  // ?capture：外から時刻を指定して 1 コマずつ描く（画面の確認や動画の書き出し用）
  startFlight();
  globalThis.capture = {
    seconds: flight.length / flight.speed,
    isLoading,
    // 戻り値は、建物も影もそろった絵になったか
    draw(seconds) {
      const idle = !isLoading();
      flight.seek(seconds, camera);
      shadowTime = -Infinity; // 影の描き直しを後回しにしない
      renderFrame(performance.now());
      return idle && !isLoading() && !shadowsDirty;
    },
  };
} else {
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const seconds = Math.min((now - last) / 1000, 0.1); // 重いときは、飛ばずにゆっくり進む
    last = now;
    if (flight?.active) flight.update(seconds, camera);
    else controls.update();
    renderFrame(now);
    measure?.(now, {
      loading: isLoading(),
      flying: Boolean(flight?.active),
      memoryBytes: tilesets[0].lruCache.resourceTracker.getTotalBytes(), // 全 tileset で共有
    });
  });
}
