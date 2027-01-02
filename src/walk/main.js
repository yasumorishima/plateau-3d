// 街を歩く画面（walk.html）。?area=<街>/<場所> で場所を選ぶ
import { SHADOW_LAYER } from './shadows.js';
import { isNarrow } from './width.js';
import { Color, DirectionalLight, Fog, HemisphereLight, MathUtils, Matrix4, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, Vector4, WebGLRenderer } from 'three';
import { createReach, REACH_MINUTES } from './reach.js';
import { DEEP, isOffRoad } from './field.js';
import { createRoute } from './route.js';
import { createFrame } from '../frame.js';
import { createMeasure } from '../measure.js';
import { createResolution } from '../resolution.js';
import { createSky, createSkyUniforms } from '../sky.js';
import { createNightUniforms } from '../windows.js';
import { lightAt } from './day.js';
import { createClouds } from './clouds.js';
import { createCenterLines, createFlood, createGround, createLampMap, createTint, createSurfaceUniforms, townBox } from './ground.js';
import { createFlight, loadRoofs } from './flight.js';
import { warmUp } from './fadeIn.js';
import { createOutside } from './outside.js';
import { createHero, HERO_HEIGHT } from './hero.js';
import { createInput } from './input.js';
import { createPanel, depthWords } from './panel.js';
import { startFurigana } from '../furigana.js';
import '../furigana.css';
import { createCars, createFlag, createLamps } from './things.js';
import { createBowlMesh, SEAT_PARTS, PITCH } from './bowl.js';
import { createSight } from './sight.js';
import { createRails, createStair, createWalkers } from './stairs.js';
import { createModelMesh, layFloors, loadModel, paveUnder } from './model.js';
import { createTiles, loadTilesets } from './tiles.js';
import { createTrees } from './trees.js';
import { loadTown } from './town.js';

const readings = import.meta.glob('../../areas/*/readings.json', { eager: true, import: 'default' }); // 地名や施設の名前の読み
const scenes = import.meta.glob('../../areas/*/walks/*/scene.json', { eager: true, import: 'default' });
const maps = import.meta.glob('../../areas/*/walks/*/map.json', { import: 'default' });
const skylines = import.meta.glob('../../areas/*/walks/*/skyline.bin', { eager: true, query: '?url', import: 'default' }); // 遠くの街の箱
const farTrees = import.meta.glob('../../areas/*/walks/*/far-trees.bin', { eager: true, query: '?url', import: 'default' }); // 範囲の外の木
const outsides = import.meta.glob('../../areas/*/walks/*/outside.json', { import: 'default' }); // 範囲のすぐ外の避難先
const toiletLists = import.meta.glob('../../areas/*/walks/*/toilets.json', { import: 'default' }); // 市の一覧に無い、公園のトイレ（OpenStreetMap）
const slopeLists = import.meta.glob('../../areas/*/walks/*/slopes.json', { import: 'default' }); // 続いた坂
const curbLists = import.meta.glob('../../areas/*/walks/*/curbs.json', { import: 'default' }); // 縁石のある所
const stairLists = import.meta.glob('../../areas/*/walks/*/steps.json', { import: 'default' }); // 街の階段（OpenStreetMap）
const traffics = import.meta.glob('../../areas/*/walks/*/traffic.json', { import: 'default' });
const images = import.meta.glob('../../areas/*/walks/*/*.png', { eager: true, query: '?url', import: 'default' });
const models = import.meta.glob('../../areas/*/walks/*/model.bin', { eager: true, query: '?url', import: 'default' }); // 模型から作った、建物の外側の形
const lists = import.meta.glob('../../areas/*/walks/*/tilesets.bin', { eager: true, query: '?url', import: 'default' }); // 縮めたタイルの一覧
const catalogs = import.meta.glob('../../areas/*/datasets_*.json', { import: 'default' });
const DEFAULT_AREA = 'yokohama/kannai';

const params = new URLSearchParams(location.search);
const folderOf = (id) => `../../areas/${id.replace('/', '/walks/')}`;
// URL の値はそのまま使わず、用意してある場所の一覧から選ぶ
const folders = Object.keys(scenes).map((path) => path.replace(/\/scene\.json$/, ''));
const folder = folders.find((path) => path === folderOf(params.get('area') ?? DEFAULT_AREA)) ?? folderOf(DEFAULT_AREA);
const [city, place] = folder.replace('../../areas/', '').split('/walks/');
const areaId = `${city}/${place}`;
const walk = scenes[`${folder}/scene.json`];

const SPEED = 9; // m/秒。いちばん速く走ったとき（街を見て回りやすいよう、本当の歩く速さより速くしてある）
// 手助けが要る人といっしょに避難するときの速さ（0.53 m/秒）。横浜市の地震被害想定（2026 年 10 月、手法編 4 章）の値
const SLOW_WALK = 0.53 * 60; // m/分
const REAL_WALK = 80; // m/分。道のりを、ふつうに歩いたときの時間に直す
const ARRIVE = 7; // m。旗にこれだけ近づいたら着いたとみなす
const RISE_SECONDS = 6; // 水が想定の高さまで上がる時間（見せるための演出で、実際の速さではない）
const VEHICLES_PER_CAR = 40; // 画面の車 1 台が表す、1 時間あたりの台数
const STAMPS_KEY = `plateau-3d/stamps/${areaId}`;

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const panel = createPanel(walk, Boolean(walk.model || walk.toilet?.parks || stairLists[`${folder}/steps.json`]));
startFurigana(document.body, document.querySelectorAll('.furigana'), readings[`../../areas/${city}/readings.json`]);

const isSmallDevice = matchMedia('(pointer: coarse)').matches;
const quality = isSmallDevice
  ? { pixelRatio: 1.5, shadowSize: 2048, reach: 1, flyReach: 1.5, flyFar: 1250, cacheBytes: 0.35e9, sharpRange: Infinity, roughWalls: [{ minSize: 256, maxSize: 1024, pixelsPerMeter: 16 }], thingRange: 65, wallRange: 340, wallError: 32, leaves: 90, wall: { minSize: 256, maxSize: 2048, pixelsPerMeter: 40 }, thing: { minSize: 64, maxSize: 512, pixelsPerMeter: 60 } }
  : { pixelRatio: 2, shadowSize: 4096, reach: 1, flyReach: 1.5, flyFar: 1690, cacheBytes: 1.2e9, sharpRange: 80, roughWalls: [{ minSize: 256, maxSize: 2048, pixelsPerMeter: 16, until: 250 }, { minSize: 256, maxSize: 1024, pixelsPerMeter: 8 }], thingRange: 110, wallRange: 900, wallError: 16, leaves: 150, wall: { minSize: 256, maxSize: 4096, pixelsPerMeter: 60 }, thing: { minSize: 64, maxSize: 1024, pixelsPerMeter: 100 } };

let renderer;
try {
  renderer = new WebGLRenderer({ antialias: true });
} catch (error) {
  panel.fail('このブラウザでは 3D を表示できません（WebGL が使えません）。別のブラウザか端末で開いてください。');
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(stage.clientWidth, stage.clientHeight);
// 手前から順に描き、隠れる所の計算を省く（three.js のふつうの並びは、材質の番号が先）
renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder
  || kindOf(a.material) - kindOf(b.material) || a.z - b.z || a.id - b.id);
const kindOf = ({ userData, id }) => userData.kind ?? id;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
stage.prepend(renderer.domElement);

const scene = new Scene();
scene.fog = new Fog('#fff', 250, 1100);
const ambient = new HemisphereLight();
const sun = new DirectionalLight();
const SHADOW_RANGE = 110; // m
sun.castShadow = true;
sun.shadow.mapSize.setScalar(quality.shadowSize);
sun.shadow.normalBias = 0.12;
Object.assign(sun.shadow.camera, { left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 10, far: 900 });
sun.shadow.camera.layers.enable(SHADOW_LAYER);
const skyUniforms = createSkyUniforms();
const surfaceUniforms = { ...skyUniforms, ...createSurfaceUniforms(), clearTo: { value: new Vector4() } };
const clouds = createClouds(2900);
const fill = new DirectionalLight(); // 太陽の反対側から、影の面を起こす
const sky = createSky(skyUniforms, 3000);
scene.add(ambient, sun, sun.target, fill, sky, clouds.mesh);

const NEAR = 0.3; // m
const camera = new PerspectiveCamera(55, stage.clientWidth / stage.clientHeight, NEAR, 4000);
// 振り向いたときに建物が欠けないよう、タイルは画面より広い範囲で読む
const loadCamera = new PerspectiveCamera();
function followCamera() {
  loadCamera.copy(camera, false);
  loadCamera.clearViewOffset();
  loadCamera.zoom = 0.6;
  loadCamera.updateProjectionMatrix();
  loadCamera.updateMatrixWorld();
}
followCamera();

const frame = createFrame(walk);
const nightUniforms = createNightUniforms();
let failed = 0;
let shadowsDirty = true;
const cannotLoad = (error) => { panel.fail('街のデータを読み込めませんでした。通信を確かめて、開き直してください。'); throw error; };
const model = models[`${folder}/model.bin`] && await loadModel(models[`${folder}/model.bin`], walk.model.bowl).catch(cannotLoad);
const list = lists[`${folder}/tilesets.bin`];
const tilesets = createTiles({
  walk,
  model,
  tilesets: list ? await loadTilesets(list).catch(() => ({})) : {}, // 読めなければ、配信元の一覧を使う
  catalog: await catalogs[`../../areas/${city}/${walk.datasets_file}`](),
  frame,
  camera: loadCamera,
  renderer,
  quality,
  uniforms: surfaceUniforms,
  nightUniforms,
  onChange: () => { shadowsDirty = true; },
  onError: () => { failed++; },
});
tilesets.forEach((tiles) => scene.add(tiles.group));
const buildingTiles = tilesets.slice(0, walk.buildings.length);

const [map, traffic, outside = [], stairs = [], parkToilets = [], curbs = [], slopes] = await Promise.all([maps[`${folder}/map.json`](), traffics[`${folder}/traffic.json`]?.(), outsides[`${folder}/outside.json`]?.(), stairLists[`${folder}/steps.json`]?.(), toiletLists[`${folder}/toilets.json`]?.(), curbLists[`${folder}/curbs.json`]?.(), slopeLists[`${folder}/slopes.json`]?.()]);
const outsideSpots = outside.map((spot) => ({ ...spot, kind: 'shelter' }));
// 範囲の外の避難先へ出て行く、範囲の端の所。道すじでは、ここを行き先として案内する（beyond は、そこから先の道のり m）
const gateSpots = outsideSpots.filter(({ unsure }) => !unsure).flatMap(({ gates, ...spot }) => gates.map(([x, z, beyond]) => ({ ...spot, x, z, beyond })));
const town = await loadTown({ groundUrl: images[`${folder}/ground.png`], waterUrl: images[`${folder}/water.png`], landUrl: images[`${folder}/land.png`], map, stairs, curbs, slopes })
  .catch(cannotLoad);
if (model) {
  for (const kind of ['trees', 'lamps']) map[kind] = map[kind].filter(([x, z]) => !model.isBody(x, z));
  paveUnder(model, town);
}

const lamps = createLamps(map.lamps, town);
const cars = createCars(map.roads, town), lines = createCenterLines(town, map.roads);
surfaceUniforms.lampMap.value = createLampMap(town, map.lamps);
surfaceUniforms.townBox.value.copy(townBox(town));
const ground = createGround(town, {
  bounds: walk.bounds, toLocal: frame.toLocal, uniforms: surfaceUniforms, anisotropy: 8, onError: () => { failed++; },
});
const trees = createTrees(map.trees, town, { leaves: quality.leaves, uniforms: surfaceUniforms });
scene.add(ground.mesh, lines.group, lamps.mesh, cars.group, trees.group);
const floods = walk.water.map((_, i) => createFlood(town, i, surfaceUniforms));
floods.forEach(({ mesh }) => scene.add(mesh));
const bowlMesh = model?.bowl ? createBowlMesh(model.bowl, walk.model.bowl, surfaceUniforms) : null; // 球場の客席とグラウンド
const LAND_OPACITY = { walk: 0.2, bird: 0.45 }; // 歩く高さでは、街が実物らしく見えるように薄くする
const modelStairs = model ? [...(walk.model.stairs ?? []).map(createStair), ...(model.bowl?.cuts.flatMap(({ shape }) => shape ?? []) ?? [])] : [], onStairs = createWalkers(modelStairs);
let footRise = 0; // m。階段の上で、足もとを床の表からずらす高さ
let sightOf = null, clear = 1; // 模型の壁にさえぎられずに見える割合
const tint = createTint(town, LAND_OPACITY.walk);
scene.add(tint.group);
if (model) {
  const shell = createModelMesh(model, surfaceUniforms), walls = [shell];
  scene.add(shell);
  if (model.bowl) {
    scene.add(bowlMesh.group);
    walls.push(...bowlMesh.stands);
  }
  sightOf = createSight(walls, (mesh, point) => !SEAT_PARTS.includes(mesh.geometry.attributes.part?.getX(point)));
  layFloors(model, town);
  if (modelStairs.length) scene.add(createRails(modelStairs, surfaceUniforms)); // 細いので、視線の壁には入れない
}

// ---- 主人公
const hero = createHero();
const roofs = images[`${folder}/roofs.png`] && await loadRoofs(images[`${folder}/roofs.png`], town).catch(cannotLoad);
const flight = roofs ? createFlight(town, roofs) : null; // 屋根の表が無い場所では、飛べない
scene.add(hero.group);
// カモメに当たる夜の照明。街灯は足もとから 9 m の高さまで、球場は客席の上の 50 m まで
const LAMP = new Color(1.0, 0.78, 0.52), FLOODLIGHT = new Color(0.95, 1.0, 1.05);
function nightGlow({ x, y, z }) {
  const { data, width, height } = surfaceUniforms.lampMap.value.image, above = Math.max(0, y - town.heightAt(x, z));
  const column = Math.floor(x - town.left), row = Math.floor(z - town.top);
  const lamp = column >= 0 && row >= 0 && column < width && row < height ? data[row * width + column] / 255 * Math.max(0, 1 - above / 9) : 0;
  const bowl = model?.bowl;
  let stadium = 0;
  if (bowl) {
    const turn = bowl.turnOf(x, z), far = bowl.farOf(x, z), edge = bowl.first + bowl.rows * PITCH, cut = bowl.cutAt(turn, far);
    if (!cut || !bowl.isCovered(cut, turn, far)) stadium = (1 - MathUtils.smoothstep(far, edge, edge + 20)) * (1 - MathUtils.smoothstep(above, 50, 80));
  }
  return LAMP.clone().multiplyScalar(lamp * 0.7).add(FLOODLIGHT.clone().multiplyScalar(stadium * 0.55)).multiplyScalar(surfaceUniforms.night.value);
}
const at = new Vector3(), aim = new Vector3();
{
  const start = frame.toLocal(...walk.start.at, 0), toward = frame.toLocal(...walk.start.toward, 0);
  at.set(start.x, town.heightAt(start.x, start.z), start.z);
  aim.copy(toward);
}
let heading = Math.atan2(-(aim.x - at.x), -(aim.z - at.z)); // 0 は北向き。左回りが正
hero.group.rotation.y = heading;
const view = { yaw: heading, pitch: 0.24, distance: 8, bird: false, range: null }; // range は、上から見るうちの、歩いて着ける範囲を見る見方。'here'（いまいる所から）か 'town'（街ぜんたい）
let walked = 0; // m。水を出してからの道のり
let edgeTime = -Infinity;

// ---- 行き先の旗
const stamped = new Set((() => { try { return JSON.parse(localStorage.getItem(STAMPS_KEY)) ?? []; } catch { return []; } })());
const spots = [
  ...map.stamps.map((spot) => ({ ...spot, kind: 'stamp', flag: createFlag('#ff6f91', 'stamp') })),
  ...map.shelters.map((spot) => ({ ...spot, kind: 'shelter', flag: createFlag('#28b487', 'shelter') })),
  ...map.supplies.map((spot) => ({ ...spot, kind: 'supply', flag: createFlag('#2f8fe0', 'supply') })),
  ...[...map.toilets, ...parkToilets].map((spot) => ({ ...spot, kind: 'toilet', flag: createFlag('#9a78e0', 'toilet') })),
  ...(map.hospitals ?? []).map((spot) => ({ ...spot, kind: 'hospital', flag: createFlag('#ffb300', 'hospital') })),
  ...map.open.map((spot) => ({ ...spot, kind: 'open', flag: createFlag('#7cc243', 'open') })),
];
for (const spot of spots) {
  spot.flag.group.position.set(spot.x, town.heightAt(spot.x, spot.z), spot.z);
  scene.add(spot.flag.group);
}
// 行き先までの道すじ
let isGentle = false; // 避ける道を、坂も避けた道に替えているか
let paths = {}, path = null, routeMode = 'near', routeAt = null; // routeAt は、道すじをたどり直した所
const route = createRoute(town, () => { routeAt = null; });
scene.add(route.mesh);
let goalKey = '';
const isTsunami = () => walk.water[waterIndex]?.id === 'tsunami'; // 津波は川をのぼるので、なるべく橋を渡らない
function refreshRoute() {
  const goals = goalsNow(), gates = gatesNow();
  const key = [...goals, ...gates].map(({ name }) => name).join('/') + goalKind + waterIndex + quake;
  if (key === goalKey) return;
  goalKey = key;
  paths = {};
  path = null;
  isGentle = false;
  route.setGoals(goals, { shake: { wall: true }, after: { narrow: true } }[quake] ?? (waterIndex >= 0 ? { water: waterIndex } : slopes ? { slope: true } : null), gates.map(({ x, z, beyond }) => [x, z, beyond]), isTsunami());
}
// 行き先や見方を選んだら、道すじの進む方（上から見るときは行き先の方）へ、視点を回す
const isCalm = matchMedia('(prefers-reduced-motion: reduce)');
const LOOK_AHEAD = 10; // m。道すじのこの先へ向く。14 m では、足元ですぐ曲がる所で、初めの矢印が画面の外に出ることがあった
let isTurnWanted = false, turnTo = null;
function faceRoute() {
  if (view.range || flight?.isFlying) return; // 範囲を見る間は、向きを変えない
  isTurnWanted = true;
  turnTo = null;
  routeAt = null;
}
const yawTo = (x, z) => Math.atan2(-(x - at.x), -(z - at.z));

// ---- 歩いて着ける範囲（ゆっくり歩く速さで）
const REACH_LIMITS = REACH_MINUTES.map((minutes) => minutes * SLOW_WALK);
const REACH_MOVE = 10; // m。これだけ動いたら、範囲を作り直す
const reachArea = createReach(town, surfaceUniforms, REACH_LIMITS);
let reachAt = null, isReachWaiting = false;
async function updateReach() {
  if (view.range === 'town') { updateTown(); return; }
  const key = `${waterIndex}/${quake}`;
  if (!view.range || isReachWaiting || reachAt?.key === key && Math.hypot(reachAt.x - at.x, reachAt.z - at.z) < REACH_MOVE) return;
  isReachWaiting = true;
  reachAt = { x: at.x, z: at.z, key };
  const avoid = quake === 'after' ? { narrow: true } : waterIndex >= 0 ? { water: waterIndex } : null;
  const tables = await route.askReach(at.x, at.z, REACH_LIMITS.at(-1), avoid);
  isReachWaiting = false;
  if (view.range === 'here' && key === `${waterIndex}/${quake}`) { reachArea.show(tables); reachAt.done = true; countReach(); }
}
// 街ぜんたい：いちばん近い行き先までの遠さ。行き先・災害・時刻で、案内する行き先が変わったら作り直す
async function updateTown() {
  const goals = goalsNow(), others = outsideSpots.filter((spot) => spot.kind === goalKind && isOpen(spot));
  const beyond = others.filter(({ unsure }) => !unsure), unsure = others.filter((spot) => spot.unsure);
  const key = `town/${isTsunami()}/${[...goals, ...others].map(({ name }) => name).join('/')}`;
  if (isReachWaiting || reachAt?.key === key) return;
  isReachWaiting = true;
  reachAt = { key };
  const table = await route.askAround(goals, REACH_LIMITS.at(-1), beyond.flatMap(({ gates }) => gates), isTsunami());
  const maybe = isKnown() ? await route.askAround([], REACH_LIMITS.at(-1), unsure.flatMap(({ gates }) => gates), isTsunami()) : null;
  isReachWaiting = false;
  if (view.range === 'town') panel.setTown(reachArea.showTown(table, maybe), goalKind, beyond.length, isKnown());
}
const isKnown = () => goalKind === 'shelter' && outside.length > 0; // 範囲の外まで調べてあるのは、避難先だけ
const goalsNow = () => spots.filter((spot) => spot.kind === goalKind && isOpen(spot));
const gatesNow = () => gateSpots.filter((spot) => spot.kind === goalKind && isOpen(spot));
function countReach() {
  if (view.range !== 'here' || !reachAt?.done) return;
  const far = (which) => goalsNow().map(({ x, z }) => reachArea.metersTo(x, z, which)), all = far('all'), clean = far('clean');
  const counts = REACH_LIMITS.map((limit) => clean.filter((meters) => meters <= limit).length);
  const caution = quake === 'after' ? 'narrow' : waterIndex >= 0 ? 'water' : null;
  panel.setReach(caution ? [...counts, all.filter((meters, i) => meters < Infinity && clean[i] === Infinity).length] : counts, goalKind, caution, isKnown());
}
// 街ぜんたいの地図で、さわった所の近くの道に立ち、そこから行き先までの道すじを上から見る
const TAP_NEAR = 40; // m。スマホの幅では 1 px が約 4 m なので、指のずれの分も含めて探す
const ray = new Raycaster(), tapped = new Vector2(), level = new Plane(new Vector3(0, 1, 0));
function standOn(px, py) {
  if (view.range !== 'town' || !ready || panel.isOpen()) return;
  ray.setFromCamera(tapped.set(px / stage.clientWidth * 2 - 1, 1 - py / stage.clientHeight * 2), camera);
  level.constant = -at.y;
  const hit = ray.ray.intersectPlane(level, new Vector3()), street = hit && route.streetNear(Math.round(hit.x), Math.round(hit.z), TAP_NEAR);
  if (!street) { tapMissAt = performance.now(); return; }
  at.set(street[0], town.heightAt(...street), street[1]);
  height = at.y;
  walked = 0;
  setBird(true);
  faceRoute();
}
// ---- 空を飛ぶ
const LANDING = [120, 420]; // m。降りる道を探す広さ。近くに無ければ（海の上など）、広げて探す
const HINT_TIME = 6000; // ms
const TELL_TIME = 3500, WARN_TIME = 9000; // ms
let around = null, aroundMesh = null, updateAround = null, farTreeCount = 0, boxCount = 0, paintedCount = 0, boxesNear = null; // 範囲の外の地面。初めて飛び立つときか、範囲の端に近づいたときに読む
const EDGE_NEAR = 100; // m。歩いていて範囲の端がこれより近いと、外の地面も見える
function showAround() {
  const toEdge = Math.min(at.x - town.left, town.left + town.width - at.x, at.z - town.top, town.top + town.height - at.z);
  const isWanted = Boolean(flight?.isFlying) || ready && !view.bird && toEdge < EDGE_NEAR;
  if (isWanted) around ??= createOutside(town, { bounds: walk.bounds, toLocal: frame.toLocal, uniforms: surfaceUniforms, nightUniforms, treesUrl: farTrees[`${folder}/far-trees.bin`], skylineUrl: skylines[`${folder}/skyline.bin`], onError: () => { failed++; } }).then(({ group, trees, boxes, paintedBoxes, boxesNear: countNear, spare, update }) => { boxCount = boxes; paintedCount = paintedBoxes; boxesNear = countNear; scene.add(group); aroundMesh = group; updateAround = update; farTreeCount = trees; if (!boxes) return; buildingTiles.forEach((tiles) => tiles.fadeIn.prepare({ renderer, scene, camera })); spare.setMatrixAt(0, new Matrix4().setPosition(camera.getWorldDirection(new Vector3()).multiplyScalar(20).add(camera.position))); warmUp(spare, 1, { renderer, scene, camera }); });
  if (aroundMesh) aroundMesh.visible = isWanted;
  if (isWanted) updateAround?.(camera, scene.fog.far, buildingTiles);
}
let flySince = -Infinity, noticeAt = { text: '', until: -Infinity };
const tell = (text, isStrong = false) => { noticeAt = { text, isStrong, until: performance.now() + (isStrong ? WARN_TIME : TELL_TIME) }; };
// 災害を選ぶと枠をしまうので、枠の中にあった大事な一言を、しばらく上に出す
const warn = (text) => { if (text && panel.isClosed()) tell(text, true); else noticeAt.until = -Infinity; };
function setFly(on) {
  if (!ready || on === flight.isFlying) return;
  if (!on) { land(); return; }
  if (town.roomAt(at.x, at.z)) { tell('屋根の下です。ひらけた所で飛べます'); return; }
  setAuto(false);
  setBird(false);
  flight.start({ x: at.x, y: hero.group.position.y, z: at.z }, heading);
  Object.assign(view, { pitch: 0.24, distance: Math.max(view.distance, 9) });
  turnTo = null;
  isTurnWanted = false;
  path = null;
  route.mesh.visible = false;
  panel.setRoutes(null);
  panel.setFly(true);
  tilesets.forEach((tiles) => tiles.setFlying(true));
  quality.reach = quality.flyReach; // 高い所からは遠くまで見えるので、建物を読む範囲を広げる
  flySince = performance.now();
}
function land() {
  if (flight.isLanding) return;
  const { x, z, heading: way } = flight.at;
  const ahead = [x - Math.sin(way) * 30, z - Math.cos(way) * 30];
  // 球場の上では、グラウンドや客席に降りる
  const street = [ahead, [x, z]].find(([px, pz]) => town.isArena(px, pz) && !town.roomAt(px, pz) && !town.isRim(px, pz))
    ?? LANDING.map((radius) => route.streetNear(...ahead.map(Math.round), radius)).find(Boolean);
  if (!street) { tell('降りられる道を探しています。少し進んでから、もう一度押してください'); return; }
  const y = town.heightAt(...street), [sx, sz] = street;
  flight.land({ x: sx, y, z: sz, way: openWay(sx, sz, Math.atan2(x - sx, z - sz)) });
}
// 降りたとき壁に向かないよう、OPEN m 先まで歩ける向きのうち、飛んできた向きにいちばん近いものを選ぶ
const OPEN = 14;
function openWay(x, z, way) {
  let best = way, longest = 0;
  for (let k = 0; k < 24; k++) {
    const turn = way + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.PI / 12, here = { x, z };
    let far = 0;
    for (; far < OPEN; far += 0.5) {
      const nx = here.x - Math.sin(turn) * 0.5, nz = here.z - Math.cos(turn) * 0.5;
      if (!town.canStep(here, nx, nz) || town.isBuilding(nx - Math.sin(turn) * 0.5, nz - Math.cos(turn) * 0.5)) break;
      Object.assign(here, { x: nx, z: nz });
    }
    if (far > longest) { longest = far; best = turn; }
    if (far >= OPEN) break;
  }
  return best;
}
function endFlight() {
  flight.stop();
  route.mesh.visible = true;
  routeAt = null;
  tilesets.forEach((tiles) => tiles.setFlying(false));
  quality.reach = 1;
  walked = 0;
  inside = null;
  panel.setFly(false);
  faceRoute();
}
// 地図のような見方へ切り替えるときは、すぐ近くの道に降りたことにする
function landNow() {
  if (!flight?.isFlying) return;
  const street = LANDING.map((radius) => route.streetNear(Math.round(at.x), Math.round(at.z), radius)).find(Boolean);
  if (street) at.set(street[0], town.heightAt(...street), street[1]);
  height = at.y;
  endFlight();
}

let tapMissAt = -Infinity, townSince = -Infinity;
function setBird(bird, range = null) {
  view.bird = bird;
  view.range = range;
  if (range === 'town') { view.yaw = 0; turnTo = null; townSince = performance.now(); } // 北を上にして、街ぜんたいを収める
  reachArea.show(null);
  reachAt = null;
  tint.show(range ? null : { shake: 'wall', after: 'land' }[quake]);
  tint.setOpacity(LAND_OPACITY[bird ? 'bird' : 'walk']);
  tilesets.forEach(({ group }) => { group.visible = !range; }); // 範囲は、建物に隠れないように地図のように見せる
  spots.forEach(({ flag }) => flag.setMapLook(range ? RANGE_SCALE : 1));
  clouds.mesh.visible = sky.visible = !range; // 雲や空の丸い天井より上から見る。空の代わりに、地平線の色で塗る
  camera.near = range ? 40 : NEAR; // 高い所からでも、水と地面の前後がちらつかないように
  applyLight();
  panel.markBird(bird, range);
  refreshFlags();
  centerView();
}

let hour = 10;
let dayKind = 'weekday';
let goalKind = 'stamp';
let inside = null; // いま着いている旗（離れるまで、同じ案内を出さない）

// ---- 水
let waterIndex = -1;
let rise = 0;
const depthNow = (x, z) => town.depthAt(x, z, waterIndex) * rise;

let quake = null; // 地震のどの場面を選んでいるか。'shake'（揺れ：落ちてくる物）か 'after'（揺れの後：液状化と狭い道）。水の想定とは、どちらか片方だけ
// index は水の種類の番号。-1 は水なし
function setWater(index, scene = null) {
  if ((index < 0 && !scene) !== (waterIndex < 0 && !quake)) routeMode = 'near'; // 災害で選んだ道の選び方を、坂の少ない道へ引き継がない（逆も）
  waterIndex = index;
  quake = scene;
  tint.show(view.range ? null : { shake: 'wall', after: 'land' }[quake]);
  rise = 0;
  walked = 0;
  floods.forEach(({ mesh }, i) => { mesh.visible = i === index; });
  setGoal(quake === 'shake' ? 'open' : index < 0 && !quake ? 'stamp' : 'shelter');
  panel.markHazard(quake ?? index);
  panel.showQuake(quake);
  panel.setWarning(walk.water[index]?.warning);
}
// 避難場所は、選んだ災害の種類で指定されていて、選んだ時刻に受け入れている所だけを案内する（災害を選んでいないときは、種類を問わない）
function isOpen(spot) {
  if (spot.kind === 'stamp') return !stamped.has(spot.name);
  if (spot.kind !== 'shelter') return true;
  const hazard = quake ? walk.land.id : walk.water[waterIndex]?.id;
  return (!hazard || spot.for.includes(hazard)) && isWithinHours(spot);
}
function isWithinHours({ open }) {
  if (!open) return true;
  const [from, to] = open[dayKind] ?? [0, 0];
  return hour >= from && hour < to;
}
function refreshFlags() {
  for (const spot of spots) {
    spot.flag.setDone(!isOpen(spot) || spot.kind !== goalKind);
    // 旗が重なる所では、いまの行き先の旗だけを立てる。広い所と病院の旗は、行き先に選んだときだけ
    spot.flag.group.visible = spot.kind === goalKind || !view.range && !['open', 'hospital'].includes(spot.kind) && !spots.some((other) => other.kind === goalKind && Math.hypot(other.x - spot.x, other.z - spot.z) < ARRIVE);
  }
  panel.setStamps(stamped.size, map.stamps.length);
  refreshRoute();
  if (view.range) countReach();
}
function setGoal(kind) {
  goalKind = kind;
  panel.markGoal(kind);
  refreshFlags();
}
const nearestGoal = (x, z) => spots.filter((spot) => spot.kind === goalKind && isOpen(spot))
  .map((spot) => ({ spot, distance: Math.hypot(spot.x - x, spot.z - z) }))
  .sort((a, b) => a.distance - b.distance)[0];

// 道すじに、着く所・途中でいちばん深い水・深い水を歩く長さ・狭い道を歩く長さ・建物に近い所を歩く長さ・車道や車道らしい所を歩く長さを書きそえる
function measurePath(found) {
  if (!found) return null;
  const { points } = found;
  let deepest = town.depthAt(...points[0], waterIndex), deep = 0, narrow = 0, wall = 0, road = 0, off = 0, stairs = 0, slope = 0;
  for (let i = 1; i < points.length; i++) {
    const [px, pz] = points[i - 1], [qx, qz] = points[i], length = Math.hypot(qx - px, qz - pz), steps = Math.ceil(length);
    for (let k = 1; k <= steps; k++) {
      const x = px + (qx - px) * k / steps, z = pz + (qz - pz) * k / steps, depth = town.depthAt(x, z, waterIndex);
      deepest = Math.max(deepest, depth);
      if (depth >= DEEP) deep += length / steps;
      if (isNarrow(town.widthAt(x, z))) narrow += length / steps;
      if (town.isNearWall(x, z)) wall += length / steps;
      const cell = town.cellAt(x, z);
      if (town.slopes[cell]) slope += length / steps;
      if (town.isOnSteps(x, z) || town.isStair(x, z)) stairs += length / steps;
      if (town.carriage[cell]) road += length / steps;
      else if (isOffRoad(town.kinds[cell])) off += length / steps;
    }
  }
  const [x, z] = points.at(-1), farTo = (spot) => Math.hypot(spot.x - x, spot.z - z);
  // 同じ端の所から何か所かへ行けるときは、その先がいちばん近い所
  const goal = [...goalsNow(), ...gatesNow()].sort((a, b) => Math.round(farTo(a) - farTo(b)) || (a.beyond ?? 0) - (b.beyond ?? 0))[0];
  return { ...found, meters: found.meters + (goal.beyond ?? 0), goal, deepest, deep, narrow, wall, road, off, stairs, slope };
}
// 避ける道を出すのは、避けたいもの（caution）がはっきり減り、車道らしい所や道でない土地が増えないときだけ。ほかでは近い道をそのまま使う
// 近い道の行き先が範囲の外のときは、近い道の長さが途中までしか分からないので、比べずに出す
// 離れて歩く道（wall）は、遠回りが見合うときだけ：近い道の 1.5 倍までで、建物の近くを歩く長さが減る分の 3 倍まで
const isTooFar = (near, careful) => careful.meters > near.meters * 1.5 || careful.meters - near.meters > (near.wall - careful.wall) * 3;
const isWorthIt = (near, careful, caution) => near.goal.beyond || !(caution === 'wall' && isTooFar(near, careful)) && careful.road - near.road <= 15 && careful.off - near.off <= 15
  && (near[caution] - careful[caution] >= 20 || caution === 'deep' && near.deepest - careful.deepest >= 0.2 && careful.deep - near.deep <= 15);
// 避ける道と同じくらい安全で、坂が 20 m 以上減り、遠回りが 50 m までなら、坂も避けた道（gentle）に替える。一度替えたら、少しでも坂が減る間はそのまま（歩くうちに行ったり来たりしない）
function pickGentle(careful, gentle, caution) {
  isGentle = gentle[caution] <= careful[caution] + 1 && gentle.deepest <= careful.deepest + 0.05 && gentle.road <= careful.road + 5 && gentle.off <= careful.off + 5
    && gentle.meters <= careful.meters + 50 && careful.slope - gentle.slope >= (isGentle ? 1 : 20);
  return isGentle ? gentle : careful;
}
// 道すじを、少し歩くか見方を変えるたびにたどり直して、地面に矢印を並べる
function updateRoute() {
  if (flight?.isFlying) return; // 空では、行き先への向きと、まっすぐの距離だけを出す
  const flooded = waterIndex >= 0 ? `${waterIndex}/${Math.round(rise * 4)}` : '';
  if (routeAt && Math.hypot(routeAt.x - at.x, routeAt.z - at.z) < 1.5 && routeAt.bird === view.bird && routeAt.range === view.range && routeAt.flooded === flooded) return;
  routeAt = { x: at.x, z: at.z, bird: view.bird, range: view.range, flooded };
  const caution = { shake: 'wall', after: 'narrow' }[quake] ?? (waterIndex >= 0 ? 'deep' : slopes ? 'slope' : null), hasChoice = caution !== null;
  paths = { near: measurePath(route.find('near', at.x, at.z, LOOK_AHEAD)), careful: hasChoice ? measurePath(route.find('careful', at.x, at.z, LOOK_AHEAD)) : null };
  const gentle = caution === 'deep' || caution === 'narrow' ? measurePath(route.find('gentle', at.x, at.z, LOOK_AHEAD)) : undefined;
  if (gentle === null) paths.careful = null; // 坂も避けた表を作っている間は、まだ選ばない
  else if (gentle && paths.careful) paths.careful = Object.assign(pickGentle(paths.careful, gentle, caution), { plain: isGentle ? paths.careful : undefined });
  if (paths.near && paths.careful && !isWorthIt(paths.near, paths.careful, caution)) paths.careful = paths.near;
  path = paths[routeMode] ?? paths.near;
  if (!hasChoice || caution === 'slope' && (!paths.careful || paths.careful === paths.near)) panel.setRoutes(null); // 坂は、避けられる所でだけ選べるようにする
  else if (paths.near && paths.careful) panel.setRoutes(paths, routeMode, caution); // 作っている間は、前の値を出しておく
  route.draw(path, { size: view.range ? 22 : view.bird ? 7 : 1.3, spacing: view.range ? 44 : view.bird ? 16 : 3.5, heightOf: (x, z, isHigh) => town.heightAt(x, z, isHigh) + depthNow(x, z) + 0.12 });
  if (isTurnWanted && path && (!hasChoice || paths[routeMode])) {
    isTurnWanted = false;
    turnTo = view.bird ? yawTo(path.goal.x, path.goal.z) : yawTo(...path.ahead);
  }
}

function arrive(spot) {
  if (spot.beyond) {
    const [x, z] = spot.at;
    panel.showOutside({ name: spot.name, hours: spot.hours, meters: spot.beyond, minutes: spot.beyond / SLOW_WALK, way: yawTo(x, z) });
    return;
  }
  const depths = walk.water.map(({ name }, i) => ({ name, depth: town.depthAt(spot.x, spot.z, i) }));
  if (spot.kind === 'stamp') {
    const isNew = !stamped.has(spot.name);
    stamped.add(spot.name);
    try { localStorage.setItem(STAMPS_KEY, JSON.stringify([...stamped])); } catch { /* 保存できないブラウザでは、閉じるまで覚えておく */ }
    refreshFlags();
    panel.showStamp({ name: spot.name, depths, isNew, land: town.landAt(spot.x, spot.z), count: stamped.size, total: map.stamps.length });
  } else if (spot.kind === 'supply') panel.showSupply({ name: spot.name, equipment: spot.equipment, depths });
  else if (spot.kind === 'toilet') panel.showToilet(spot);
  else if (spot.kind === 'open') panel.showOpen({ name: spot.name, depths });
  else if (spot.kind === 'hospital') panel.showHospital({ ...spot, others: hospitalsFrom(spot) });
  else {
    panel.showShelter({
      name: spot.name,
      building: spot.building && { hours: spot.hours, isOpen: isWithinHours(spot), hour, dayKind },
      depths,
      allowed: [...walk.water, { id: walk.land.id, name: walk.land.hazard }].map(({ id, name }) => ({ name, ok: spot.for.includes(id) })),
      walked: waterIndex >= 0 && walked > 30 ? { meters: walked, minutes: walked / REAL_WALK } : null,
    });
  }
}

// ほかの災害時救急病院（範囲のすぐ外も）を、spot から近い順に
function hospitalsFrom(spot) {
  const outer = (walk.hospital.outside ?? []).map(({ name, at: [lon, lat] }) => ({ name, isOutside: true, ...frame.toLocal(lon, lat, 0) }));
  return [...map.hospitals, ...outer].filter(({ name }) => name !== spot.name)
    .map(({ name, isOutside, x, z }) => ({ name, isOutside, meters: Math.hypot(x - spot.x, z - spot.z), way: Math.atan2(spot.x - x, spot.z - z) }))
    .sort((a, b) => a.meters - b.meters);
}

// ---- 時刻と車
function setHour(next, kind) {
  hour = next;
  dayKind = kind;
  applyLight();
  const [vehicles, large] = traffic?.[dayKind][hour] ?? [0, 0];
  cars.setCount(Math.round(vehicles / VEHICLES_PER_CAR), Math.round(large / VEHICLES_PER_CAR));
  panel.setHour(hour, dayKind, traffic && { vehicles, from: traffic.from, to: traffic.to });
  refreshFlags(); // 受け入れ時間で、案内する避難先が変わる
}
// 時刻の明るさにする。範囲を地図のように見る間は、読みやすいように昼の明るさにする
const MAP_HOUR = 11;
function applyLight() {
  const light = lightAt(view.range ? MAP_HOUR : hour);
  scene.fog.color.copy(light.horizon);
  renderer.setClearColor(light.horizon);
  skyUniforms.skyHorizon.value.copy(light.horizon);
  skyUniforms.skyZenith.value.copy(light.zenith);
  skyUniforms.skyGlow.value.copy(light.glow).multiplyScalar(light.glowStrength);
  skyUniforms.skyGlowPower.value = light.glowPower;
  clouds.uniforms.cloudColor.value.copy(light.sky).lerp(light.horizon, 0.35).multiplyScalar(1 - 0.75 * light.night);
  clouds.uniforms.strength.value = 0.85 - 0.5 * light.night;
  fill.color.copy(light.fill);
  fill.intensity = light.fillPower;
  ambient.color.copy(light.sky);
  ambient.groundColor.copy(light.ground);
  ambient.intensity = light.skyPower;
  sun.color.copy(light.sun);
  sun.intensity = light.sunPower;
  const azimuth = light.azimuth * MathUtils.DEG2RAD, altitude = light.altitude * MathUtils.DEG2RAD;
  skyUniforms.sunDirection.value.set(Math.sin(azimuth) * Math.cos(altitude), Math.sin(altitude), -Math.cos(azimuth) * Math.cos(altitude));
  fill.position.copy(skyUniforms.sunDirection.value).multiply(new Vector3(-1, 0.6, -1));
  surfaceUniforms.night.value = light.night;
  nightUniforms.windowLight.value = light.night * 1.0;
  nightUniforms.streetGlow.value = light.night * 0.3;
  cars.setNight(light.night);
  lamps.setNight(light.night);
  shadowsDirty = true;
}

panel.connect({
  setHour, setAuto,
  setWater(index) { setAuto(false); setWater(index); faceRoute(); warn(walk.water[index]?.warning); },
  setQuake(scene) { setAuto(false); setWater(-1, scene); faceRoute(); warn(scene === 'shake' && '揺れている間は歩かず、頭を守ります。'); },
  setGoal(kind) { setAuto(false); setGoal(kind); faceRoute(); },
  setRouteMode(mode) { routeMode = mode; faceRoute(); },
  setBird(bird) { setBird(bird); faceRoute(); },
  setFly,
  setRange(range) { setAuto(false); landNow(); setBird(Boolean(range), range); faceRoute(); },
  isReady: () => ready,
});
const input = createInput(stage, $('stick'), { isPad: panel.isPad, onTouch: panel.setTouch, onTap: standOn });
setAuto(false);
panel.markBird(false, null);
panel.setFly(flight ? false : null);
setWater(-1);
setHour(hour, dayKind);
faceRoute(); // 始めから、道すじの方を向く

// ---- 毎コマ
// 矢印の道を自動で歩く。指を離したまま、街を見て回れる
let isAuto = false, stuckFor = 0;
let centre = null, closeFor = 0; // 自動で歩くとき、引っかかったら戻る所と、道すじにぴったり沿って進む残りの長さ m
function setAuto(on) {
  centre = null;
  isAuto = on;
  stuckFor = 0;
  panel.setAuto(on);
}
const AUTO_PACE = 0.5; // いちばん速く走るときに対する速さ
const LEAD = 1.5; // m。道すじの、これだけ先へ向かって進む
// 道すじの、いまの所から lead m 先の点
function pointAhead(points, lead) {
  let best = { off: Infinity };
  for (let i = 1; i < points.length; i++) {
    const [px, pz] = points[i - 1], dx = points[i][0] - px, dz = points[i][1] - pz;
    const t = MathUtils.clamp(((at.x - px) * dx + (at.z - pz) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const off = Math.hypot(at.x - px - dx * t, at.z - pz - dz * t);
    if (off < best.off) best = { off, i, x: px + dx * t, z: pz + dz * t };
  }
  let { i, x, z } = best;
  for (; i < points.length; i++) {
    const [qx, qz] = points[i], length = Math.hypot(qx - x, qz - z);
    if (length >= lead) return [x + (qx - x) * lead / length, z + (qz - z) * lead / length];
    lead -= length;
    [x, z] = points[i];
  }
  return [x, z];
}
function moveAlong(seconds) {
  if (!path || panel.isOpen()) return 0;
  const total = SPEED * AUTO_PACE * (depthNow(at.x, at.z) > 0.3 ? 0.55 : 1) * (view.bird ? 3 : 1) * seconds;
  const steps = Math.ceil(total / 0.4), step = total / steps;
  let moved = 0, direction = heading;
  for (let i = 0; i < steps; i++) {
    if (Math.hypot(path.points.at(-1)[0] - at.x, path.points.at(-1)[1] - at.z) < 0.2) break;
    // 先の点へ向かう。段差の角で引っかかったら、いるマスの真ん中へ戻って道すじを引き直し、しばらくは道すじにぴったり沿って進む
    if (centre && Math.hypot(centre[0] - at.x, centre[1] - at.z) < 0.05) {
      centre = null;
      closeFor = 3;
      routeAt = null;
      updateRoute();
      if (!path) break;
    }
    const [x, z] = centre ?? pointAhead(path.points, closeFor > 0 ? 0.3 : LEAD), length = Math.hypot(x - at.x, z - at.z);
    const dx = (x - at.x) * Math.min(1, step / length), dz = (z - at.z) * Math.min(1, step / length);
    direction = yawTo(x, z);
    // 道すじは歩ける所だけを通るので、壁ぎわで体の幅が当たるときも、足もとが歩ければ進む
    // 足もとが段差で進めないときは、横へすべらない。階段の折り返しですべると、来た方へ戻って行ったり来たりする
    const isOpen = town.canStep(at, at.x + dx, at.z + dz);
    const next = isOpen || centre ? [[dx, dz], [dx, 0], [0, dz]].find(([mx, mz]) => Math.hypot(mx, mz) > step * 0.05 && canStand(at.x + mx, at.z + mz)) ?? (isOpen ? [dx, dz] : null) : null;
    if (!next && !centre) { centre = [Math.floor(at.x) + 0.5, Math.floor(at.z) + 0.5]; continue; }
    closeFor -= step;
    if (!next) break;
    at.x += next[0];
    at.z += next[1];
    town.settle(at.x, at.z);
    moved += Math.hypot(...next);
  }
  stuckFor = moved < total * 0.2 ? stuckFor + seconds : 0;
  if (stuckFor > 2) setAuto(false);
  walked += moved;
  heading += wrap(direction - heading) * Math.min(1, seconds * 8);
  if (!view.bird && performance.now() - lookTime > AUTO_LOOK) view.yaw += wrap(heading - view.yaw) * Math.min(1, seconds * 1.5);
  return moved / seconds;
}
const AUTO_LOOK = 5000; // ms。自動で歩く間は、見回したあと、これだけ待ってから前へ向き直る
function move(seconds) {
  const { x, y } = panel.isOpen() ? { x: 0, y: 0 } : input.move();
  if (flight?.isFlying) {
    if (panel.isOpen()) return 0; // 案内を読む間は、その場で待つ
    flight.update(seconds, { x, y });
    const { x: fx, z: fz, heading: way, speed } = flight.at;
    at.set(fx, 0, fz);
    heading = way;
    if (!flight.isFlying) endFlight();
    if (performance.now() - lookTime > 1500) view.yaw += wrap(heading - view.yaw) * Math.min(1, seconds * 2.2);
    return speed;
  }
  const strength = Math.min(1, Math.hypot(x, y));
  if (strength < 0.08) return isAuto ? moveAlong(seconds) : 0;
  if (isAuto) setAuto(false);
  const depth = depthNow(at.x, at.z);
  const speed = SPEED * strength * (depth > 0.3 ? 0.55 : 1) * (view.bird ? 3 : 1);
  const direction = view.yaw + Math.atan2(-x, y);
  // 速いときも壁をすり抜けないよう、少しずつ進む。ぶつかったら、進める向きにすべる
  const total = speed * seconds, steps = Math.ceil(total / 0.4);
  let moved = 0;
  for (let i = 0; i < steps; i++) {
    const dx = -Math.sin(direction) * total / steps, dz = -Math.cos(direction) * total / steps;
    const next = [[dx, dz], [dx, 0], [0, dz]].find(([mx, mz]) => canStand(at.x + mx, at.z + mz));
    if (!next) break;
    at.x += next[0];
    at.z += next[1];
    town.settle(at.x, at.z);
    moved += Math.hypot(...next);
  }
  if (!moved && !town.isInside(at.x - Math.sin(direction) * 2, at.z - Math.cos(direction) * 2)) edgeTime = performance.now();
  walked += moved;
  heading += wrap(direction - heading) * Math.min(1, seconds * 10);
  if (!view.bird && performance.now() - lookTime > 1500) view.yaw += wrap(heading - view.yaw) * Math.min(1, seconds * 0.9) * (y > -0.3 ? 1 : 0);
  return moved / seconds;
}
const BODY = 0.45; // m。主人公の横幅の半分
const canStand = (x, z) => town.canStep(at, x, z)
  && [[BODY, 0], [-BODY, 0], [0, BODY], [0, -BODY]].every(([dx, dz]) => !town.isBuilding(x + dx, z + dz));
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

let lookTime = -Infinity;
const focus = new Vector3(), wanted = new Vector3();
let reach = view.distance;
let height = at.y;
let heroSize = 1, seat = null, cut = 0; // 街の中での主人公の大きさと、客席で見下ろす角度・距離、切り取って見る度合い（0〜1）
const ROOMY = 5.5, HERO_LEAST = 0.3; // m。カメラがこれより近いと主人公を小さくする／いちばん小さくしたときの割合
const SEAT_PITCH = 1.4; // ラジアン。客席でいちばん上から見下ろす角度
const SEAT_BACKS = [1, 0.7, 0.45]; // 見えないときに試す、主人公までの距離の割合
const TIGHT = 3; // m。球場の中や屋根の下で、後ろにこれより下がれないときは、天井と手前の壁を切り取って上から見る
const CUT = { pitch: 1.25, back: 6, above: 0.1, size: 0.65 }; // above は頭のどれだけ上から見せるか（m）、size は主人公の大きさ
let overStairs = 0; // m。階段で、カメラを上げる高さ
const sightEnd = new Vector3(), feet = new Vector3();
// 客席では、後ろの段や壁にぶつかって寄る代わりに、頭も足もともさえぎられなくなるまで上から見る。どの角度でも見えないときは null
function freeSeat() {
  const dx = Math.sin(view.yaw), dz = Math.cos(view.yaw);
  // 手前の足もと（尾の下）。後ろの段の上に出す
  const step = town.heightAt(at.x + dx * 0.6, at.z + dz * 0.6);
  feet.set(at.x + dx * 0.6, Math.max(at.y, Math.min(step, at.y + 1)) + 0.35, at.z + dz * 0.6);
  for (const share of SEAT_BACKS) {
    const back = view.distance * share;
    for (let pitch = Math.max(view.pitch, 0.1); ; pitch = Math.min(pitch + 0.1, SEAT_PITCH)) {
      const flat = Math.cos(pitch) * back, rise = Math.sin(pitch) * back;
      sightEnd.set(focus.x + dx * flat, focus.y + rise, focus.z + dz * flat);
      let isFree = true;
      for (let t = 0.2; t <= 1.01 && isFree; t += 0.1) {
        const x = focus.x + dx * flat * t, z = focus.z + dz * flat * t, y = focus.y + rise * t, room = town.roomAt(x, z);
        isFree = town.heightAt(x, z) + 0.6 < y && !(room && y > town.heightAt(x, z) + room - 0.3);
      }
      if (isFree && (!sightOf || sightOf(focus, sightEnd) === 1 && sightOf(feet, sightEnd) === 1)) return { pitch, back };
      if (pitch >= SEAT_PITCH) break;
    }
  }
  return null;
}
// いまの向きのまま、さえぎられずに後ろへ下がれる長さ（m）
function roomBehind() {
  const flat = Math.cos(view.pitch) * view.distance;
  sightEnd.set(focus.x + Math.sin(view.yaw) * flat, focus.y + Math.sin(view.pitch) * view.distance, focus.z + Math.cos(view.yaw) * flat);
  return sightOf ? sightOf(focus, sightEnd) * view.distance : view.distance;
}
function placeCamera(seconds, now) {
  const { x, y, zoom } = input.takeLook();
  if (x || y) { lookTime = now; turnTo = null; }
  view.yaw -= x * 0.0055;
  if (turnTo !== null) {
    const rate = isCalm.matches ? 1 : Math.min(1, seconds * 5);
    view.yaw += wrap(turnTo - view.yaw) * rate;
    if (!isAuto) heading += wrap(turnTo - heading) * rate;
    if (Math.abs(wrap(turnTo - view.yaw)) < 0.01) turnTo = null;
  }
  view.pitch = MathUtils.clamp(view.pitch + y * 0.004, -0.12, 1.2);
  view.distance = MathUtils.clamp(view.distance * Math.exp(zoom * 0.001), 4, 26);
  height += (at.y + (depthNow(at.x, at.z) > 1 ? depthNow(at.x, at.z) - 0.75 : 0) - height) * Math.min(1, seconds * 8);
  if (view.range === 'town') focus.set(town.left + town.width / 2, height, town.top + town.height / 2);
  else focus.set(at.x, height + HERO_HEIGHT * (view.bird ? 1 : 1.15 * heroSize), at.z);
  const isFlying = Boolean(flight?.isFlying);
  if (isFlying) { height = flight.at.y; focus.y = height + 1.3; }
  const isSeated = !view.bird && !isFlying && town.isArena(at.x, at.z) && !town.roomAt(at.x, at.z);
  const lifted = isSeated ? freeSeat() : null, ease = Math.min(1, seconds * 5);
  const isCut = !lifted && !view.bird && !isFlying && (isSeated || Boolean(town.roomAt(at.x, at.z))) && (isSeated || roomBehind() < TIGHT);
  const target = lifted ?? (isCut ? CUT : null);
  cut = isCut ? cut + (1 - cut) * ease : 0;
  if (!target) seat = null;
  else {
    seat ??= { pitch: view.pitch, back: view.distance };
    seat.pitch += (target.pitch - seat.pitch) * ease;
    seat.back += (target.back - seat.back) * ease;
  }
  const pitch = view.range ? 1.45 : view.bird ? 1.1 : seat?.pitch ?? view.pitch;
  const back = view.range ? rangeBack : view.bird ? 260 : seat?.back ?? view.distance;
  const dx = Math.sin(view.yaw) * Math.cos(pitch), dz = Math.cos(view.yaw) * Math.cos(pitch);
  // 後ろに建物があるときは、その手前まで寄る
  let free = back;
  if (!view.bird && !isFlying && !target) {
    for (let d = 0.8; d <= back; d += 0.4) {
      // 客席へ抜ける口の壁も、建物と同じに見る
      const cx = focus.x + dx * d, cz = focus.z + dz * d;
      if (town.isBuilding(cx, cz) || town.isArena(cx, cz) && town.heightAt(cx, cz) > focus.y + Math.sin(pitch) * d + 2.5 || isSeated && (!town.isArena(cx, cz) || town.roomAt(cx, cz))) { // 客席の外の壁の向こうや、屋根のある口の中へも出ない
        free = Math.max(isSeated ? 0.8 : 1.6, d - 0.7); break; }
    }
  }
  reach = free < reach ? free : reach + (free - reach) * Math.min(1, seconds * 3);
  wanted.set(focus.x + dx * reach, focus.y + Math.sin(pitch) * reach + (isSeated ? Math.max(0, back - reach) * 0.15 : 0), focus.z + dz * reach); // 客席で寄った分は、上から見る
  wanted.y = Math.max(wanted.y, town.heightAt(wanted.x, wanted.z) + (town.isArena(wanted.x, wanted.z) && !town.roomAt(wanted.x, wanted.z) ? 1.5 : 0.6), town.heightAt(wanted.x, wanted.z) + depthNow(wanted.x, wanted.z) + 0.4);
  const ceiling = town.roomAt(wanted.x, wanted.z);
  if (isFlying && town.isBuilding(wanted.x, wanted.z)) wanted.y = Math.max(wanted.y, flight.roofAt(wanted.x, wanted.z) + 1.5);
  if (ceiling && !view.bird && !isFlying && !target) wanted.y = Math.min(wanted.y, town.heightAt(wanted.x, wanted.z) + ceiling - 0.4); // 上の客席の中に入らない
  // 階段を下りるときは、後ろの段や床に足もとが隠れない高さまで上がる
  let least = 0;
  if (!view.bird && !isFlying && !ceiling && town.isStair(at.x, at.z)) for (let t = 0.2; t <= 1; t += 0.1) least = Math.max(least, at.y + (town.heightAt(at.x + (wanted.x - at.x) * t, at.z + (wanted.z - at.z) * t) + 0.3 - at.y) / t - wanted.y);
  overStairs += (Math.min(least, reach) - overStairs) * Math.min(1, seconds * 4);
  wanted.y += overStairs;
  // 主人公との間に模型の壁があるときは、その手前まで寄る
  if (sightOf && !view.bird && !isFlying && !isCut) {
    const long = focus.distanceTo(wanted), seen = sightOf(focus, wanted), open = seen < 1 ? Math.max(seen - 0.4 / long, Math.min(seen * 0.8, 1 / long)) : 1;
    clear = open < clear ? open : clear + (open - clear) * Math.min(1, seconds * 3);
    wanted.lerpVectors(focus, wanted, clear);
  } else clear = 1;
  camera.position.copy(wanted);
  // 後ろに下がれない所では、主人公を小さくして、画面をふさがないようにする
  const near = view.bird || isFlying ? 1 : isCut ? CUT.size : MathUtils.clamp(wanted.distanceTo(focus) / Math.min(view.distance, ROOMY), HERO_LEAST, 1);
  heroSize += (near - heroSize) * Math.min(1, seconds * 6);
  camera.lookAt(focus);
  const nearCut = isCut && cut > 0.5 ? Math.max(NEAR, wanted.distanceTo(focus) - CUT.above) : NEAR;
  if (!view.range && Math.abs(camera.near - nearCut) > 0.01) { camera.near = nearCut; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
  // 読む範囲の端が、霧に溶けるようにする
  scene.fog.near = view.range ? camera.far : quality.wallRange * (view.bird ? 0.75 : isFlying ? 0.6 : 0.35);
  scene.fog.far = view.range ? camera.far * 2 : isFlying && boxCount ? quality.flyFar : quality.wallRange * 1.25 * quality.reach;
}

// カメラから主人公までの線に、車（半分の長さ 3 m ほど）がかかるか
const CAR_REACH = 3.4; // m
function blocksView(x, z) {
  if (view.bird || flight?.isFlying) return false;
  const { x: cx, z: cz } = camera.position, dx = at.x - cx, dz = at.z - cz;
  const t = MathUtils.clamp(((x - cx) * dx + (z - cz) * dz) / (dx * dx + dz * dz || 1), 0, 0.9);
  return Math.hypot(x - cx - dx * t, z - cz - dz * t) < CAR_REACH;
}

const SHADOW_MOVE = 25; // m。これだけ歩いたら、影の範囲を動かす
const SHADOW_INTERVAL = 600; // ms
let shadowTime = -Infinity;
function updateShadows(now) {
  if (Math.hypot(at.x - sun.target.position.x, at.z - sun.target.position.z) > SHADOW_MOVE) shadowsDirty = true;
  if (!shadowsDirty || now - shadowTime < SHADOW_INTERVAL) return;
  sun.target.position.copy(at);
  sun.position.copy(skyUniforms.sunDirection.value).multiplyScalar(450).add(at);
  trees.castAround(at.x, at.z, SHADOW_RANGE * 1.5);
  renderer.shadowMap.needsUpdate = true;
  shadowsDirty = false;
  shadowTime = now;
}

const countPending = () => tilesets.reduce((sum, { stats }) => sum + stats.queued + stats.downloading + stats.parsing, 0);
let photoReady = false;
ground.ready.then(() => { photoReady = true; });
const isLoading = () => !photoReady || tilesets.some((tiles) => !tiles.root) || countPending() > 0;
let ready = false;
const openedAt = performance.now();
const READY_WAIT = 25_000; // ms。通信が遅くても、これより長くは待たせない
const READY_RANGE = 300; // m。ここまでの建物・道・信号がそろったら歩き出せる。その先は、歩きながら読む
const LOADED = 4, FAILED = -1; // 3d-tiles-renderer の loadingState
// radius m までで、まだ出せないタイルの数。読むタイルが決まる前は Infinity
function countWaiting(radius) {
  let waiting = 0, used = 0;
  for (const tiles of tilesets) {
    if (!tiles.root) return Infinity;
    tiles.traverse((tile) => {
      if (!tile.traversal?.used || !tile.traversal.isLeaf || !tile.content) return;
      used++;
      const { loadingState } = tile.internal;
      if (loadingState !== LOADED && loadingState !== FAILED && tile.traversal.distanceFromCamera < radius) waiting++;
    });
  }
  return used ? waiting : Infinity;
}

const HUD_INTERVAL = 120; // ms
let hudTime = -Infinity;
function updateHud(now) {
  if (now - hudTime < HUD_INTERVAL) return;
  hudTime = now;
  if (!ready && (photoReady && countWaiting(READY_RANGE) === 0 || now - openedAt > READY_WAIT)) { ready = true; panel.ready(); }
  if (!ready) { const left = countWaiting(READY_RANGE); panel.loading(left === Infinity ? countPending() : left); }
  const depth = town.depthAt(at.x, at.z, waterIndex), isFlying = Boolean(flight?.isFlying);
  panel.setDepth(waterIndex < 0 || isFlying ? null : { depth, words: depthWords(depth) });
  if (isFlying) panel.setLand(null);
  else if (quake === 'shake') panel.setWall(town.isNearWall(at.x, at.z));
  else panel.setLand(quake ? town.landAt(at.x, at.z) : null, town.widthAt(at.x, at.z));
  updateRoute();
  updateReach();
  const nearest = path ? null : nearestGoal(at.x, at.z); // 道すじが出る前や、道から離れた所では、まっすぐの距離を出す
  const spot = path?.goal ?? nearest?.spot;
  const [ax, az] = path?.ahead ?? [spot?.x, spot?.z];
  const meters = path?.meters ?? nearest?.distance;
  panel.setGoal(spot && {
    name: spot.name,
    isOutside: !!spot.beyond,
    isRoute: !!path,
    hasStairs: path?.stairs > 0,
    slope: path?.slope ?? 0,
    distance: meters,
    minutes: meters / REAL_WALK,
    slowMinutes: goalKind === 'shelter' ? meters / SLOW_WALK : undefined,
    deepest: waterIndex >= 0 ? path?.deepest : undefined,
    isWaterCut: Boolean(aroundMesh?.visible) && waterIndex >= 0,
    angle: wrap(view.yaw - yawTo(ax, az)),
  }, goalKind);
  panel.setNotice(failed ? `読み込めなかったタイル：${failed}` : now < noticeAt.until ? noticeAt.text : isFlying && flight.isTurning ? 'ここが端です。内側へ曲がります' : isFlying && now - flySince < HINT_TIME ? '左右で曲がる、上下で高さを変える' : now - edgeTime < 2500 ? 'ここが端です。この先へは行けません' : view.range !== 'town' ? '' : now - tapMissAt < 2500 ? '近くに、歩ける道がありません' : now - townSince < 5000 ? '道をさわると、そこに立ちます' : '', !failed && now < noticeAt.until && noticeAt.isStrong);
}

// 上から見ているあいだ、行き先の名前と道のりを、旗の所か、旗のある側の画面の端に出す
const point = new Vector3();
function onScreen(x, y, z) {
  point.set(x, y, z).project(camera);
  return point.z < 1 ? { x: (point.x + 1) / 2 * stage.clientWidth, y: (1 - point.y) / 2 * stage.clientHeight } : null;
}
function updateTag() {
  const hereAt = view.bird ? onScreen(at.x, at.y + HERO_HEIGHT * (view.range ? 15 : 4.5), at.z) : null; // 上から見るときは 9 倍の大きさなので、その真ん中
  panel.setHere(hereAt);
  if (!view.bird || view.range === 'town' || !path || panel.isOpen()) { panel.setTag(null); return; }
  const { goal, meters } = path;
  panel.setTag({
    name: goal.beyond ? `${goal.name}（地図の外）` : goal.name, meters, kind: goal.kind, angle: wrap(view.yaw - yawTo(goal.x, goal.z)),
    seen: onScreen(goal.x, town.heightAt(goal.x, goal.z), goal.z), hero: onScreen(at.x, at.y, at.z),
  });
}

const measure = params.has('measure') ? createMeasure($('measure')) : null;
$('measure').hidden = !measure;
const fitResolution = createResolution(renderer);
let last = performance.now(), wasArena = false;
renderer.setAnimationLoop((now) => {
  const seconds = MathUtils.clamp((now - last) / 1000, 0.001, 0.25);
  last = now;
  surfaceUniforms.time.value = clouds.uniforms.time.value = now / 1000;
  clouds.mesh.position.set(at.x, 0, at.z);
  const speed = move(seconds);
  const beside = flight?.isFlying ? null : onStairs.besideRail(at.x, at.z);
  if (beside) { // 真ん中の手すりは通り抜けない
    at.x += (beside[0] - at.x) * Math.min(1, seconds * 12);
    at.z += (beside[1] - at.z) * Math.min(1, seconds * 12);
  }
  town.settle(at.x, at.z, flight?.isFlying || undefined); // 飛んでいる間は、上の床を地面とみる
  at.y = town.heightAt(at.x, at.z);
  const isArena = town.isArena(at.x, at.z) && !flight?.isFlying;
  if (isArena && !wasArena) tell('球場の中。ふだんは自由に入れません');
  wasArena = isArena;
  if (waterIndex >= 0) {
    rise = Math.min(1, rise + seconds / RISE_SECONDS);
    floods[waterIndex].rise.value = MathUtils.smoothstep(rise, 0, 1);
  }
  const size = view.range ? 30 : view.bird ? 9 : heroSize;
  hero.group.position.copy(at);
  // 床の表は 1 m ごとなので、階段では足もとを段の角の線に合わせる
  const foot = view.bird || flight?.isFlying ? null : onStairs.footAt(at.x, at.z);
  footRise += ((foot ?? at.y) - at.y - footRise) * Math.min(1, seconds * 12);
  hero.group.position.y += footRise;
  const isFlying = Boolean(flight?.isFlying);
  if (isFlying) hero.group.position.y = flight.at.y;
  hero.glow.lerp(nightGlow(hero.group.position), Math.min(1, seconds * 5));
  hero.group.rotation.y = heading;
  hero.group.scale.setScalar(size);
  surfaceUniforms.clearTo.value.set(at.x, hero.group.position.y + HERO_HEIGHT * size * 0.5, at.z, view.bird || view.range || isFlying ? 0 : size * 1.1);
  hero.setShade(skyUniforms.sunDirection.value, 1 - surfaceUniforms.night.value);
  hero.update(seconds, { speed: view.bird ? speed / 3 : speed, depth: depthNow(at.x, at.z) / size, time: now / 1000, flight: isFlying ? flight.pose(now / 1000) : undefined });
  cars.update(seconds, at, (x, z) => depthNow(x, z) > 0.1, blocksView, camera);
  spots.forEach(({ flag }) => flag.spin(now / 1000));
  if (ready && !panel.isOpen() && !isFlying) {
    // 自動で歩く間は、通りすがりの旗では止まらない
    const exits = path?.goal.beyond ? [path.goal] : [];
    const near = [...spots, ...exits].filter((spot) => (spot.flag?.group.visible ?? true) && (!isAuto || spot.kind === goalKind) && Math.hypot(spot.x - at.x, spot.z - at.z) < ARRIVE)
      .sort((a, b) => (b.kind === goalKind) - (a.kind === goalKind))[0];
    if (near && near !== inside) {
      if (near.kind === goalKind && isOpen(near)) setAuto(false);
      arrive(near);
    }
    // 範囲を見る間は、いる所の旗を隠すことがある。街に戻ったときに同じ案内を出さないよう、離れるまで覚えておく
    inside = near ?? (view.range && inside && Math.hypot(inside.x - at.x, inside.z - at.z) < ARRIVE ? inside : null);
  }
  placeCamera(seconds, now);
  followCamera();
  showAround();
  trees.update(camera);
  ground.update(camera.position);
  lines.update(camera.position);
  bowlMesh?.update(camera.position);
  if (!view.range) tilesets.forEach((tiles) => tiles.update());
  buildingTiles.forEach((tiles) => { tiles.updatePhotos(); tiles.fadeIn.update(now, Boolean(aroundMesh?.visible) && boxCount > 0); });
  updateShadows(now);
  updateHud(now);
  updateTag();
  fitResolution(now, speed > 0);
  renderer.render(scene, camera);
  measure?.(now, { loading: isLoading(), flying: speed > 0, memoryBytes: tilesets[0].lruCache.resourceTracker?.getTotalBytes?.() ?? 0 });
});

const RANGE_SCALE = 24; // 範囲を見るときの、旗の大きさ
const RANGE_MOST = 3500; // m
let rangeBack = 900; // m。範囲を見るときの、カメラまでの距離
// 主人公が、下の枠に隠れない所の真ん中に来るように、写す範囲をずらす
function centerView() {
  const width = Math.max(1, stage.clientWidth), tall = Math.max(1, stage.clientHeight);
  const { x, y, wide, high } = panel.freeCenter(view.bird, view.range);
  // 遠い方の範囲が、枠に隠れない所に収まる高さ
  if (view.range) rangeBack = Math.min(RANGE_MOST, (view.range === 'town' ? Math.max(town.width, town.height) / 2 : REACH_LIMITS.at(-1)) * tall / Math.min(wide, high) / Math.tan(camera.fov / 2 * MathUtils.DEG2RAD));
  camera.aspect = width / tall;
  camera.setViewOffset(width, tall, width / 2 - x, tall / 2 - y, width, tall);
}
centerView();
{
  const watcher = new ResizeObserver(centerView);
  for (const id of ['dock', 'goal']) watcher.observe($(id));
}
new ResizeObserver(() => {
  const width = Math.max(1, stage.clientWidth), tall = Math.max(1, stage.clientHeight);
  centerView();
  renderer.setSize(width, tall);
  tilesets.forEach((tiles) => tiles.setResolutionFromRenderer(loadCamera, renderer));
}).observe(stage);

// ?capture：外から場所や向きを決める（画面の確認用）
if (params.has('capture')) {
  globalThis.capture = {
    hasAround: () => Boolean(aroundMesh?.visible), // 範囲の外の地面が出ているか
    treeCount: map.trees.length,
    farTreeCount: () => farTreeCount,
    boxCount: () => boxCount, // 遠くの街の箱
    fades: () => buildingTiles.map((tiles) => tiles.fadeIn.counts()), // 箱から本物に、点々で替わっている途中のタイルの数と、これまでの数
    paintedCount: () => paintedCount, // そのうち、写真の色が付いたもの
    fogFar: () => scene.fog.far,
    coarseBuildings: (radius) => buildingTiles.reduce((sum, tiles) => sum + tiles.countCoarse(radius), 0), // radius m までで、距離のわりに、写真がまだ粗い建物のタイルの数
    // radius m までで、要るのに読まれていない建物のタイルの数。読み込みが止まったあとも残るなら、記憶の上限に達している
    missingBuildings(radius) {
      let count = 0;
      for (const tiles of buildingTiles) tiles.traverse((tile) => { if (tile.traversal?.used && tile.traversal.isLeaf && tile.content && !tiles.lruCache.has(tile) && tile.traversal.distanceFromCamera < radius) count++; });
      return count;
    },
    // 主人公が画面に写っている画素の数。いるときといないときを描いて比べる
    heroPixels() {
      const gl = renderer.getContext(), { drawingBufferWidth: wide, drawingBufferHeight: tall } = gl;
      const [shown, hidden] = [true, false].map((isShown) => {
        hero.group.visible = isShown;
        renderer.render(scene, camera);
        const pixels = new Uint8Array(wide * tall * 4);
        gl.readPixels(0, 0, wide, tall, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return pixels;
      });
      hero.group.visible = true;
      let count = 0;
      for (let i = 0; i < shown.length; i += 4) if (Math.abs(shown[i] - hidden[i]) + Math.abs(shown[i + 1] - hidden[i + 1]) + Math.abs(shown[i + 2] - hidden[i + 2]) > 24) count++;
      return count;
    },
    countWaiting,
    boxesNear: (x, z, radius) => boxesNear?.(x, z, radius), // まだ本物の建物が届かず、箱で出している数
    // 写真の無い建物で、色の違いの種類がいくつあるか
    plainKinds: () => {
      const marks = new Set();
      tilesets[0].group.parent.traverse(({ geometry, material }) => {
        if (!material?.vertexColors || geometry?.attributes.color?.itemSize !== 4) return;
        const { array } = geometry.attributes.color;
        for (let i = 3; i < array.length; i += 4) if (array[i]) marks.add(array[i]);
      });
      return marks.size;
    },
    spots: spots.map(({ name, kind, x, z, open }) => ({ name, kind, x, z, open })),
    exits: gateSpots.filter(isWithinHours).map(({ name, x, z, beyond }) => ({ name, x, z, beyond })),
    townBox: { left: town.left, top: town.top, width: town.width, height: town.height },
    isLoading,
    putFlight(place) { flight.put(place); view.yaw = heading = flight.at.heading; },
    flight: () => flight && { ...flight.at, isFlying: flight.isFlying, isLanding: flight.isLanding, isTurning: flight.isTurning, roof: flight.roofAt(at.x, at.z), ground: town.heightAt(at.x, at.z), isInWall: town.isBuilding(at.x, at.z) && flight.roofAt(at.x, at.z) > flight.at.y },
    state: () => ({ x: at.x, y: at.y, z: at.z, heading, depth: depthNow(at.x, at.z), rise, stamps: stamped.size, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }),
    // isHigh は、床が 2 つある所で上の床に立つか
    place(x, z, yaw, pitch = view.pitch, distance = view.distance, isHigh = false) {
      town.settle(x, z, town.hasUpper(x, z) ? isHigh : undefined);
      routeAt = null;
      at.set(x, town.heightAt(x, z), z);
      Object.assign(view, { yaw, pitch, distance });
      heading = yaw;
      lookTime = performance.now();
      isTurnWanted = false;
      turnTo = null;
    },
    onScreen: (x, z) => onScreen(x, town.heightAt(x, z) + depthNow(x, z), z),
    isBuilding: town.isBuilding,
    routes: () => paths.near && paths.careful && Object.fromEntries(Object.entries(paths).map(([mode, { meters, deepest, deep, narrow, wall, road, off, slope, plain, goal }]) => [mode, { meters, deepest, deep, narrow, wall, road, off, slope, plain: plain && { meters: plain.meters, deepest: plain.deepest, deep: plain.deep, slope: plain.slope }, goal: goal.name }])),
    route: () => path && { points: path.points, lead: path.lead, meters: path.meters, goal: path.goal.name, beyond: path.goal.beyond, end: [path.goal.x, path.goal.z], deepest: path.deepest, arrows: route.mesh.count },
    land: town.landAt,
    reachTo: reachArea.metersTo,
    reachLimits: REACH_LIMITS,
    isNearWall: town.isNearWall,
    kindAt: (x, z) => town.kinds[town.cellAt(x, z)],
    stairs: walk.model?.stairs,
    stairShapes: modelStairs,
    footAt: () => ({ x: at.x, z: at.z, y: hero.group.position.y }), // 主人公の足もと
    canStep: town.canStep,
    heightAt: town.heightAt,
    isOnSteps: town.isOnSteps,
    isOnCurb: town.isOnCurb,
    isArena: town.isArena,
    hasUpper: town.hasUpper,
    isSeen: () => cut > 0.5 || !sightOf || sightOf(focus, camera.position) === 1, // カメラと主人公の間に、模型の壁が無いか
    // 主人公が画面のどこに、どれだけの高さで映っているか。足もとまで見えているか
    heroBox: () => {
      const head = onScreen(at.x, hero.group.position.y + HERO_HEIGHT * heroSize, at.z), foot = onScreen(at.x, hero.group.position.y, at.z);
      return { top: head?.y, bottom: foot?.y, size: heroSize, pitch: seat?.pitch, back: seat?.back, isSeated: Boolean(seat), isCut: cut > 0.5, isSeen: cut > 0.5 || !sightOf || sightOf(feet.set(at.x, at.y + 0.35, at.z), camera.position) === 1 };
    },
    cameraRise: () => camera.position.y - at.y, // カメラが足もとより何 m 上か
    settle: town.settle,
    heightAt: town.heightAt,
    bowl: model?.bowl,
    glow: nightGlow, // その場所でカモメに当たる照明
    isOnDeck: (x, z) => town.onDeck[town.cellAt(x, z)] > 0,
    isOverWater: (x, z) => town.overWater[town.cellAt(x, z)] > 0,
    facts: (x, z) => walk.water.map(({ name, short }, i) => [name, town.depthAt(x, z, i), short ?? name]),
  };
}
