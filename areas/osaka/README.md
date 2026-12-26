# 大阪市

出典：[3D都市モデル（Project PLATEAU）大阪市（2025年度）](https://www.geospatial.jp/ckan/dataset/plateau-27100-osaka-shi-2025)（国土交通省）

- [`datasets_2025.json`](datasets_2025.json)：建物・橋・木の配信 URL の一覧（52 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `27100`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `castle.json`（大阪城のまわり）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-26 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。出典のページは市で 1 つ。
- 建物の写真は一部の建物にしか無い。多いのは大阪城・大阪ビジネスパークのまわりと、梅田の西側。梅田の高層ビルの多くは写真が無く、灰色の箱になる（北区・中央区・福島区の 119 タイルのうち 100 タイルで、写真が 100 KB 未満）。
- 大阪城の天守は建物のデータに入っている。夜は窓明かりを付けず、`floodlit` で照らしている。
- ジオイド高は梅田で 37.59 m（国土地理院の計算サイト）。
