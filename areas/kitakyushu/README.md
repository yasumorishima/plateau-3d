# 北九州市

出典：[3D都市モデル（Project PLATEAU）北九州市（2020年度）](https://www.geospatial.jp/ckan/dataset/plateau-40100-kitakyushu-shi-2020)（国土交通省）

- [`datasets_2020.json`](datasets_2020.json)：建物・橋・木の配信 URL の一覧（11 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `40100`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `kokura.json`（小倉城と小倉駅）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は小倉駅の南側と紫川のまわりに集まっている。小倉城の西側などは灰色の箱になる。
- 航空写真に暗い緑が少なく、計算で置いた木は 800 本ほどと、ほかの街よりずっと少ない。
- 2020年度のデータなので、その後に建て替わった建物は今と違う。
- ジオイド高は場面の中心で 32.69 m（国土地理院の計算サイト）。
