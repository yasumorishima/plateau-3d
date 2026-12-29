# 前橋市

出典：[3D都市モデル（Project PLATEAU）前橋市（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-10201-maebashi-shi-2023)（国土交通省）

- [`datasets_2023.json`](datasets_2023.json)：建物の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `10201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `center.json`（中心街と広瀬川）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-29 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は中心街（県庁のあたりから前橋駅の北まで）にある。その外は灰色の箱になる。橋と木のデータは無い。
- 航空写真が紫がかっているので `ground_balance` で直している。補正しないと木も半分以下しか見つからない（13,096 本、補正後 29,568 本）。
- 街の標高は約 108 m。`ground_height` に入れている。
- ジオイド高は場面の中心で 41.96 m（国土地理院の計算サイト）。
