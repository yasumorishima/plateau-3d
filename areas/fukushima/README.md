# 福島市

出典：[3D都市モデル（Project PLATEAU）福島市（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-07201-fukushima-shi-2025)（国土交通省）

- [`datasets_2025.json`](datasets_2025.json)：建物・橋・木の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `07201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（福島駅と信夫山）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は福島駅のまわりの多くの建物にある。
- 街の標高は約 68 m。`ground_height` に入れている。
- ジオイド高は場面の中心で 42.52 m（国土地理院の計算サイト）。
