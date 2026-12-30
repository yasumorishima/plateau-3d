# 日田市

出典：[3D都市モデル（Project PLATEAU）日田市（2020年度）](https://www.geospatial.jp/ckan/dataset/plateau-44204-hita-shi-2020)（国土交通省）

- [`datasets_2020.json`](datasets_2020.json)：建物の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `44204`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `town.json`（日田駅と豆田町）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-30 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は、日田駅のまわりから豆田町まで広くある。橋と木のデータは無い。
- 写真がほかの街より暗く、標準のままだと黒くつぶれるので、`photo_gamma` を 0.55 にしている。
- 街の標高は約 84 m。`ground_height` に入れている。
- ジオイド高は場面の中心で 日田駅と豆田町 32.96 m（国土地理院の計算サイト）。
