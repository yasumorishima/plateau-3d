# 大垣市

出典：[3D都市モデル（Project PLATEAU）大垣市（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-21202-ogaki-shi-2025)（国土交通省）

- [`datasets_2025.json`](datasets_2025.json)：建物の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `21202`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（大垣駅と水門川）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-29 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は大垣駅の南の中心部（大垣城のまわり）にある。その外は灰色の箱になる。橋と木のデータは無い。
- 航空写真が黄緑がかっているので `ground_balance` で直している。
- ジオイド高は場面の中心で 37.52 m（国土地理院の計算サイト）。
