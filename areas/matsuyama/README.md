# 松山市

出典：[3D都市モデル（Project PLATEAU）松山市（2020年度）](https://www.geospatial.jp/ckan/dataset/plateau-38201-matsuyama-shi-2020)（国土交通省）

- [`datasets_2020.json`](datasets_2020.json)：建物・橋・木の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `38201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `castle.json`（松山城と大街道）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は松山城のまわりの多くの建物にある。写真の日陰が暗いので、`photo_gamma` を 0.62 にしている（標準は 0.78）。
- 松山城は高さ約 130 m の山の上にあるので、飛ぶ高さを 235 m にしている。
- 2020年度のデータなので、その後に建て替わった建物は今と違う。
- ジオイド高は場面の中心で 33.66 m（国土地理院の計算サイト）。
