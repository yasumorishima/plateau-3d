# 仙台市

出典：[3D都市モデル（Project PLATEAU）仙台市（2024年度）](https://www.geospatial.jp/ckan/dataset/plateau-04100-sendai-shi-2024)（国土交通省）

- [`datasets_2024.json`](datasets_2024.json)：建物・橋・木の配信 URL の一覧（14 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `04100`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（仙台駅と青葉通）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は仙台駅の西側から青葉通・一番町のまわりに集まっている。
- 橋（LOD3）は 127 MB あって重いので、使っていない。
- ジオイド高は仙台駅の近くで 41.96 m（国土地理院の計算サイト）。
