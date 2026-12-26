# 豊橋市

出典：[3D都市モデル（Project PLATEAU）豊橋市（2024年度）](https://www.geospatial.jp/ckan/dataset/plateau-23201-toyohashi-shi-2024)（国土交通省）

- [`datasets_2024.json`](datasets_2024.json)：建物・橋・木の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `23201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（豊橋駅と吉田城）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は豊橋駅の東側の中心部にある。その外は灰色の箱になる。
- ジオイド高は場面の中心で 39.64 m（国土地理院の計算サイト）。
