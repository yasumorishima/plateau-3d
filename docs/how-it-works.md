# 作りと、つまずいた所

どの街にも関わることを書く。街ごとのことは `areas/<街>/README.md` へ。

## 作り

three.js + 3d-tiles-renderer + Vite。

| ファイル | 役目 |
| --- | --- |
| `src/main.js` | 画面全体。`areas/<街>/scenes/<場所>.json` を読み、建物を並べる |
| `src/frame.js` | 緯度経度と画面の座標をつなぐ |
| `src/ground.js` | 地理院タイルの標高と写真で地面を作る |
| `src/flight.js` | 「空を飛ぶ」。場所の設定の `flight`（通る点と速さ）に沿ってカメラを動かす |
| `src/measure.js` | `?measure` を付けたとき、読み込み秒数・コマ数・メモリを画面に出す |
| `src/png.js` | 標高タイルの画素を、ブラウザの canvas を通さずに読む |
| `src/sky.js` | 空の色 |
| `src/ShrinkTexturesPlugin.js` | 建物の画像を表示前に縮める |
| `scripts/screenshot.mjs` | 画面を開いて撮る。GitHub Actions が使う |
| `scripts/record-flight.mjs` | 「空を飛ぶ」を 1 コマずつ画像にする。動画のもと。使い方はファイルの先頭 |
| `scripts/verify.mjs` | 画面を操作して確かめる。手順は `.claude/skills/verify/SKILL.md` |

## つまずいた所（2026-12-24 に確認）

- 配信 URL は `Access-Control-Allow-Origin: *` で、別サイトのブラウザからも直接読める。見たのは横浜の西区の建物 LOD2・橋・道路・広場。クラウドからも届く。
- 建物は 3D Tiles 1.0（b3dm）。中の glTF は Draco 圧縮と WebP テクスチャ（`KHR_draco_mesh_compression`・`EXT_texture_webp`）なので、Draco を解ける読み込み側が要る。見たのは横浜の西区・中区の LOD2・LOD3。
- **建物の画像は 1 枚 8192×8192 のものがある**（展開で約 340 MB）。縮めないと 3d-tiles-renderer のキャッシュ上限（0.4 GB）で止まり、粗いタイルしか出ない。目印は `stats.refused` が 0 でないこと。
- **canvas の `getImageData` で標高を読まない**。Brave は追跡防止のため、読み返した画素の値を少し変える。赤が 1 ずれると高さが約 655 m 変わり、地面が針と穴だらけになった（user のスマホで発生）。PNG を直接読めば起きない。画面なしの Chromium では再現しない。
- 地面の写真の異方性フィルタは 4 倍にしている。16 倍だと、GPU の無い環境で描画時間の約 35% を使っていた（1280×720 で 650 → 415 ms。測ったのは 16 倍と 1 倍）。
- `displayActiveTiles` で画面の外の建物を残すときは、`autoDisableRendererCulling` を `false` にする。しないと、画面の外の建物まで毎コマ描く（描く回数 405 → 296）。
- 飛んでいる間は、8 秒先を飛ぶ見えないカメラもタイルの読み込みに使い、先の建物を早めに読む。
- 水面は、標高タイルの「値なし」の所に青を重ねている。写真の継ぎ目や波の写り方の差をならすため。
- 隣の区まで写真つきで足すと、メモリの上限（1.5 GB）を超えて建物が欠ける。遠くに見えるだけの区は `_no_texture` の版を使う。
- `flight` の点を変えたら、道すじが建物に当たらないかを必ず確かめる（動画のコマを見る）。
- 高さは楕円体高なので、場所ごとにジオイド高（`geoid_height`）で合わせる。
- 画面なしブラウザの WebGL（ソフトウェア描画）はクラウドでも動く。1 視点の読み込みに 40〜120 秒かかる。
- WebGL が使えないブラウザ（GPU の無い端末など）では 3D を出せない。画面にその旨を出す。

## 公開

`main` に入ると `.github/workflows/pages.yml` がビルドし、画面を 2 視点で撮って、読み込みの失敗が無ければ公開ページに載せる。PR でも同じ確認が走り、撮った画面は実行結果の `screenshots` から取れる（7 日で消える）。 公開したあとも実際のページを開いて撮り、同じ確認をする（`public-page`）。
