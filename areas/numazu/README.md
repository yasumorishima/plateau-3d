# 沼津市

出典：[3D都市モデル（Project PLATEAU）沼津市（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-22203-numazu-shi-2023)（国土交通省）

- [`datasets_2023.json`](datasets_2023.json)：建物・橋・木の配信 URL の一覧（9 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `22203`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（沼津駅と狩野川）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-29 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は沼津駅の南北から狩野川の両岸まで広くある。
- 写真の日陰が暗いので `photo_gamma` を 0.64 に、航空写真が青緑がかっているので `ground_balance` で直している。
- ジオイド高は場面の中心で 40.57 m（国土地理院の計算サイト）。
