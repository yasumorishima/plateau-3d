# 新潟市

出典：[3D都市モデル（Project PLATEAU）新潟市（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-15100-niigata-shi-2023)（国土交通省）

- [`datasets_2023.json`](datasets_2023.json)：建物・橋・木の配信 URL の一覧（14 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `15100`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `bandai.json`（万代橋と新潟駅）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は万代・古町から新潟駅の方にあり、写真の無い建物も混じる（中心部の 63 タイルのうち 40 タイルで、写真が 100 KB 未満）。
- ジオイド高は場面の中心で 38.56 m（国土地理院の計算サイト）。
