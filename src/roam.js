import { MathUtils, Raycaster, Vector2, Vector3 } from 'three';

const RANGE = 3000; // m。中心からここまで動ける（地面は約 4 km 先まである）
const NOTICE_MS = 3000; // 端に当たったあと、案内を出しておく時間
const EMPTY_GAP = 200; // m。見ている所からこの距離に建物のタイルが無ければ、データが無いとみなす
const LONGEST = 2500; // m。空や遠くを見ているときに、見ている所とみなす距離の上限

// 自由に見て回るときの動き。
// OrbitControls は「見ている所」（target）を中心に回り、そこへ向かって拡大する。移動と拡大の速さも、そこまでの距離で決まる。
// target が空中に残っていると、街に寄れないまま動きが遅くなるので、触れるたびに、画面の中央に見えている建物や地面に合わせる。
// solids は光線を当てる物のリストを返す関数、buildings は建物の tileset のリスト
export function createRoam(camera, controls, { solids, buildings }) {
  controls.screenSpacePanning = false; // 画面の上下ではなく、地面に沿って動く

  const raycaster = new Raycaster();
  raycaster.firstHitOnly = true;
  const center = new Vector2();
  const local = new Vector3();
  let limit = RANGE;
  let edgeTime = -Infinity;

  const radius = ({ x, z }) => Math.hypot(x, z);
  // もともと範囲の外を見ていたときは、急に引き戻さず、それより外へだけ行けないようにする
  const holdRange = () => { limit = Math.max(RANGE, radius(controls.target)); };

  // カメラは動かさず、target だけを視線の上で移す
  function anchor() {
    camera.updateMatrixWorld();
    raycaster.setFromCamera(center, camera);
    raycaster.far = LONGEST;
    const hit = raycaster.intersectObjects(solids(), false)[0];
    const distance = MathUtils.clamp(hit?.distance ?? Math.min(LONGEST, camera.position.distanceTo(controls.target)), controls.minDistance, LONGEST);
    raycaster.ray.at(distance, controls.target);
    holdRange();
  }
  controls.addEventListener('start', anchor);

  function keepInRange(now) {
    const { target } = controls;
    const over = radius(target) - limit;
    if (over <= 0.01) return;
    const scale = -over / radius(target);
    const dx = target.x * scale, dz = target.z * scale;
    target.x += dx;
    target.z += dz;
    camera.position.x += dx;
    camera.position.z += dz;
    edgeTime = now;
  }

  function hasBuildings() {
    return buildings.some((tiles) => {
      tiles.group.worldToLocal(local.copy(controls.target));
      for (const tile of tiles.activeTiles) {
        if (tile.engineData.boundingVolume.distanceToPoint(local) < EMPTY_GAP) return true;
      }
      return false;
    });
  }

  return {
    anchor,
    holdRange,
    update(now) {
      controls.update();
      keepInRange(now);
    },
    // いま伝えること。無ければ空の文字
    notice(now, loading) {
      if (now - edgeTime < NOTICE_MS) return 'ここが端です。この先へは行けません';
      const distance = camera.position.distanceTo(controls.target);
      if (distance < controls.minDistance * 1.01) return 'これ以上は近づけません';
      if (distance > controls.maxDistance * 0.99) return 'これ以上は離れられません';
      if (!loading && !hasBuildings()) return 'このあたりには建物の 3D データがありません';
      return '';
    },
  };
}
