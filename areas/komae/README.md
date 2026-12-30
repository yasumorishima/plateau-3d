# 狛江市

出典：[3D都市モデル（Project PLATEAU）狛江市（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13219-komae-shi-2025)（国土交通省）

- [`datasets_2025.json`](datasets_2025.json)：建物の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `13219`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（狛江駅のまわり）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-30 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 市内のほぼすべての建物に写真がある（調べた 50 タイルの、面の 100%）。市の外（世田谷区・調布市・川崎市）の建物は読み込んでいない。橋と木のデータは無い。
- 街の標高は約 22 m。`ground_height` に入れている。
- ジオイド高は場面の中心で 狛江駅のまわり 37.3 m（国土地理院の計算サイト）。
