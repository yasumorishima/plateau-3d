// カモメが飛ぶ：歩いている所から飛び立ち、街の上や通りの間を飛んで、近くの道に降りる。
// 屋根の高さの表（scripts/bake-walk.mjs が作る roofs.png。1 マス 4 m、値は標高 m）を見て、前の建物は自分で越える
import { MathUtils } from 'three';
import { decodePng } from '../png.js';

const PACE = 17; // m/秒。ふつうに飛ぶ速さ
const LOW = 17; // m。街路樹に当たらないよう、地面からこれより低くは飛ばない
const HIGH = 190; // m。これより高くは昇らない
const CRUISE = 42; // m。飛び立ったあと、まずここまで昇る
const CLEAR = 6; // m。屋根から、これだけ上を越える
const AHEAD = 120; // m。前の建物を、ここまで先まで見る
const STEEP = 0.75; // 前の建物を越えるときの、昇る傾き
const EDGE = 70; // m。範囲の端がこれより近ければ、内側へ曲がる
const DROP = 18; // m/秒。降りる速さの上限
const CELL = 4; // m。屋根の表の 1 マス

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const ease = (value, target, amount) => value + (target - value) * Math.min(1, amount);

export async function loadRoofs(url, town) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const { data, width, height } = await decodePng(await res.arrayBuffer());
  return (x, z) => {
    const column = Math.floor((x - town.left) / CELL), row = Math.floor((z - town.top) / CELL);
    return column < 0 || row < 0 || column >= width || row >= height ? 0 : data[(row * width + column) * 3];
  };
}

export function createFlight(town, roofAt) {
  let phase = null; // null（歩いている）・'up'（飛び立つ）・'fly'・'down'（降りる）
  let x = 0, y = 0, z = 0, heading = 0, speed = 0, rise = 0, bank = 0, landing = null, isTurning = false;
  const solidAt = (px, pz) => (town.isBuilding(px, pz) ? roofAt(px, pz) : town.isArena(px, pz) ? town.heightAt(px, pz) : -Infinity);
  const middle = [town.left + town.width / 2, town.top + town.height / 2];
  const isNearEdge = (px, pz) => px < town.left + EDGE || pz < town.top + EDGE || px > town.left + town.width - EDGE || pz > town.top + town.height - EDGE;

  // 前の建物を越えるのに、いま要る高さ
  function needed() {
    let need = town.heightAt(x, z) + LOW;
    const dx = -Math.sin(heading), dz = -Math.cos(heading);
    for (let d = 0; d <= AHEAD; d += 3) {
      for (const side of [-3, 0, 3]) need = Math.max(need, roofAt(x + dx * d - dz * side, z + dz * d + dx * side) + CLEAR - Math.max(0, d - 6) * STEEP);
    }
    return need;
  }
  function glide(seconds, { x: right, y: up }) {
    // 端に近づいたら、内側へ曲がる
    const dx = -Math.sin(heading), dz = -Math.cos(heading);
    isTurning = isNearEdge(x + dx * 25, z + dz * 25) && dx * (middle[0] - x) + dz * (middle[1] - z) < Math.hypot(middle[0] - x, middle[1] - z) * 0.8;
    if (isTurning) right = -Math.sign(wrap(Math.atan2(x - middle[0], z - middle[1]) - heading)) || 1;
    bank = ease(bank, -right * 0.62, seconds * 3);
    heading = wrap(heading + bank * 1.35 * seconds);

    const need = needed(), ground = town.heightAt(x, z);
    let wanted = up * 12;
    if (phase === 'up') {
      wanted = 13;
      if (y > Math.max(ground + CRUISE, need)) phase = 'fly';
    }
    if (y > ground + HIGH) wanted = Math.min(wanted, 0);
    if (y < need) wanted = Math.max(wanted, Math.min(24, (need - y) * 2.5));
    else if (wanted < 0) wanted = Math.max(wanted, (need - y) * 1.5); // 下りるときは、いちばん低い高さでなめらかに止まる
    rise = ease(rise, wanted, seconds * 3);
    speed = ease(speed, PACE - rise * 0.3, seconds * (phase === 'up' ? 0.9 : 1.5));
    y += rise * seconds;
    const nx = MathUtils.clamp(x + dx * speed * seconds, town.left + 2, town.left + town.width - 2), nz = MathUtils.clamp(z + dz * speed * seconds, town.top + 2, town.top + town.height - 2);
    // 屋根より低いうちは、壁の中へ進まない（昇るのを待つ）
    const [fx, fz] = [[nx, nz], [nx, z], [x, nz]].find(([px, pz]) => solidAt(px, pz) + 1 < y) ?? [x, z];
    x = fx;
    z = fz;
  }
  function descend(seconds) {
    const { from, to, time } = landing;
    const flatAt = (done) => MathUtils.smootherstep(done, 0, 0.8), done = Math.min(1, landing.done + seconds / time);
    const nx = from.x + (to.x - from.x) * flatAt(done), nz = from.z + (to.z - from.z) * flatAt(done);
    const [px, pz] = [x, z];
    // 屋根より低いうちは、その手前で待って昇る
    if (solidAt(nx, nz) + 1 < y) {
      landing.done = done;
      x = nx;
      z = nz;
    }
    speed = Math.hypot(x - px, z - pz) / seconds;
    // 途中の建物を越える高さを保ち、過ぎたら、急に落ちない速さで下りる
    let wanted = from.y + (to.y - from.y) * MathUtils.smoothstep(landing.done, 0.25, 1);
    const far = Math.hypot(to.x - x, to.z - z), dx = (to.x - x) / (far || 1), dz = (to.z - z) / (far || 1);
    if (landing.done < done) wanted = Math.max(wanted, solidAt(nx, nz) + 3); // 待っている間は、次に進む所の屋根まで昇る
    for (let d = 0; d < Math.min(far, AHEAD); d += 2) wanted = Math.max(wanted, solidAt(x + dx * d, z + dz * d) + 3 - Math.max(0, d - 12) * STEEP);
    rise = MathUtils.clamp((wanted - y) / seconds, -DROP, 24);
    y += rise * seconds;
    const turn = wrap((speed > 1 ? Math.atan2(px - x, pz - z) : to.way ?? heading) - heading); // 真下へ下りる間に、降りたあとの向きになる
    bank = ease(bank, MathUtils.clamp(turn, -0.4, 0.4), seconds * 3);
    heading = wrap(heading + turn * Math.min(1, seconds * 3));
    if (landing.done === 1 && y - to.y < 0.05) phase = null;
  }

  return {
    get isFlying() { return phase !== null; },
    get isLanding() { return phase === 'down'; },
    get isTurning() { return isTurning; },
    get at() { return { x, y, z, heading, speed, rise, bank }; },
    start(at, toward) {
      ({ x, y, z } = at);
      heading = toward;
      speed = 2;
      rise = 5;
      bank = 0;
      phase = 'up';
    },
    // to は降りる所 { x, y, z, way }。way は降りたあとの向き
    land(to) {
      landing = { from: { x, y, z }, to, time: MathUtils.clamp(Math.hypot(to.x - x, to.z - z) / 13 + (y - to.y) / 22 + 1.5, 3, 14), done: 0 };
      phase = 'down';
      isTurning = false;
    },
    // 飛んでいる所を決める（画面の確認用）
    put(place) { ({ x, y, z, heading } = { x, y, z, heading, ...place }); phase = 'fly'; rise = bank = 0; },
    stop() { phase = null; isTurning = false; },
    update(seconds, stick) {
      if (phase === 'down') descend(seconds);
      else glide(seconds, stick);
    },
    // カモメの姿（hero.js）。昇るときと降りぎわは羽ばたき、下るときと水平のときは、羽を広げてすべる
    pose(time) {
      const flare = phase === 'down' ? MathUtils.smoothstep(landing.done, 0.7, 0.95) : 0;
      const rest = phase === 'fly' ? Math.max(0, Math.sin(time * 0.9)) ** 0.5 * 0.55 : 0; // 水平のときは、羽ばたきとすべるのをくり返す
      return { pitch: MathUtils.clamp(rise / 24, -0.45, 0.6) + flare * 0.5, bank, effort: MathUtils.clamp(Math.max(phase === 'up' ? 1 : rest + rise / 14, flare), 0, 1) };
    },
    roofAt,
  };
}
