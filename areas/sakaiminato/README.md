# 境港市

出典：[3D都市モデル（Project PLATEAU）境港市（2022年度）](https://www.geospatial.jp/ckan/dataset/plateau-31204-sakaiminato-shi-2022)（国土交通省）

- [`datasets_2022.json`](datasets_2022.json)：建物の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `31204`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `port.json`（境港駅と境水道）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-29 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は境港駅から南東の住宅地まで広くある。境水道の向こう（島根県側）には建物のデータが無い。橋と木のデータも無い。
- 航空写真が青いので `ground_balance` で直している。
- ジオイド高は場面の中心で 34.86 m（国土地理院の計算サイト）。
