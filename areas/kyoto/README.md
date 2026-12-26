# 京都市

出典：[3D都市モデル（Project PLATEAU）京都市（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-26100-kyoto-shi-2025)（国土交通省）

- [`datasets_2025.json`](datasets_2025.json)：建物・橋・木の配信 URL の一覧（38 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `26100`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（京都駅と東山）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は 9 つの区にあり、低い建物まで細かく付いている。そのままだとスマホの大きさでメモリの上限（0.5 GB）を超えたので、`texture_detail` を 0.45 にしている。
- 写真の日陰がほかの街より暗いので、`photo_gamma` を 0.6 にして起こしている（標準は 0.78）。
- 鴨川は標高の「値なし」の所で、0 m と扱うと深い溝になった。`src/ground.js` が、内陸の水面を岸の高さで埋める。
- 京都タワーは建物のデータに入っている。夜は `floodlit` で照らしている。
- ジオイド高は京都駅で 37.47 m（国土地理院の計算サイト）。
