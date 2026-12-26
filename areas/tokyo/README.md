# 東京都（23 区）

出典（国土交通省）：3D都市モデル（Project PLATEAU）[千代田区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13101-chiyoda-ku-2025)・[中央区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13102-chuo-ku-2025)・[港区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13103-minato-ku-2025)・[新宿区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13104-shinjuku-ku-2025)・[渋谷区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13113-shibuya-ku-2025)

- [`datasets_2025.json`](datasets_2025.json)：配信 URL の一覧（千代田・中央・港・新宿・渋谷の 5 区、142 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `13101`・`13102`・`13103`・`13104`・`13113`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `marunouchi.json`（東京駅と丸の内）、`tower.json`（東京タワーのまわり）、`shinjuku.json`（新宿の高層ビル）、`shibuya.json`（渋谷駅のまわり）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-25 に確認）

- 横浜市と違い、データも出典のページも**区ごと**に分かれている。使った区の出典を全部、`credit` に並べる。
- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 建物の写真（LOD2）は千代田・中央・港・新宿・渋谷・江東の各区にある。LOD3 の建物は、この中では港区だけ。
- 橋と木は、隣の区のデータにも同じ範囲のものが入っている。両方読むと重なるので、片方だけ使う。
- 東京駅と東京タワーのまわりは、写真が横浜より多い。そのままだと PC でメモリの上限（1.5 GB）を超えて建物が省かれるので、`texture_detail` を 0.5〜0.7、`tile_error` を 32 にしている（東京タワーの西から見た場面で、上限超え → 1.26 GB。見た目の差は分からない）。
- 渋谷区の橋は、点の並べ方がほかのデータと違う（配列をそのまま写すと読めない）。
- **東京タワーは建物のデータに入っている**（港区 LOD2）。
- ジオイド高は東京駅で 36.76 m、東京タワーで 36.69 m（国土地理院の計算サイト）。
