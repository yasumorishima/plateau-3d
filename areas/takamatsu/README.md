# 高松市

出典：[3D都市モデル（Project PLATEAU）高松市（2022年度）](https://www.geospatial.jp/ckan/dataset/plateau-37201-takamatsu-shi-2022)（国土交通省）

- [`datasets_2022.json`](datasets_2022.json)：建物・橋・木の配信 URL の一覧（4 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `37201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `sunport.json`（高松港と丸亀町）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は高松港から丸亀町のあたりまである。その南は灰色の箱になる。
- ジオイド高は場面の中心で 36.81 m（国土地理院の計算サイト）。
