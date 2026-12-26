// 飛んでいる間、コマが遅い端末では描く画素を減らして滑らかにする。止まったら元の細かさに戻す。
const WINDOW = 1500; // ms。この長さの平均で決める
const SLOW = 36; // ms。平均がこれより長ければ下げる（およそ 28 コマ/秒）
const STEP = 0.85;
const LOWEST = 0.6; // 元の細かさの何倍まで下げるか

// 戻り値の関数を毎コマ呼ぶ。大きさを変えたら true を返す
export function createResolution(renderer) {
  const full = renderer.getPixelRatio();
  let scale = 1;
  let start = null;
  let frames = 0;

  function set(next) {
    scale = next;
    start = null;
    renderer.setPixelRatio(full * scale);
    return true;
  }

  return (now, flying) => {
    if (!flying) {
      start = null;
      return scale < 1 && set(1);
    }
    if (start === null) {
      start = now;
      frames = 0;
      return false;
    }
    frames++;
    if (now - start < WINDOW) return false;
    const average = (now - start) / frames;
    start = null;
    return average > SLOW && scale > LOWEST && set(Math.max(scale * STEP, LOWEST));
  };
}
