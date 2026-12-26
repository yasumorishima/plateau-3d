# 宇都宮市

出典：[3D都市モデル（Project PLATEAU）宇都宮市（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-09201-utsunomiya-shi-2023)（国土交通省）

- [`datasets_2023.json`](datasets_2023.json)：建物・橋・木の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `09201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（二荒山神社と宇都宮駅）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は二荒山神社から宇都宮駅にかけての多くの建物にある。
- 街の標高は約 113 m。`ground_height` に入れている。
- ジオイド高は場面の中心で 42.40 m（国土地理院の計算サイト）。
