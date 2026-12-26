# 姫路市

出典：[3D都市モデル（Project PLATEAU）姫路市（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-28201-himeji-shi-2023)（国土交通省）

- [`datasets_2023.json`](datasets_2023.json)：建物・橋・木の配信 URL の一覧（4 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `28201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `castle.json`（姫路城と大手前通り）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は大手前通りと姫路城のまわりにある。その外は灰色の箱になる。
- 姫路城の大天守は建物のデータに入っている。夜は `floodlit` で照らしている。
- ジオイド高は場面の中心で 36.91 m（国土地理院の計算サイト）。
