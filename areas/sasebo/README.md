# 佐世保市

出典：[3D都市モデル（Project PLATEAU）佐世保市（2022年度）](https://www.geospatial.jp/ckan/dataset/plateau-42202-sasebo-shi-2022)（国土交通省）

- [`datasets_2022.json`](datasets_2022.json)：建物の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `42202`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `port.json`（佐世保港と四ヶ町）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-29 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は佐世保駅の北から四ヶ町のまわりまである。山の手は灰色の箱になる。橋と木のデータは無い。
- 写真の日陰が暗いので `photo_gamma` を 0.68 にしている（標準は 0.78）。
- ジオイド高は場面の中心で 32.13 m（国土地理院の計算サイト）。
