# 作りと、つまずいた所

どの街にも関わることを書く。街ごとのことは `areas/<街>/README.md` へ。

## 作り

three.js + 3d-tiles-renderer + Vite。

| ファイル | 役目 |
| --- | --- |
| `src/main.js` | 画面全体。`areas/<街>/scenes/<場所>.json` を読み、建物を並べる |
| `src/frame.js` | 緯度経度と画面の座標をつなぐ |
| `src/ground.js` | 地理院タイルの標高と写真で地面を作る |
| `src/ShrinkTexturesPlugin.js` | 建物の画像を表示前に縮める |
| `scripts/screenshot.mjs` | 画面を開いて撮る。GitHub Actions が使う |

## つまずいた所（2026-12-24 に確認）

- 配信 URL は `Access-Control-Allow-Origin: *` で、別サイトのブラウザからも直接読める。見たのは横浜の西区の建物 LOD2・橋・道路・広場。クラウドからも届く。
- 建物は 3D Tiles 1.0（b3dm）。中の glTF は Draco 圧縮と WebP テクスチャ（`KHR_draco_mesh_compression`・`EXT_texture_webp`）なので、Draco を解ける読み込み側が要る。見たのは横浜の西区・中区の LOD2・LOD3。
- **建物の画像は 1 枚 8192×8192 のものがある**（展開で約 340 MB）。縮めないと 3d-tiles-renderer のキャッシュ上限（0.4 GB）で止まり、粗いタイルしか出ない。目印は `stats.refused` が 0 でないこと。
- 高さは楕円体高なので、場所ごとにジオイド高（`geoid_height`）で合わせる。
- 画面なしブラウザの WebGL（ソフトウェア描画）はクラウドでも動く。1 視点の読み込みに 40〜120 秒かかる。
- WebGL が使えないブラウザ（GPU の無い端末など）では 3D を出せない。画面にその旨を出す。

## 公開

`main` に入ると `.github/workflows/pages.yml` がビルドし、画面を 2 視点で撮って、読み込みの失敗が無ければ公開ページに載せる。PR でも同じ確認が走り、撮った画面は実行結果の `screenshots` から取れる（7 日で消える）。 公開したあとも実際のページを開いて撮り、同じ確認をする（`public-page`）。
