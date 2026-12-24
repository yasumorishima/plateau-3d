import {
  Color, DirectionalLight, Fog, HemisphereLight, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/three/plugins';
import { createFrame } from './frame.js';
import { ShrinkTexturesPlugin } from './ShrinkTexturesPlugin.js';
import { createGround } from './ground.js';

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
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
document.body.prepend(renderer.domElement);

const scene = new Scene();
scene.background = new Color('#c9dcea');
scene.fog = new Fog('#c9dcea', 2500, 5500);
scene.add(new HemisphereLight('#e6f1ff', '#a39a8c', 2.1));

const SHADOW_RANGE = 1600;
const sun = new DirectionalLight('#fff1dc', 2.6);
sun.position.set(1500, 2000, 1400); // 南東の空
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.normalBias = 1;
Object.assign(sun.shadow.camera, {
  left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 100, far: 6000,
});
scene.add(sun);

const camera = new PerspectiveCamera(45, innerWidth / innerHeight, 2, 12000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 30;
controls.maxDistance = 4000;
controls.maxPolarAngle = Math.PI / 2 - 0.03;

const frame = createFrame(area);

function setView(view) {
  frame.toLocal(...view.camera, camera.position);
  frame.toLocal(...view.target, controls.target);
  controls.update();
}

// スマホなどは画像を小さくしてメモリを抑える
const isSmallDevice = matchMedia('(pointer: coarse)').matches;
const quality = isSmallDevice ? { textureSize: 1024, cacheBytes: 0.5e9 } : { textureSize: 2048, cacheBytes: 1.5e9 };

const dracoLoader = new DRACOLoader();
let tilesFailed = 0;
const tilesets = area.dataset_ids.map((id) => {
  const dataset = catalog.datasets.find((d) => d.id === id);
  if (!dataset) throw new Error(`データの一覧に ${id} がありません`);
  const tiles = new TilesRenderer(dataset.url);
  tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader, autoDispose: false }));
  tiles.registerPlugin(new ShrinkTexturesPlugin({ maxSize: quality.textureSize }));
  // キャッシュは全 tileset で共有される
  tiles.lruCache.maxBytesSize = quality.cacheBytes;
  tiles.lruCache.minBytesSize = quality.cacheBytes * 0.75;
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
  tiles.addEventListener('tile-visibility-change', () => { renderer.shadowMap.needsUpdate = true; });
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
createGround(area, frame.toLocal, { anisotropy: renderer.capabilities.getMaxAnisotropy() })
  .then(({ group, failed }) => {
    scene.add(group);
    groundFailed = failed;
    renderer.shadowMap.needsUpdate = true;
  })
  .catch((error) => {
    console.error(error);
    groundFailed++;
  })
  .finally(() => { groundReady = true; });

document.title = $('title').textContent = area.title;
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
  tilesets.forEach((tiles) => tiles.setResolutionFromRenderer(camera, renderer));
});

function updateStatus() {
  const pending = tilesets.reduce((sum, { stats }) => sum + stats.queued + stats.downloading + stats.parsing, 0);
  const errors = tilesFailed + groundFailed;
  const memoryFull = tilesets.some(({ stats }) => stats.refused > 0);
  const loading = pending > 0 || !groundReady || tilesets.some((t) => !t.root);
  const text = (loading ? `読み込み中…${pending ? `（建物 残り ${pending}）` : ''}` : HINT)
    + (!loading && memoryFull ? '　メモリの上限のため、一部の建物を省いています' : '')
    + (errors ? `　読み込めなかったタイル：${errors}` : '');
  if ($('status').textContent !== text) $('status').textContent = text;
}

setView(area.views[0]);
renderer.setAnimationLoop(() => {
  controls.update();
  camera.updateMatrixWorld();
  tilesets.forEach((tiles) => tiles.update());
  updateStatus();
  renderer.render(scene, camera);
});
