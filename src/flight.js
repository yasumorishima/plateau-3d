import { CatmullRomCurve3, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';

const LOOK_AHEAD = 260; // m。この先の点を見る
const LOOK_DOWN = 0.16; // 見る先を下げる割合（大きいほど下を向く）
const MAX_BANK = 0.16; // rad。曲がるときの傾きの上限
const SCOUT_SECONDS = 8; // 先の景色を何秒前から読み込むか
const JOIN_SECONDS = 4; // 今の視点から道すじに乗るまでの時間

// 場所の設定の flight（通る点と速さ）に沿って、輪を描いてカメラを飛ばす。
export function createFlight({ speed, points }, toLocal) {
  const curve = new CatmullRomCurve3(points.map((p) => toLocal(...p)), true, 'centripetal');
  curve.arcLengthDivisions = 2000;
  const length = curve.getLength();
  const at = (distance, target) => curve.getPointAt(MathUtils.euclideanModulo(distance / length, 1), target);

  const ahead = new Vector3(), here = new Vector3(), near = new Vector3();
  function pose(distance, camera) {
    at(distance, camera.position);
    at(distance + LOOK_AHEAD, ahead);
    ahead.y -= LOOK_AHEAD * LOOK_DOWN;
    camera.up.set(0, 1, 0);
    camera.lookAt(ahead);
    // 進む向きの変わり方に合わせて、内側に傾ける
    at(distance + 60, near).sub(camera.position);
    here.copy(ahead).sub(camera.position);
    const turn = Math.atan2(near.z * here.x - near.x * here.z, near.x * here.x + near.z * here.z);
    camera.rotateZ(MathUtils.clamp(turn * 0.45, -MAX_BANK, MAX_BANK));
  }

  const scout = new PerspectiveCamera();
  const from = { position: new Vector3(), quaternion: new Quaternion() };
  let distance = 0;
  let joined = 1;

  return {
    length,
    speed,
    at,
    scout, // 少し先を飛ぶカメラ。タイルの先読みに使う
    active: false,

    // いちばん近い所から飛び始める
    start(camera) {
      let best = Infinity;
      for (let d = 0; d < length; d += 20) {
        const gap = at(d, near).distanceTo(camera.position);
        if (gap < best) [best, distance] = [gap, d];
      }
      from.position.copy(camera.position);
      from.quaternion.copy(camera.quaternion);
      joined = 0;
      this.active = true;
    },

    stop() {
      this.active = false;
    },

    // 道すじの上の、決まった時刻の位置に置く（動画の書き出し用）
    seek(seconds, camera) {
      distance = seconds * speed;
      joined = 1;
      this.update(0, camera);
    },

    update(seconds, camera) {
      distance += seconds * speed;
      pose(distance, camera);
      if (joined < 1) {
        joined = Math.min(1, joined + seconds / JOIN_SECONDS);
        const t = MathUtils.smootherstep(joined, 0, 1);
        camera.position.lerpVectors(from.position, camera.position, t);
        camera.quaternion.slerpQuaternions(from.quaternion, camera.quaternion, t);
      }
      scout.copy(camera, false);
      pose(distance + speed * SCOUT_SECONDS, scout);
      scout.updateMatrixWorld();
    },
  };
}
