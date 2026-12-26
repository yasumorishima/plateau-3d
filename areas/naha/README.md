# 那覇市

出典：[3D都市モデル（Project PLATEAU）那覇市（2020年度）](https://www.geospatial.jp/ckan/dataset/plateau-47201-naha-shi-2020)（国土交通省）

- [`datasets_2020.json`](datasets_2020.json)：建物・橋・木の配信 URL の一覧（3 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `47201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `kokusai.json`（国際通りのまわり）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は国際通りと県庁のまわりにある（市全体の 502 タイルのうち 454 タイルで、写真が 100 KB 未満）。
- 航空写真に暗い緑が少なく、計算で置いた木は 800〜900 本と、ほかの街よりずっと少ない。
- 2020年度のデータなので、その後に建て替わった建物は今と違う。
- ジオイド高は場面の中心で 30.85 m（国土地理院の計算サイト）。
