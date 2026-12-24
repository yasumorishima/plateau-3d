# plateau-3d

国土交通省 [Project PLATEAU](https://www.mlit.go.jp/plateau/) の 3D 都市モデルを使って、日本の街並みを 3D で描く試みです。まずは横浜から始めます。

*Drawing Japanese cities in 3D from Project PLATEAU, Japan's open 3D city models, starting with Yokohama.*

**いまの状態**：始めたばかりです。使うデータの一覧だけがあり、描画のコードはまだありません。

## 使うデータ（横浜）

[横浜市（2024年度）](https://www.geospatial.jp/ckan/dataset/plateau-14100-yokohama-shi-2024)の 3D 都市モデルです。配信 URL の一覧は [`data/yokohama_datasets_2024.json`](data/yokohama_datasets_2024.json) にあります。

| 建物の細かさ | 配信がある区 |
| --- | --- |
| LOD1（箱の形） | 全 18 区 |
| LOD2（屋根の形まで） | 鶴見・神奈川・西・中・瀬谷 |
| LOD3（窓や扉まで） | 西・中・瀬谷 |
| LOD4（建物の中まで） | 瀬谷 |

建物のほかに、橋・道路・広場・都市設備・植生・浸水想定区域などもあります。区の中の全部の建物が、その細かさで作られているとは限りません。

## 出典とライセンス

- データ：3D都市モデル（Project PLATEAU）横浜市（2024年度）（国土交通省・横浜市）。[PLATEAU のサイトポリシー](https://www.mlit.go.jp/plateau/site-policy/)に従って使います（公共データ利用規約 PDL1.0、CC BY 4.0 と互換）。ここで作る絵や画面は、このデータを加工したものです。国や横浜市が作ったものではありません。
- コード：[MIT](LICENSE)
