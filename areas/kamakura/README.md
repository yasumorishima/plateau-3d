# 鎌倉市

出典：[3D都市モデル（Project PLATEAU）鎌倉市（2024年度）](https://www.geospatial.jp/ckan/dataset/plateau-14204-kamakura-shi-2024)（国土交通省）

- [`datasets_2024.json`](datasets_2024.json)：建物・橋・木の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `14204`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `town.json`（鶴岡八幡宮と由比ヶ浜）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は中心部から由比ヶ浜までの多くの建物にある。山ぎわには写真の無い建物も混じる。
- ジオイド高は場面の中心で 36.96 m（国土地理院の計算サイト）。
