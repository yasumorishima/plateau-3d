# CLAUDE.md — plateau-3d（公開）

PLATEAU の 3D 都市モデルで街並みを 3D で描くプロジェクトです。まずは横浜から始め、ほかのエリアにも広げられる作りにします。クラウド（claude.ai/code）でもローカルでも、このファイルを正として進めます。

## セッションの進め方

1. このファイル、[`docs/next.md`](docs/next.md)、扱う街の `areas/<街>/README.md` を読む。コードを触るときは [`docs/how-it-works.md`](docs/how-it-works.md) も読む。「続き」とだけ言われたら、`docs/next.md` の上から始める。
2. クラウドは作業ブランチに push し、`main` への PR を作って、確認（Build and publish）が通ったら自分で merge する（自分のリポジトリなので承認待ちは不要）。`main` に入ると公開ページに載る。
3. 終わる前に `docs/next.md` を直し、[`docs/worklog.md`](docs/worklog.md) に 1 行足す。メモはこのリポジトリの中に残す（会話や PC のメモだけに残さない）。
4. user への報告は日本語（です/ます）。このセッションで確かめていないことを、確かめたように書かない。
5. 見た目の成果は、画面を撮って自分の目で見てから渡す。

## フォルダの分け方

| 場所 | 入れるもの |
| --- | --- |
| `areas/<街>/` | その街だけのもの。`README.md`（出典・分かっていること）、`readings.json`（地名や施設の名前のふりがな）、`datasets_<年度>.json`（配信 URL の一覧）、`scenes/<場所>.json`（視点・使うデータ・原点）、`trees/<場所>.bin`（計算で置いた木の位置。`scripts/plant-trees.mjs` で作る）、`hidden/<場所>.json`（決まった視点と飛行の道すじから見えないタイルの一覧。`scripts/find-hidden.mjs` で作る）、`walks/<場所>/`（街を歩く画面の設定 `scene.json` と、手で作った避難施設の表と、`scripts/bake-walk.mjs`・`scripts/bake-traffic.mjs`・`scripts/bake-outside.mjs` で作る表：地面の高さと種類・想定の水の深さ・道の幅・土地の成り立ち・建物に近い所・道・避難場所・トイレ・広い所・木・交通量・範囲のすぐ外の避難先。`model.bin` は、3D プリント用の模型から `scripts/bake-model.mjs` で作る、建物の外側の形と歩ける床、球場の中の客席の高さ。`tilesets.bin` は、`scripts/bake-tilesets.mjs` で縮めた、PLATEAU のタイルの一覧。`steps.json` は、`scripts/bake-steps.mjs` で OpenStreetMap から作る街の階段。`toilets.json` は、`scripts/bake-toilets.mjs` で OpenStreetMap から位置を取る公園のトイレ。`curbs.json` は、`scripts/bake-curbs.mjs` で PLATEAU の細かい道路から作る縁石の所。`slopes.json` は、`scripts/bake-slopes.mjs` で標高と地面の高さの表から作る、続いた坂の所。`roofs.png` は、`scripts/bake-walk.mjs` で作る 4 m ごとの屋根の高さ。`far-trees.bin` は、`trees/` の木から `scripts/bake-far-trees.mjs` で作る、範囲の外の木。`skyline.bin` は、PLATEAU の建物の簡単な形・屋根の高さ・壁の写真の平均の色から `scripts/bake-skyline.mjs` で作る、遠くの街の箱）、`far/<場所>.bin`（遠くの建物に使う、小さく縮めた写真。`scripts/make-far-photos.mjs` で作る） |
| `src/` | どの街でも使う描画のコード（街を歩く画面のものは `src/walk/`）。街の名前や座標を書き込まない（最初に開く場所の指定だけ例外） |
| `scripts/` | 画面を撮るなど、手や Actions で動かす道具 |
| `docs/` | `next.md`（次にやること）、`worklog.md`（作業の記録）、`how-it-works.md`（作りと、つまずいた所）、`images/`（README とプロフィールに載せる画面。出典が写ったもの） |
| `.github/workflows/` | 確認と公開の自動化（`pages.yml`） |
| `work/` | 取ってきたデータや途中の出力。コミットしない |

- 直下に置くのは README・CLAUDE.md・LICENSE・`index.html`（空から見る画面）・`walk.html`（街を歩く画面）と、道具が直下を求める設定ファイル（`package.json`・`vite.config.js` など）だけ。
- 街を足すときは `areas/yokohama/` と同じ形にする。フォルダ名は英小文字。空のフォルダは作らない。
- 分け方を変えるときは、この表も同時に直す。

## 守ること

- **無料のものだけを使う**。API キーや登録が要る地図・地形（Google Photorealistic 3D Tiles、Cesium ion など）は、入れる前に user に聞く。
- **PLATEAU のデータ本体はコミットしない**。配信 URL から読むか、`work/`（`.gitignore` 済み）に取る。リポジトリに置くのは URL の一覧と、小さな加工結果だけ。
- **公開する画面・画像・動画には出典を入れる**。例：「出典：3D都市モデル（Project PLATEAU）横浜市（2024年度）（国土交通省）（https://www.geospatial.jp/ckan/dataset/plateau-14100-yokohama-shi-2024）を加工して作成」。国や市が作ったように見せない。背景地図など別のデータを足すときは、その条件も読んで README に書く。
- **災害に関わる画面・画像・文書には「あくまで参考」と必ず書く**（2026-12-31、user の指示）。いつも見える所、始める前、案内のカードに入れ、個人が作ったもので避難の判断には使わないこと、市や気象庁の情報に従うことを添える。切り取った画像にも写るようにする。
- **画面の漢字には、ふりがなを付ける**（2027-01-01、user の指示。子どもも見るため。始めから付いていて、ボタンで消せる）。言葉を足したら `node scripts/check-readings.mjs` で読みの無い漢字を調べ、`src/readings.js`（どの街でも使う言葉）か `areas/<街>/readings.json`（名前）に足す。出典の行には付けない。
- **画面を文字だらけにしない**（2027-01-01、user の指示）。いつも出すのは、大事な一言と「あくまで参考」と出典だけ。くわしい説明や根拠は、カードの「くわしく」（たたんだ所）に入れる。選んでも変わらないときの選択肢や、同じことの繰り返しは出さない。
- 個人の家や個人が特定できる見せ方をしない。鍵・個人情報を書かない（履歴に残る）。
- 一時ファイルはリポジトリに置かず、セッションの一時フォルダの `tasks/<作業名>/` に置く。

## 頼み方と確かめ方（2026-12-24）

- このリポジトリに別の決まりがあるときは、そちらを優先する。凍結した研究のコードや事前登録の手順は変えない。
- サブエージェントや定期実行に頼むときは、結果・範囲・根拠にするデータ・終わりの条件を書く。細かい手順は、外すと壊れるものだけ書く。
- 画面やアプリを変えたら、テストだけで済ませず、実際に動かして結果を見る。起動や確認に手間がかかるなら、動かして確かめた手順・操作の流れ・合格の条件・証拠の出し方を `.claude/skills/verify/SKILL.md` に残す（鍵や個人情報は書かない）。
- 速さや大きさを直すときは、先に数値の目標を決め、測って直すのを繰り返す。
- 判断を誤ったら、何を知っていれば正しくできたかを考え、このリポジトリの文書に足す。
