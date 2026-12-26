# 札幌市

出典：[3D都市モデル（Project PLATEAU）札幌市（2020年度）](https://www.geospatial.jp/ckan/dataset/plateau-01100-sapporo-shi-2020)（国土交通省）

- [`datasets_2020.json`](datasets_2020.json)：建物・橋・木の配信 URL の一覧（18 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `01100`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `odori.json`（大通公園と札幌駅）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は中央区の大通公園・札幌駅・創成川のまわりに集まっている。その外は灰色の箱になる。
- 2020年度のデータなので、その後に建て替わった建物は今と違う。
- 写真の日陰が暗いので、`photo_gamma` を 0.62 にしている（標準は 0.78）。
- さっぽろテレビ塔は建物のデータに入っている。夜は `floodlit` で照らしている。
- ジオイド高は大通公園の近くで 32.20 m（国土地理院の計算サイト）。
