# 岡山市

出典：[3D都市モデル（Project PLATEAU）岡山市（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-33100-okayama-shi-2025)（国土交通省）

- [`datasets_2025.json`](datasets_2025.json)：建物・橋・木の配信 URL の一覧（10 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `33100`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `castle.json`（岡山城と表町）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は岡山城・表町から岡山駅の方まで、中心部の多くの建物にある。
- 岡山城の天守は夜に `floodlit` で照らしている。
- ジオイド高は場面の中心で 36.26 m（国土地理院の計算サイト）。
