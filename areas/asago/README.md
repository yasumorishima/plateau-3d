# 朝来市

出典：[3D都市モデル（Project PLATEAU）朝来市（2022年度）](https://www.geospatial.jp/ckan/dataset/plateau-28225-asago-shi-2022)（国土交通省）

- [`datasets_2022.json`](datasets_2022.json)：建物の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `28225`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `wadayama.json`（和田山と円山川）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-30 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は、和田山駅のまわりの多くの建物にある（写真つきの面は、中心のタイルで 7〜8 割）。橋と木のデータは無い。
- 街の標高は約 76 m。`ground_height` に入れている。すぐ西の山は 160 m ほどある。
- ジオイド高は場面の中心で 和田山と円山川 37.16 m（国土地理院の計算サイト）。
