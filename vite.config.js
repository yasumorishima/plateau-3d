import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages のようなサブフォルダでも動くように相対パスにする
  base: './',
  // DRACOLoader は自分のファイルの隣の wasm を読むので、事前バンドルから外す
  optimizeDeps: { exclude: ['three/examples/jsm/loaders/DRACOLoader.js'] },
});
