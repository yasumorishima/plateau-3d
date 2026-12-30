# 宇和島市

出典：[3D都市モデル（Project PLATEAU）宇和島市（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-38203-uwajima-shi-2025)（国土交通省）

- [`datasets_2025.json`](datasets_2025.json)：建物の配信 URL の一覧（4 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `38203`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `castle.json`（宇和島城と港）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-30 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は、宇和島城のまわりから港・宇和島駅まで広くある。東の住宅地は灰色の箱になる。橋のデータも使っている。
- 宇和島城は建物のデータに入っている。夜は `floodlit` で照らしている。
- ジオイド高は場面の中心で 宇和島城と港 33.56 m（国土地理院の計算サイト）。
