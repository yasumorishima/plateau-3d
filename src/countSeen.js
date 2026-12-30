import { MeshBasicMaterial, WebGLRenderTarget } from 'three';
import { tileKey } from './hiddenTiles.js';

// 今の画面に、タイルごとに何画素写っているかを数える（scripts/find-hidden.mjs 用）。
// タイルを番号の色で塗り、読み戻して数える。戻り値は [tileset の番号, タイルの名前, 画素数] の一覧
export function countSeen(renderer, scene, camera, tilesets, height = 900) {
  const width = Math.round(height * camera.aspect);
  const target = new WebGLRenderTarget(width, height);
  const seen = [], painted = [];
  tilesets.forEach((tiles, i) => tiles.activeTiles.forEach((tile) => {
    const number = seen.push([i, tileKey(tile), 0]);
    const material = new MeshBasicMaterial({ fog: false, toneMapped: false, side: 2 });
    material.color.setRGB((number & 255) / 255, (number >> 8) / 255, 0);
    tile.engineData.scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      painted.push([mesh, mesh.material]);
      mesh.material = material;
    });
  }));
  const others = scene.children.filter((child) => child.visible && !child.isLight && !tilesets.some(({ group }) => group === child));
  others.forEach((child) => { child.visible = false; });

  const pixels = new Uint8Array(width * height * 4);
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  renderer.setRenderTarget(null);
  target.dispose();
  others.forEach((child) => { child.visible = true; });
  painted.forEach(([mesh, material]) => {
    mesh.material.dispose();
    mesh.material = material;
  });

  for (let i = 0; i < pixels.length; i += 4) {
    const number = pixels[i] + pixels[i + 1] * 256;
    if (number) seen[number - 1][2]++;
  }
  return seen;
}
