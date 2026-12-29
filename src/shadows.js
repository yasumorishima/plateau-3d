// 影の絵を描き直す・描き足す。全部を描き直すのは重いので、飛んでいる間は、
// 新しく届いた建物と、近づいて影ありに切り替わった木だけを、今の影の絵に描き足す
const ADDING = 1; // 描き足す物に付けるレイヤー

export function createShadows(renderer, light, scene) {
  const { shadow } = light;
  let drawn = new WeakSet(); // 今の影の絵に入っている物
  let adding = [];

  // three.js は、影を描く前に影の絵を必ず消す。描き足すときだけ、消さずに残す
  const clear = renderer.clear.bind(renderer);
  renderer.clear = (...buffers) => {
    if (!(adding.length && renderer.getRenderTarget() === shadow.map)) clear(...buffers);
  };

  function missing() {
    const meshes = [];
    scene.traverseVisible((object) => {
      if (object.isMesh && object.castShadow && !drawn.has(object)) meshes.push(object);
    });
    return meshes;
  }

  // 次の render で影も描く
  function draw(meshes) {
    meshes.forEach((mesh) => drawn.add(mesh));
    renderer.shadowMap.needsUpdate = true;
  }

  return {
    redraw() {
      drawn = new WeakSet();
      draw(missing());
    },
    add() {
      const meshes = missing();
      if (!meshes.length) return;
      draw(meshes);
      adding = meshes;
      adding.forEach((mesh) => mesh.layers.enable(ADDING));
      shadow.camera.layers.set(ADDING);
    },
    // render の後に呼ぶ
    finish() {
      if (!adding.length) return;
      adding.forEach((mesh) => mesh.layers.disable(ADDING));
      adding = [];
      shadow.camera.layers.set(0);
    },
  };
}
