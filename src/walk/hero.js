// 主人公：カモメ（ウミネコに似せた形）。水の深さと見くらべられるよう、背の高さはおとなと同じ 1.65 m にしてある
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, ShadowMaterial, SphereGeometry, Vector3 } from 'three';

export const HERO_HEIGHT = 1.65;
const FLOAT_DEPTH = 0.8; // m。これより深いと浮いて泳ぐ
const DRAFT = 0.72; // m。浮いているとき、足の先は水面のこれだけ下

const WHITE = new Color('#f1f2f0'), GRAY = new Color('#5d666f'), BLACK = new Color('#17191c'), YELLOW = new Color('#d9b02c'), RED = new Color('#b3241c');

// 骨組み [x, y, z, 横の半径, 縦の半径] を通る、なめらかな筒。colorAt(先頭からの割合, まわりの角度の上下) で点ごとに塗る。前は −z
function loft(rings, colorAt, { along = 48, around = 24 } = {}) {
  const center = new CatmullRomCurve3(rings.map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal');
  const radius = new CatmullRomCurve3(rings.map(([, , , a, b]) => new Vector3(a, b, 0)), false, 'centripetal');
  const position = [], color = [], index = [];
  const at = new Vector3(), size = new Vector3(), ahead = new Vector3(), up = new Vector3(), side = new Vector3(1, 0, 0);
  for (let i = 0; i <= along; i++) {
    const t = i / along;
    center.getPoint(t, at);
    radius.getPoint(t, size);
    center.getTangent(t, ahead);
    up.crossVectors(side, ahead).normalize();
    if (up.y < 0) up.negate();
    for (let j = 0; j <= around; j++) {
      const angle = j / around * Math.PI * 2;
      const x = Math.cos(angle) * Math.max(size.x, 0.002), y = Math.sin(angle) * Math.max(size.y, 0.002);
      position.push(at.x + x, at.y + up.y * y, at.z + up.z * y);
      colorAt(t, Math.sin(angle)).toArray(color, color.length);
      const k = i * (around + 1) + j;
      if (i < along && j < around) index.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// 羽の重なりを、細かい明るさのむらで付ける
function feathers() {
  const material = new MeshLambertMaterial({ vertexColors: true, side: 2 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBody;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBody;')
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        vec2 row = vec2(vBody.x * 16.0 + vBody.y * 16.0, vBody.z * 13.0);
        row.x += 0.5 * mod(floor(row.y), 2.0);
        vec2 cell = fract(row) - vec2(0.5, 0.0);
        diffuseColor.rgb *= 1.0 - 0.13 * smoothstep(0.55, 0.98, cell.y + cell.x * cell.x * 1.4) * (1.0 - smoothstep(0.25, 0.7, fwidth(row.y)));`);
  };
  return material;
}

// 広げた羽の 1 枚。付け根から先へ from〜to m の分を作る。outline は [付け根からの長さ, 前の縁の z, 後ろの縁の z]
const WING = [[0, -0.2, 0.32], [0.35, -0.3, 0.27], [0.75, -0.42, 0.14], [1.1, -0.36, 0.13], [1.45, -0.2, 0.17], [1.7, -0.02, 0.2], [1.86, 0.15, 0.24]];
const WRIST = 0.75; // m。羽の曲がる所
function spread(side, from, to) {
  const along = Math.ceil((to - from) * 20), around = 14, position = [], color = [], index = [];
  const edge = new CatmullRomCurve3(WING.map(([x, front, back]) => new Vector3(x, front, back)), false, 'centripetal').getPoints(200);
  for (let i = 0; i <= along; i++) {
    const s = from + (to - from) * i / along, { y: front, z: back } = edge.find(({ x }) => x >= s - 1e-6) ?? edge.at(-1);
    const thick = 0.045 * (1 - s / 2.1);
    for (let j = 0; j <= around; j++) {
      const turn = j / around * Math.PI * 2, v = (1 - Math.cos(turn)) / 2, isTop = turn < Math.PI; // v は、前の縁 0 から後ろの縁 1
      const notch = v > 0.7 ? 0.018 * Math.sin(s * 42) * (v - 0.7) / 0.3 : 0; // 後ろの縁の、羽の先のぎざぎざ
      const bow = 0.05 * Math.sin(Math.PI * Math.min(v * 1.3, 1)); // 前寄りがふくらんだ反り
      position.push(side * (s - from), bow + (isTop ? 1 : -1) * thick * Math.sqrt(Math.max(v * (1 - v), 0)) * (1.6 - v), front + (back - front) * v + notch);
      const isTip = s > 1.28 + 0.22 * v;
      (isTip ? (s > 1.8 ? WHITE : BLACK) : isTop ? (v > 0.86 ? WHITE : GRAY) : s > 1.05 && v > 0.55 ? GRAY : WHITE).toArray(color, color.length);
      const k = i * (around + 1) + j;
      if (i < along && j < around) index.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// 夜の街灯や球場の照明を、体に当てる。上を向いた所ほど明るい
function lit(material, glow) {
  const before = material.onBeforeCompile, key = `lit ${before}`; // 鍵を分けないと、羽の模様のある材料と無い材料が、同じ計算を使い回す
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader) => {
    before.call(material, shader);
    shader.uniforms.glow = glow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 glow;')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * glow * (0.65 + 0.35 * normal.y);\n#include <opaque_fragment>');
  };
}

export function createHero() {
  const plumage = feathers();
  const plain = new MeshLambertMaterial({ vertexColors: true, side: 2 });
  const group = new Group(), body = new Group();
  group.add(body);
  const put = (geometry, material, parent = body) => {
    const mesh = new Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  };

  // 尾 → 腰 → 胸 → 首 → 頭
  const plumageAt = (t, up) => (t < 0.09 && t > 0.015 ? BLACK : up > 0.35 && t > 0.2 && t < 0.42 ? GRAY : WHITE), detail = { along: 80, around: 32 };
  const trunk = loft([
    [0, 0.80, 0.86, 0.10, 0.012], [0, 0.82, 0.62, 0.13, 0.05], [0, 0.85, 0.38, 0.21, 0.17], [0, 0.88, 0.08, 0.27, 0.255], [0, 0.95, -0.2, 0.245, 0.25],
    [0, 1.12, -0.36, 0.165, 0.18], [0, 1.31, -0.41, 0.115, 0.125], [0, 1.47, -0.45, 0.125, 0.125], [0, 1.52, -0.54, 0.105, 0.105], [0, 1.505, -0.63, 0.05, 0.055], [0, 1.50, -0.65, 0.01, 0.01],
  ], plumageAt, detail);
  // 飛ぶときは、首を前へ伸ばして、体を水平にする（点の並びは同じなので、間をなめらかに動かせる）
  const stretched = [
    [0, 0.93, 1.02, 0.17, 0.012], [0, 0.935, 0.76, 0.15, 0.045], [0, 0.94, 0.46, 0.19, 0.14], [0, 0.93, 0.12, 0.235, 0.205], [0, 0.93, -0.2, 0.225, 0.21],
    [0, 0.96, -0.46, 0.17, 0.17], [0, 1.0, -0.64, 0.13, 0.135], [0, 1.03, -0.78, 0.122, 0.122], [0, 1.04, -0.9, 0.105, 0.105], [0, 1.025, -0.99, 0.05, 0.055], [0, 1.02, -1.01, 0.01, 0.01],
  ], flat = loft(stretched, plumageAt, detail);
  const standing = put(trunk.clone(), plumage); // 立っているとき。2 つの形を混ぜる計算を省く
  trunk.morphAttributes = { position: [flat.attributes.position], normal: [flat.attributes.normal] };
  const torso = put(trunk, plumage);
  torso.frustumCulled = false; // 形を変えても、画面の端で消えないように
  // 伸ばし終えた後の体。飛んでいる間は離れて見えるので、点を減らし、2 つの形を混ぜる計算も省く（1 羽で画面の三角形の 3 分の 1 を使っていた）
  const cruising = put(loft(stretched, plumageAt, { along: 48, around: 20 }), plumage);
  cruising.visible = false;
  const head = new Group(); // くちばしと目。首といっしょに動く
  body.add(head);
  // くちばし：黄色で、先に黒と赤
  put(loft([[0, 1.495, -0.61, 0.036, 0.045], [0, 1.49, -0.72, 0.026, 0.036], [0, 1.475, -0.81, 0.017, 0.03], [0, 1.45, -0.86, 0.004, 0.008]],
    (t) => (t > 0.86 ? RED : t > 0.68 ? BLACK : YELLOW), { along: 16, around: 10 }), plain, head);
  for (const side of [-1, 1]) {
    const eye = (radius, color, out) => {
      const mesh = put(new SphereGeometry(radius, 10, 8), new MeshLambertMaterial({ color }), head);
      mesh.position.set(side * (0.092 + out), 1.525, -0.555);
      mesh.scale.x = 0.4;
    };
    eye(0.027, '#a5281d', 0);
    eye(0.022, '#e3cf7a', 0.004);
    eye(0.012, '#0c0c0c', 0.011);
  }

  const wings = [-1, 1].map((side) => {
    const wing = new Group();
    wing.position.set(side * 0.2, 1.06, -0.12);
    put(loft([
      [0, -0.02, -0.12, 0.02, 0.05], [side * 0.055, -0.08, 0.02, 0.05, 0.17], [side * 0.06, -0.12, 0.3, 0.05, 0.185], [side * 0.015, -0.15, 0.62, 0.04, 0.12], [side * -0.05, -0.17, 0.9, 0.028, 0.06], [side * -0.11, -0.17, 1.12, 0.008, 0.012],
    ], (t, up) => (t > 0.7 ? (t > 0.72 && t < 0.745 ? WHITE : BLACK) : up < -0.82 && t > 0.3 ? WHITE : GRAY), { along: 56, around: 20 }), plumage, wing);
    body.add(wing);
    return wing;
  });

  // 広げた羽：付け根から手首までと、その先。付け根と手首で折れて羽ばたく
  const sails = [-1, 1].map((side) => {
    const arm = new Group(), hand = new Group();
    arm.position.set(side * 0.14, 1.04, -0.12);
    hand.position.x = side * WRIST;
    put(spread(side, 0, WRIST), plumage, arm);
    put(spread(side, WRIST, 1.86), plumage, hand);
    arm.add(hand);
    body.add(arm);
    arm.visible = false;
    return { side, arm, hand };
  });

  const skin = new MeshLambertMaterial({ color: '#cfa52a', side: 2 });
  const legs = [-1, 1].map((side) => {
    const leg = new Group();
    leg.position.set(side * 0.12, 0.68, 0.02);
    put(new CylinderGeometry(0.05, 0.026, 0.2, 10).translate(0, -0.08, 0), new MeshLambertMaterial({ color: '#e9eae7' }), leg);
    put(new CylinderGeometry(0.021, 0.019, 0.5, 10).translate(0, -0.41, 0), skin, leg);
    // 水かき：3 本の指の間に膜
    const foot = new BufferGeometry();
    foot.setAttribute('position', new BufferAttribute(new Float32Array([0, 0.03, 0.03, -0.12, 0.008, -0.17, -0.055, 0.008, -0.16, 0, 0.012, -0.23, 0.055, 0.008, -0.16, 0.12, 0.008, -0.17]), 3));
    foot.setIndex([0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 5, 4]);
    foot.computeVertexNormals();
    put(foot, skin, leg).position.y = -0.67;
    for (const angle of [-0.62, 0, 0.62]) {
      const toe = put(new CylinderGeometry(0.008, 0.014, 0.22, 6).translate(0, 0.11, 0).rotateX(-Math.PI / 2), skin, leg);
      toe.position.set(0, -0.655, 0.02);
      toe.rotation.y = -angle;
    }
    body.add(leg);
    return leg;
  });

  const shadow = new Mesh(new CircleGeometry(0.42, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#0b0d10', transparent: true, opacity: 0.3, depthWrite: false }));
  shadow.position.y = 0.05;
  shadow.scale.z = 1.5;
  shadow.renderOrder = 2;
  group.add(shadow);
  // 太陽と反対の側へ伸びる影。街の影の表は少し進むごとにしか描き直さないので、いっしょに動く影は別に描く。建物の影の中には出さない
  const soft = new CircleGeometry(1, 24), long = new ShadowMaterial({ depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  long.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFar = length(position.xy);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('( 1.0 - getShadowMask() )', 'getShadowMask() * (1.0 - smoothstep(0.55, 1.0, vFar))');
  };
  const streak = new Mesh(soft, long), streakTurn = new Group();
  streak.receiveShadow = true;
  streak.renderOrder = 2;
  streak.rotation.x = -Math.PI / 2;
  streakTurn.add(streak);
  group.add(streakTurn);
  // sun は太陽の向き、power は影の濃さ（0〜1）
  function setShade(sun, power) {
    const length = MathUtils.clamp(HERO_HEIGHT * 0.95 * Math.hypot(sun.x, sun.z) / Math.max(sun.y, 0.05), 0.3, 4);
    streakTurn.rotation.y = Math.atan2(-sun.x, -sun.z) - group.rotation.y;
    streak.position.set(0, 0.04, length * 0.5);
    streak.scale.set(0.3, length * 0.5 + 0.25, 1);
    long.opacity = 0.4 * power;
  }

  const glow = { value: new Color(0, 0, 0) };
  const coats = new Set();
  group.traverse(({ material }) => { if (material?.isMeshLambertMaterial) coats.add(material); });
  coats.forEach((material) => lit(material, glow));

  let phase = 0, lift = 0, open = 0, beat = 0, effort = 1;
  return {
    group,
    glow: glow.value,
    setShade,
    // depth は、いまの水の深さ m。speed は進む速さ m/秒。flight は、飛んでいるときの { pitch, bank, effort }（上向き・左への傾き・羽ばたきの強さ 0〜1）
    update(seconds, { speed, depth, time, flight }) {
      const floating = depth > FLOAT_DEPTH;
      const ease = (value, target, rate) => value + (target - value) * Math.min(1, seconds * rate);
      open = MathUtils.clamp(open + (flight ? seconds : -seconds) / 0.45, 0, 1);
      const wide = MathUtils.smoothstep(open, 0, 1);
      torso.morphTargetInfluences[0] = wide;
      cruising.visible = wide === 1;
      standing.visible = wide === 0;
      torso.visible = wide > 0 && wide < 1;
      head.position.set(0, -0.49 * wide, -0.37 * wide);
      wings.forEach((wing) => { wing.visible = wide < 0.6; });
      sails.forEach(({ arm }) => { arm.visible = wide > 0.02; });
      if (flight || wide > 0) {
        effort = ease(effort, flight?.effort ?? 1, 2.5);
        beat += seconds * (7 + 7 * effort);
        const swing = 0.08 + 0.55 * effort, high = Math.sin(beat);
        for (const { side, arm, hand } of sails) {
          arm.scale.setScalar(Math.max(wide, 0.05));
          arm.rotation.y = side * -(1 - wide) * 1.2; // 開くときは、後ろへたたんだ所から前へ広げる
          arm.rotation.z = side * (0.13 + swing * high);
          hand.rotation.z = side * (-0.16 + swing * 0.75 * Math.sin(beat - 0.9));
          hand.rotation.y = side * -0.12 * effort * Math.max(0, high);
        }
        legs.forEach((leg) => { leg.rotation.x = -1.42 * wide; leg.position.y = 0.68 + 0.13 * wide; });
        lift = 0;
        body.position.y = -0.06 * swing * high;
        body.rotation.set(ease(body.rotation.x, flight?.pitch ?? 0, 5), 0, ease(body.rotation.z, flight?.bank ?? 0, 6));
        shadow.visible = streak.visible = false;
        return;
      }
      legs.forEach((leg) => { leg.position.y = 0.68; });
      lift = ease(lift, floating ? depth - DRAFT : 0, 5);
      const pace = Math.min(speed / 5, 1);
      phase += seconds * (floating ? 5 : speed * 1.7);
      legs.forEach((leg, i) => { leg.rotation.x = Math.sin(phase + i * Math.PI) * (floating ? 0.45 : pace * 0.7); });
      // 速く走るときは、羽を少し開いてばたつかせる
      const ajar = floating ? 0.03 : 0.03 + pace * (0.16 + 0.2 * Math.abs(Math.sin(phase)));
      wings.forEach((wing, i) => { wing.rotation.z = ease(wing.rotation.z, (i ? 1 : -1) * ajar, 8); });
      body.position.y = lift + (floating ? Math.sin(time * 1.8) * 0.04 : Math.abs(Math.sin(phase)) * pace * 0.05);
      body.rotation.z = (floating ? Math.sin(time * 1.3) * 0.04 : Math.sin(phase) * pace * 0.05);
      body.rotation.x = -pace * (floating ? 0 : 0.08);
      shadow.visible = streak.visible = depth < 0.05;
    },
  };
}
