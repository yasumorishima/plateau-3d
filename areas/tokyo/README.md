# 東京都（23 区）

出典（国土交通省）：3D都市モデル（Project PLATEAU）[千代田区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13101-chiyoda-ku-2025)・[中央区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13102-chuo-ku-2025)・[港区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13103-minato-ku-2025)・[新宿区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13104-shinjuku-ku-2025)・[渋谷区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13113-shibuya-ku-2025)・[台東区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13106-taito-ku-2025)・[墨田区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13107-sumida-ku-2025)・[江東区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13108-koto-ku-2025)・[豊島区（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-13116-toshima-ku-2025)

- [`datasets_2025.json`](datasets_2025.json)：配信 URL の一覧（千代田・中央・港・新宿・台東・墨田・江東・渋谷・豊島の 9 区、263 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `13101`・`13102`・`13103`・`13104`・`13106`・`13107`・`13108`・`13113`・`13116`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `marunouchi.json`（東京駅と丸の内）、`ningyocho.json`（人形町と日本橋）、`tower.json`（東京タワーのまわり）、`shinjuku.json`（新宿の高層ビル）、`shibuya.json`（渋谷駅のまわり）、`asakusa.json`（浅草とスカイツリー）、`toyosu.json`（豊洲と東京湾岸）、`ikebukuro.json`（池袋とサンシャイン60）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-25 に確認）

- 横浜市と違い、データも出典のページも**区ごと**に分かれている。使った区の出典を全部、`credit` に並べる。
- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 建物の写真（LOD2）は千代田・中央・港・新宿・渋谷・江東の各区にある。LOD3 の建物は、この中では港区だけ。
- 橋と木は、隣の区のデータにも同じ範囲のものが入っている。両方読むと重なるので、片方だけ使う。
- 東京駅と東京タワーのまわりは、写真が横浜より多い。そのままだと PC でメモリの上限（1.5 GB）を超えて建物が省かれるので、`texture_detail` を 0.5〜0.7、`tile_error` を 32 にしている（東京タワーの西から見た場面で、上限超え → 1.26 GB。見た目の差は分からない）。
- 渋谷区の橋は、点の並べ方がほかのデータと違う（配列をそのまま写すと読めない）。
- **東京タワーは建物のデータに入っている**（港区 LOD2）。東京スカイツリーも入っている（墨田区 LOD2）。
- 墨田区の写真はスカイツリーのまわりだけで、その外は灰色の箱になる。台東区・江東区（豊洲）は多くの建物にある。
- 人形町のまわり（中央区の北側）は、多くの建物に写真がある。隅田川の向こう（墨田区・江東区）は、灰色の箱が多い。
- ジオイド高は東京駅で 36.76 m、東京タワーで 36.69 m（国土地理院の計算サイト）。
