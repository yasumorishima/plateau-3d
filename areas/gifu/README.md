# 岐阜市

出典：[3D都市モデル（Project PLATEAU）岐阜市（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-21201-gifu-shi-2025)（国土交通省）

- [`datasets_2025.json`](datasets_2025.json)：建物・橋・木の配信 URL の一覧（7 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `21201`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `station.json`（岐阜駅と金華山）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は岐阜駅から金華山のふもとまで、ほとんどの建物にある。量が多いので `texture_detail` を 0.35 にしている（標準のままだと PC で 1.5 GB、0.5 でもスマホで 0.5 GB の上限を超え、建物が省かれた）。
- 建物の量が多く重いので、`tile_error` を 48 にしている。32 と見た目の差はほとんど無く、スマホの大きさで 2.5 → 3.1 コマ/秒、読み込みは 32 → 26 秒になった。
- 航空写真が緑がかっていて、補正しないと住宅地にも木が立つ（10.4 万本）。`ground_balance` で直している。
- ジオイド高は場面の中心で 38.02 m（国土地理院の計算サイト）。
