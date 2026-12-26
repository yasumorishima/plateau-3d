# 徳島市

出典：[3D都市モデル（Project PLATEAU）徳島市（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-36201-tokushima-shi-2023)（国土交通省）

- [`datasets_2023.json`](datasets_2023.json)：建物・橋・木の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `36201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（徳島駅と眉山）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は徳島駅のまわり（新町川と助任川に囲まれたあたり）にある。その外は灰色の箱になる。写真の日陰が暗いので、`photo_gamma` を 0.65 にしている。
- 地理院タイルの 5 m メッシュの標高は、眉山の中が広く欠けている。`src/ground.js` が 10 m メッシュの標高で埋める。
- ジオイド高は場面の中心で 37.04 m（国土地理院の計算サイト）。
