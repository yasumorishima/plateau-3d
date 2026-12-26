# 堺市

出典：[3D都市モデル（Project PLATEAU）堺市（2024年度）](https://www.geospatial.jp/ckan/dataset/plateau-27140-sakai-shi-2024)（国土交通省）

- [`datasets_2024.json`](datasets_2024.json)：建物・橋・木の配信 URL の一覧（11 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `27140`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `kofun.json`（仁徳天皇陵古墳と堺東）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は堺東駅のまわりだけにある。古墳のまわりの住宅は灰色の箱になる。
- 古墳は地形・航空写真と、計算で置いた木で描いている。木が多いので（92,345 本）、木のファイルが 361 KB とほかより大きい。
- ジオイド高は場面の中心で 38.00 m（国土地理院の計算サイト）。
