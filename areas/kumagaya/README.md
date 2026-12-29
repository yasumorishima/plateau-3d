# 熊谷市

出典：[3D都市モデル（Project PLATEAU）熊谷市（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-11202-kumagaya-shi-2025)（国土交通省）

- [`datasets_2025.json`](datasets_2025.json)：建物・橋・木の配信 URL の一覧（6 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `11202`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（熊谷駅と星川）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-29 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は熊谷駅の北の中心部にある。新幹線の高架と駅の南は灰色になる。
- 街の標高は約 27 m。`ground_height` に入れている。
- ジオイド高は場面の中心で 40.94 m（国土地理院の計算サイト）。
