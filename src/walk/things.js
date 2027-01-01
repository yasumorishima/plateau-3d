// 街灯の灯り・スタンプの旗・車。同じ形をまとめて描く
import { BoxGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Shape, Sphere, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { castShadow } from './shadows.js';

const UP = new Vector3(0, 1, 0);
const matrix = new Matrix4(), turn = new Quaternion(), place = new Vector3(), size = new Vector3();

function instances(geometry, material, count, set) {
  const mesh = new InstancedMesh(geometry, material, count);
  for (let i = 0; i < count; i++) set(mesh, i);
  castShadow(mesh);
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

// 街灯の灯り（柱は PLATEAU の実物の形を使う）
export function createLamps(lamps, town) {
  const tall = lamps.filter(([, , height]) => height > 2.5);
  const material = new MeshBasicMaterial({ color: '#ffdca6' });
  const mesh = instances(new SphereGeometry(0.2, 8, 6), material, tall.length, (bulbs, i) => (
    bulbs.setMatrixAt(i, matrix.makeTranslation(tall[i][0], town.heightAt(tall[i][0], tall[i][1]) + tall[i][2] - 0.25, tall[i][1]))));
  mesh.castShadow = false;
  return { mesh, setNight(night) { mesh.visible = night > 0.2; } };
}

// 行き先の旗。遠くからでも見えるよう、光の柱を立てる
export function createFlag(color, kind) {
  const group = new Group();
  const look = new MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25 });
  const pole = new Mesh(new CylinderGeometry(0.07, 0.07, 4, 8).translate(0, 2, 0), new MeshLambertMaterial({ color: '#ffffff' }));
  const top = new Group();
  top.position.y = 4.6;
  if (kind === 'supply') top.add(new Mesh(new SphereGeometry(0.62, 18, 14), look), new Mesh(new ConeGeometry(0.5, 1, 18).translate(0, 0.78, 0), look));
  else if (kind === 'open') top.add(new Mesh(new CylinderGeometry(1, 1, 0.22, 24), look), new Mesh(new SphereGeometry(0.4, 14, 10).translate(0, 0.45, 0), look));
  else if (kind === 'hospital') top.add(new Mesh(new BoxGeometry(1.5, 0.5, 0.4), look), new Mesh(new BoxGeometry(0.5, 1.5, 0.4), look));
  else if (kind === 'toilet') top.add(new Mesh(new CylinderGeometry(0.62, 0.42, 0.6, 18), look), new Mesh(new BoxGeometry(0.9, 0.7, 0.3).translate(0, 0.6, 0.45), look));
  else if (kind === 'shelter') top.add(new Mesh(new BoxGeometry(1.3, 0.9, 0.9), look), new Mesh(new ConeGeometry(1.05, 0.7, 4).rotateY(Math.PI / 4).translate(0, 0.8, 0), new MeshLambertMaterial({ color: '#ffffff' })));
  else top.add(new Mesh(new TorusGeometry(0.62, 0.2, 10, 24), look), new Mesh(new SphereGeometry(0.34, 14, 10), look));
  const beam = new Mesh(new CylinderGeometry(0.5, 0.5, 90, 12, 1, true).translate(0, 45, 0), new MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: 2 }));
  beam.renderOrder = 4;
  const disc = new Group(); // 地図のように見るときの印
  disc.add(new Mesh(new CylinderGeometry(0.72, 0.72, 0.1, 24), new MeshBasicMaterial({ color: '#ffffff' })), new Mesh(new CylinderGeometry(0.54, 0.54, 0.1, 24).translate(0, 0.06, 0), look));
  disc.position.y = 0.4;
  disc.visible = false;
  group.add(pole, top, beam, disc);
  return {
    group,
    beam,
    spin: (time) => { top.rotation.y = time * 1.2; top.position.y = 4.6 + Math.sin(time * 2) * 0.12; },
    // 真上近くから地図のように見るとき（size が 1 より大きい）は、大きい丸の印だけにする
    setMapLook(size) { group.scale.setScalar(size); disc.visible = size > 1; beam.scale.y = disc.visible ? 0.001 : 1; pole.visible = top.visible = !disc.visible; },
    setDone(done) { look.color.set(done ? '#b9c2cc' : color); look.emissive.set(done ? '#000000' : color); beam.visible = !done; },
  };
}

const CARS = ['#e9eaea', '#1b1d20', '#a9adb1', '#5c6167', '#1f3354', '#7b1c20', '#d8d5cc', '#e9eaea'].map((c) => new Color(c));

// 横から見た輪郭（前が −z）を、幅 width に押し出す。上ほど細くする
function shell(outline, width, roof) {
  const shape = new Shape(outline.map(([z, y]) => new Vector2(z, y)));
  const geometry = new ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 1 });
  geometry.translate(0, 0, -width / 2).rotateY(-Math.PI / 2);
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) * (1 - roof * Math.max(0, position.getY(i) - 0.85)));
  geometry.computeVertexNormals();
  return geometry;
}
const wheelsAt = (front, back, x, radius) => mergeGeometries([front, back].flatMap((z) => [-x, x].map((side) => new CylinderGeometry(radius, radius, 0.2, 16).rotateZ(Math.PI / 2).translate(side, radius, z))));
const lightsAt = (z, x, y, w) => mergeGeometries([-x, x].map((side) => new BoxGeometry(w, 0.13, 0.06).translate(side, y, z)));

// 乗用車とトラックの部品。[形, 材質]。最初の部品だけ、車ごとに色が違う
function createModels() {
  const paint = new MeshLambertMaterial(), glass = new MeshLambertMaterial({ color: '#4a5862' }), tire = new MeshLambertMaterial({ color: '#17181a' });
  const head = new MeshLambertMaterial({ color: '#f2f3ee', emissive: '#fff1d0', emissiveIntensity: 0 }), tail = new MeshLambertMaterial({ color: '#8d1416', emissive: '#ff2018', emissiveIntensity: 0 });
  const car = [
    [shell([[-2.1, 0.3], [2.1, 0.3], [2.15, 0.85], [1.75, 0.95], [-0.95, 0.95], [-2.0, 0.74], [-2.15, 0.6]], 1.6, 0), paint],
    [shell([[1.85, 0.92], [-1.1, 0.92], [-0.42, 1.4], [1.2, 1.4]], 1.46, 0.28), glass],
    [new BoxGeometry(1.24, 0.06, 1.5).translate(0, 1.47, 0.42), paint],
    [wheelsAt(-1.32, 1.28, 0.76, 0.32), tire], [lightsAt(-2.17, 0.62, 0.66, 0.34), head], [lightsAt(2.2, 0.64, 0.76, 0.3), tail],
  ];
  const truck = [
    [new BoxGeometry(2.1, 2.2, 4.3).translate(0, 1.95, 1.1), paint],
    [shell([[-3.0, 0.45], [-1.2, 0.45], [-1.2, 2.2], [-2.75, 2.2], [-3.0, 1.3]], 1.9, 0), new MeshLambertMaterial({ color: '#dfe2e3' })],
    [shell([[-3.02, 1.35], [-1.7, 1.35], [-1.7, 2.0], [-2.82, 2.0]], 1.94, 0), glass],
    [new BoxGeometry(1.0, 0.25, 5.6).translate(0, 0.7, 0.3), tire],
    [wheelsAt(-2.2, 1.9, 0.86, 0.42), tire], [lightsAt(-3.07, 0.74, 0.72, 0.34), head], [lightsAt(3.28, 0.86, 0.95, 0.24), tail],
  ];
  return { car, truck, setNight(night) { head.emissiveIntensity = night * 1.8; tail.emissiveIntensity = night * 0.9; } };
}
const MOST = 80;
const WHITE = new Color('#fff');
const FAR = 600; // m。これより遠い車は描かない
const frustum = new Frustum(), ball = new Sphere(new Vector3(), 8); // 車が入る大きさに、カメラの動く分のゆとりを足す

// 道路の中心線の上を走る車（飾り）。左側を走り、交差点では行ける道から 1 つ選ぶ
export function createCars(roads, town) {
  const edges = [], nodes = new Map();
  const key = (x, z) => `${Math.round(x / 2)}/${Math.round(z / 2)}`;
  for (const { line, wide } of roads) {
    const points = [];
    for (let i = 0; i < line.length; i += 2) points.push({ x: line[i], z: line[i + 1] });
    for (const list of [points, points.toReversed()]) {
      const lengths = list.slice(1).map((p, i) => Math.hypot(p.x - list[i].x, p.z - list[i].z));
      const edge = { list, lengths, length: lengths.reduce((a, b) => a + b, 0), offset: wide ? 3.4 : 1.7, back: edges.length ^ 1 };
      const start = key(list[0].x, list[0].z);
      if (!nodes.has(start)) nodes.set(start, []);
      nodes.get(start).push(edges.length);
      edges.push(edge);
    }
  }
  const nextOf = (index) => {
    const end = edges[index].list.at(-1);
    const choices = (nodes.get(key(end.x, end.z)) ?? []).filter((i) => i !== edges[index].back);
    return choices.length ? choices[Math.floor(Math.random() * choices.length)] : null;
  };
  const total = edges.reduce((sum, { length }) => sum + length, 0);
  const anywhere = () => {
    let rest = Math.random() * total;
    const index = edges.findIndex(({ length }) => (rest -= length) < 0);
    return { edge: Math.max(index, 0), along: Math.max(0, edges[Math.max(index, 0)].length + rest) };
  };
  const cars = edges.length ? Array.from({ length: MOST }, () => ({ ...anywhere(), speed: 0, x: 0, z: 0, y: 0, angle: null })) : [];

  const models = createModels();
  const group = new Group();
  const build = (parts) => parts.map(([geometry, material]) => {
    const mesh = new InstancedMesh(geometry, material, MOST);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    if (material.color.equals(WHITE)) mesh.setColorAt(0, CARS[0]); // 色の表を先に作る
    mesh.count = 0;
    group.add(mesh);
    return mesh;
  });
  const fleets = { car: build(models.car), truck: build(models.truck) };
  let count = 0, large = 0;

  return {
    group,
    most: MOST,
    // 走らせる台数と、そのうちトラックの台数
    setCount(next, trucks) {
      count = Math.min(next, cars.length);
      large = Math.min(trucks, count);
    },
    setNight: models.setNight,
    shown: () => fleets.car[0].count + fleets.truck[0].count, // 描いている台数
    // 水が来た所（isWet）と、主人公のすぐ手前では止まる。カメラと主人公の間（isInView）に入った車、画面の外の車、小さくて見えない遠くの車は描かない
    update(seconds, hero, isWet, isInView, camera) {
      const shown = { car: 0, truck: 0 };
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (let i = 0; i < count; i++) {
        const car = cars[i];
        const heroAhead = Math.hypot(hero.x - car.x, hero.z - car.z) < 9
          && (hero.x - car.x) * Math.sin(car.angle ?? 0) + (hero.z - car.z) * Math.cos(car.angle ?? 0) < 1;
        const target = heroAhead || isWet(car.x, car.z) ? 0 : 7 + (i % 4);
        car.speed += (target - car.speed) * Math.min(1, seconds * 2.5);
        car.along += car.speed * seconds;
        while (car.along > edges[car.edge].length) {
          car.along -= edges[car.edge].length;
          const next = nextOf(car.edge);
          if (next === null) { Object.assign(car, anywhere(), { angle: null }); break; }
          car.edge = next;
        }
        const { list, lengths, offset } = edges[car.edge];
        let rest = car.along, k = 0;
        while (k < lengths.length - 1 && rest > lengths[k]) rest -= lengths[k++];
        const from = list[k], to = list[k + 1], t = lengths[k] ? Math.min(rest / lengths[k], 1) : 0;
        const dx = (to.x - from.x) / (lengths[k] || 1), dz = (to.z - from.z) / (lengths[k] || 1);
        const x = from.x + (to.x - from.x) * t + dz * offset, z = from.z + (to.z - from.z) * t - dx * offset; // 進む向きの左
        const angle = Math.atan2(-dx, -dz);
        if (car.angle === null) Object.assign(car, { x, z, angle });
        const ease = Math.min(1, seconds * 5);
        car.x += (x - car.x) * ease;
        car.z += (z - car.z) * ease;
        car.angle += Math.atan2(Math.sin(angle - car.angle), Math.cos(angle - car.angle)) * ease;
        ball.center.set(car.x, town.heightAt(car.x, car.z), car.z);
        if (ball.center.distanceTo(camera.position) > FAR || !frustum.intersectsSphere(ball) || isInView(car.x, car.z)) continue;
        matrix.compose(ball.center, turn.setFromAxisAngle(UP, car.angle), size.setScalar(1));
        // 描く車だけを、前に詰めて並べる
        const kind = i < large ? 'truck' : 'car', order = i < large ? i : i - large, slot = shown[kind]++;
        for (const mesh of fleets[kind]) {
          mesh.setMatrixAt(slot, matrix);
          if (mesh.material.color.equals(WHITE)) mesh.setColorAt(slot, kind === 'truck' ? CARS[order % 2 ? 2 : 0] : CARS[order * 5 % CARS.length]); // 色を塗る部品だけ
        }
      }
      for (const [kind, meshes] of Object.entries(fleets)) {
        for (const mesh of meshes) {
          mesh.count = shown[kind];
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
      }
    },
  };
}
