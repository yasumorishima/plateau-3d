// 遠くの街の箱（skyline.js）が本物の建物に替わるとき、少しの間、本物を点々で濃くし、箱を同じ模様の逆の点々で薄くする。どの画素にも、どちらか片方だけが出る。
// 点を捨てる計算は GPU の下ごしらえ（奥の物を先に省く）を止めて重いので、替わる間の建物だけに入れる
import { Mesh } from 'three';

const MOST = 4; // 1 コマで替え始めるタイルの数。一度に届いても引っかからないように、残りは箱のまま待つ
const TIME = 700, STEP = 60; // ms。替わるのにかける時間と、1 コマで進める上限（画面が引っかかっても、一度に替わらないように）

// 材料（createMaterial で作ったもの）に、濃さの入れ物を付ける。文章を直す所（editOnce）で addFade を呼ぶ
export const readyToFade = (material) => { material.userData.shown = { value: 1 }; material.defines = {}; return material; };
export function addFade(shader, isLeaving = false) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n#ifdef FADE_IN\nuniform float shownPart;\n#endif')
    .replace('#include <clipping_planes_fragment>', `#ifdef FADE_IN\nif (shownPart ${isLeaving ? '>=' : '<'} fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(0.0671, 0.00584))))) discard;\n#endif\n#include <clipping_planes_fragment>`);
}
// 描画のプログラムの文章を直すのは、同じ種類の材料で 1 回だけにする（長い文章なので、タイルが届くたびに直すと引っかかる）。
// edit(shader) は文章を直し、どの材料にも共通の uniforms を足す
export function editOnce(edit) {
  let made = null;
  return (material) => (shader) => {
    if (made) {
      Object.assign(shader, made.text);
      Object.assign(shader.uniforms, made.uniforms);
    } else {
      const before = { ...shader.uniforms };
      edit(shader);
      made = {
        text: { vertexShader: shader.vertexShader, fragmentShader: shader.fragmentShader },
        uniforms: Object.fromEntries(Object.entries(shader.uniforms).filter(([name, value]) => before[name] !== value)),
      };
    }
    shader.uniforms.shownPart = material.userData.shown;
  };
}
export function setFade(material, isOn) {
  if (isOn) material.defines.FADE_IN = '';
  else delete material.defines.FADE_IN;
  material.needsUpdate = true;
}

// 点々の描画のプログラムを、先に組み立て、全部の点を捨てる形で 1 コマだけ描いておく（組み立てただけでは、初めて描くときに引っかかる）
// 飛び立った直後は、ほかの物の用意で重い。落ち着くまで待ち、1 つずつ間をあける
const WARM_AFTER = 1500, WARM_EVERY = 300; // ms
let nextWarm = 0;
export function warmUp(mesh, hidden, { renderer, scene, camera }) {
  mesh.material.userData.shown.value = hidden;
  mesh.frustumCulled = false;
  mesh.onAfterRender = () => { scene.remove(mesh); mesh.onAfterRender = () => {}; };
  const now = performance.now();
  nextWarm = Math.max(nextWarm + WARM_EVERY, now + WARM_AFTER);
  setTimeout(() => renderer.compileAsync(mesh, camera, scene).then(() => scene.add(mesh)).catch((error) => console.warn(error)), nextWarm - now);
}

export function createFadeIn(tiles, createMaterial) {
  const seen = new WeakSet(), fading = new Map(), spares = [], waiting = new Set(); // 一度出たもの、いま替わっている途中のもの（モデル → 進んだ時間と、濃さの入れ物）、先に用意した材料
  let count = 0, last = 0;
  const end = (scene) => {
    fading.get(scene).parts.forEach((shown) => { shown.value = 1; });
    fading.delete(scene);
    scene.traverse(({ material }) => { if (material?.userData.shown) setFade(material, false); });
  };
  return {
    scenes: () => fading.keys(),
    has: (scene) => fading.has(scene),
    isWaiting: (scene) => waiting.has(scene), // 届いたが、まだ箱のまま
    follow: (scene, shown) => { fading.get(scene).parts.push(shown); }, // 箱の濃さを、本物に合わせる
    counts: () => ({ now: fading.size + waiting.size, all: count }),
    // 点々にする描画のプログラムを、先に裏で用意する。使う材料を持っておくと、プログラムも残る
    // 写真の無い建物の分も、近くにまだ無くても用意する
    prepare(view) {
      for (const { engineData } of tiles.activeTiles) {
        engineData.scene?.traverse(({ isMesh, geometry, material, matrixWorld }) => {
          if (!isMesh || !material.map || spares.length) return;
          for (const map of [material.map, null]) {
            const spare = new Mesh(geometry, createMaterial(map, material.side));
            spare.receiveShadow = true;
            setFade(spare.material, true);
            spares.push(spare.material);
            spare.matrixAutoUpdate = false;
            spare.matrix.copy(matrixWorld);
            warmUp(spare, 0, view);
          }
        });
      }
    },
    // hasBoxes：遠くの街の箱が出ているか。出ていなければ、すぐに出す
    update(now, hasBoxes) {
      const step = Math.min(now - last, STEP), active = new Set();
      last = now;
      for (const { engineData } of tiles.activeTiles) {
        const scene = engineData?.scene;
        if (!scene) continue;
        active.add(scene);
        if (seen.has(scene)) continue;
        seen.add(scene);
        if (!hasBoxes) continue;
        waiting.add(scene);
        scene.visible = false;
      }
      let started = 0;
      for (const scene of waiting) {
        if (hasBoxes && active.has(scene) && started === MOST) continue;
        waiting.delete(scene);
        scene.visible = true;
        if (!hasBoxes || !active.has(scene)) continue;
        started++;
        count++;
        const parts = [];
        scene.traverse(({ material }) => { if (material?.userData.shown) { setFade(material, true); parts.push(material.userData.shown); } });
        fading.set(scene, { done: 0, parts });
      }
      for (const [scene, fade] of fading) {
        const part = fade.done / TIME;
        fade.done += step;
        if (part >= 1 || !hasBoxes || !active.has(scene)) end(scene);
        else fade.parts.forEach((shown) => { shown.value = part; });
      }
    },
  };
}
