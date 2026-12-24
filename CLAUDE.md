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
| `areas/<街>/` | その街だけのもの。`README.md`（出典・分かっていること）、`datasets_<年度>.json`（配信 URL の一覧）、`scenes/<場所>.json`（視点・使うデータ・原点） |
| `src/` | どの街でも使う描画のコード。街の名前や座標を書き込まない（最初に開く場所の指定だけ例外） |
| `scripts/` | 画面を撮るなど、手や Actions で動かす道具 |
| `docs/` | `next.md`（次にやること）、`worklog.md`（作業の記録）、`how-it-works.md`（作りと、つまずいた所）、`images/`（README とプロフィールに載せる画面。出典が写ったもの） |
| `.github/workflows/` | 確認と公開の自動化（`pages.yml`） |
| `work/` | 取ってきたデータや途中の出力。コミットしない |

- 直下に置くのは README・CLAUDE.md・LICENSE・`index.html` と、道具が直下を求める設定ファイル（`package.json`・`vite.config.js` など）だけ。
- 街を足すときは `areas/yokohama/` と同じ形にする。フォルダ名は英小文字。空のフォルダは作らない。
- 分け方を変えるときは、この表も同時に直す。

## 守ること

- **無料のものだけを使う**。API キーや登録が要る地図・地形（Google Photorealistic 3D Tiles、Cesium ion など）は、入れる前に user に聞く。
- **PLATEAU のデータ本体はコミットしない**。配信 URL から読むか、`work/`（`.gitignore` 済み）に取る。リポジトリに置くのは URL の一覧と、小さな加工結果だけ。
- **公開する画面・画像・動画には出典を入れる**。例：「出典：3D都市モデル（Project PLATEAU）横浜市（2024年度）（国土交通省）（https://www.geospatial.jp/ckan/dataset/plateau-14100-yokohama-shi-2024）を加工して作成」。国や市が作ったように見せない。背景地図など別のデータを足すときは、その条件も読んで README に書く。
- 個人の家や個人が特定できる見せ方をしない。鍵・個人情報を書かない（履歴に残る）。
- 一時ファイルはリポジトリに置かず、セッションの一時フォルダの `tasks/<作業名>/` に置く。
