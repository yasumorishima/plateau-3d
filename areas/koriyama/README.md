# 郡山市

出典：[3D都市モデル（Project PLATEAU）郡山市（2020年度）](https://www.geospatial.jp/ckan/dataset/plateau-07203-koriyama-shi-2020)（国土交通省）

- [`datasets_2020.json`](datasets_2020.json)：建物の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `07203`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（郡山駅と中心街）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-29 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は郡山駅の西の中心部の多くの建物にある。橋と木のデータは無い。
- 航空写真が緑がかっていて、補正しないと木が多すぎる（108,565 本）。`ground_balance` で直している（50,098 本）。
- 街の標高は約 231 m。`ground_height` に入れている。
- ジオイド高は場面の中心で 42.99 m（国土地理院の計算サイト）。
