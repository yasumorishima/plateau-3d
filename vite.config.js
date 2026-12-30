import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages のようなサブフォルダでも動くように相対パスにする
  base: './',
  build: {
    target: 'es2022', // 街を歩く画面は、モジュールの一番外で await を使う
    rollupOptions: { input: ['index.html', 'walk.html'] }, // 空から見る画面と、街を歩く画面
  },
  // DRACOLoader は自分のファイルの隣の wasm を読むので、事前バンドルから外す
  optimizeDeps: { exclude: ['three/examples/jsm/loaders/DRACOLoader.js'] },
});
