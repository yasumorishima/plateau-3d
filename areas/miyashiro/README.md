# 宮代町

出典：[3D都市モデル（Project PLATEAU）宮代町（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-11442-miyashiro-machi-2023)（国土交通省）

- [`datasets_2023.json`](datasets_2023.json)：建物の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `11442`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（東武動物公園駅のまわり）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-30 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は、東武動物公園駅の西側のほとんどの建物にある（中心のタイルで、面の 8〜9 割）。川の東の杉戸町の建物は読み込んでいない。橋と木のデータは無い。
- ジオイド高は場面の中心で 39.57 m（国土地理院の計算サイト）。
