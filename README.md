# plateau-3d

国土交通省 [Project PLATEAU](https://www.mlit.go.jp/plateau/) の 3D 都市モデルを使って、日本の街並みを 3D で描く試みです。まずは横浜から始めます。

*Drawing Japanese cities in 3D from Project PLATEAU, Japan's open 3D city models, starting with Yokohama.*

[![空から見たみなとみらいの 3D 画面](docs/images/minatomirai.jpg)](https://yasumorishima.github.io/plateau-3d/)

**[▶ ブラウザで見る（みなとみらい）](https://yasumorishima.github.io/plateau-3d/)**　**[山下町・元町](https://yasumorishima.github.io/plateau-3d/?area=yokohama/yamashita)**　**[横浜駅](https://yasumorishima.github.io/plateau-3d/?area=yokohama/station)**　**[東京駅・丸の内](https://yasumorishima.github.io/plateau-3d/?area=tokyo/marunouchi)**　**[東京タワー](https://yasumorishima.github.io/plateau-3d/?area=tokyo/tower)**　**[新宿](https://yasumorishima.github.io/plateau-3d/?area=tokyo/shinjuku)**　**[渋谷](https://yasumorishima.github.io/plateau-3d/?area=tokyo/shibuya)**　**[浅草・スカイツリー](https://yasumorishima.github.io/plateau-3d/?area=tokyo/asakusa)**　**[豊洲](https://yasumorishima.github.io/plateau-3d/?area=tokyo/toyosu)**　**[池袋](https://yasumorishima.github.io/plateau-3d/?area=tokyo/ikebukuro)**　**[名古屋駅](https://yasumorishima.github.io/plateau-3d/?area=nagoya/station)**　**[京都駅・東山](https://yasumorishima.github.io/plateau-3d/?area=kyoto/station)**　**[大阪城](https://yasumorishima.github.io/plateau-3d/?area=osaka/castle)**　**[札幌](https://yasumorishima.github.io/plateau-3d/?area=sapporo/odori)**　**[仙台駅](https://yasumorishima.github.io/plateau-3d/?area=sendai/station)**　**[広島](https://yasumorishima.github.io/plateau-3d/?area=hiroshima/peace)**　**[姫路城](https://yasumorishima.github.io/plateau-3d/?area=himeji/castle)**　**[岡山城](https://yasumorishima.github.io/plateau-3d/?area=okayama/castle)**　**[松山城](https://yasumorishima.github.io/plateau-3d/?area=matsuyama/castle)**　**[小倉](https://yasumorishima.github.io/plateau-3d/?area=kitakyushu/kokura)**　**[那覇](https://yasumorishima.github.io/plateau-3d/?area=naha/kokusai)**　**[新潟](https://yasumorishima.github.io/plateau-3d/?area=niigata/bandai)**　**[大宮駅](https://yasumorishima.github.io/plateau-3d/?area=saitama/omiya)**　**[堺](https://yasumorishima.github.io/plateau-3d/?area=sakai/kofun)**　**[高松](https://yasumorishima.github.io/plateau-3d/?area=takamatsu/sunport)**　**[鎌倉](https://yasumorishima.github.io/plateau-3d/?area=kamakura/town)**　**[松本城](https://yasumorishima.github.io/plateau-3d/?area=matsumoto/castle)**　**[松江城](https://yasumorishima.github.io/plateau-3d/?area=matsue/castle)**　**[高知城](https://yasumorishima.github.io/plateau-3d/?area=kochi/castle)**　**[岐阜](https://yasumorishima.github.io/plateau-3d/?area=gifu/station)**　**[高岡](https://yasumorishima.github.io/plateau-3d/?area=takaoka/station)**　**[福島駅](https://yasumorishima.github.io/plateau-3d/?area=fukushima/station)**　**[徳島](https://yasumorishima.github.io/plateau-3d/?area=tokushima/station)**　**[宇都宮](https://yasumorishima.github.io/plateau-3d/?area=utsunomiya/station)**　**[甲府](https://yasumorishima.github.io/plateau-3d/?area=kofu/castle)**　**[長岡](https://yasumorishima.github.io/plateau-3d/?area=nagaoka/station)**　**[豊橋](https://yasumorishima.github.io/plateau-3d/?area=toyohashi/station)**　**[八王子](https://yasumorishima.github.io/plateau-3d/?area=hachioji/station)**　建物の写真を読み込むので、Wi-Fi をおすすめします。

**いまの状態**：横浜の「みなとみらい」「山下町・元町」「横浜駅」と、東京の「東京駅・丸の内」「東京タワー」「新宿」「渋谷」「浅草」「豊洲」「池袋」、「名古屋駅」、京都の「京都駅・東山」、「大阪城」、「札幌」「仙台駅」「広島」「姫路城」「岡山城」「松山城」「小倉」「那覇」「新潟」「大宮駅」「堺」「高松」「鎌倉」「松本城」「松江城」「高知城」「岐阜」「高岡」「福島駅」「徳島」「宇都宮」「甲府」「長岡」「豊橋」「八王子」の試作で、画面の一覧から場所を選べます。昼・夕景・夜景を切り替えられます（夜の窓明かりは計算で付けたもので、実際の灯りではありません）。公園や街路の木の多くは、航空写真の緑の所に計算で置いたもので、実際の木の位置や大きさではありません。「空を飛ぶ」を押すと、街の上を自動で飛びます。画面に触れると、その場で止まって自由に見回せます。

## フォルダ

| 場所 | 中身 |
| --- | --- |
| [`areas/`](areas/) | 街ごとのデータの一覧・場所の設定・分かっていること（[横浜](areas/yokohama/)・[東京](areas/tokyo/)・[名古屋](areas/nagoya/)・[京都](areas/kyoto/)・[大阪](areas/osaka/)・[札幌](areas/sapporo/)・[仙台](areas/sendai/)・[広島](areas/hiroshima/)・[姫路](areas/himeji/)・[岡山](areas/okayama/)・[松山](areas/matsuyama/)・[北九州](areas/kitakyushu/)・[那覇](areas/naha/)・[新潟](areas/niigata/)・[さいたま](areas/saitama/)・[堺](areas/sakai/)・[高松](areas/takamatsu/)・[鎌倉](areas/kamakura/)・[松本](areas/matsumoto/)・[松江](areas/matsue/)・[高知](areas/kochi/)・[岐阜](areas/gifu/)・[高岡](areas/takaoka/)・[福島](areas/fukushima/)・[徳島](areas/tokushima/)・[宇都宮](areas/utsunomiya/)・[甲府](areas/kofu/)・[長岡](areas/nagaoka/)・[豊橋](areas/toyohashi/)・[八王子](areas/hachioji/)） |
| [`src/`](src/) | 描画のコード |
| [`scripts/`](scripts/) | 画面を撮る・操作して確かめる道具 |
| [`docs/`](docs/) | [次にやること](docs/next.md)・[作業の記録](docs/worklog.md)・[作りと、つまずいた所](docs/how-it-works.md) |

## 動かし方

Node.js 22 で確かめています。

```sh
npm install
npm run dev
```

表示された URL をブラウザで開きます。建物と地面のデータは、開いたときに配信元から直接読み込みます（API キーは要りません）。

別の場所を描くときは `areas/<街>/scenes/` に設定を足し、`?area=<街>/<場所>` を付けて開きます（例：`?area=yokohama/minatomirai`）。`geoid_height` はその場所のジオイド高です（[国土地理院の計算サイト](https://vldb.gsi.go.jp/sokuchi/surveycalc/geoid/calcgh/calc_f.html)で調べられます）。

## 出典とライセンス

- データ：3D都市モデル（Project PLATEAU）横浜市（2024年度）（国土交通省・横浜市）、千代田区・中央区・港区・新宿区・渋谷区・台東区・墨田区・江東区・豊島区・京都市・大阪市・岡山市・さいたま市・岐阜市・福島市・八王子市（いずれも 2025年度）、仙台市・広島市・堺市・鎌倉市・松江市・高岡市・長岡市・豊橋市（いずれも 2024年度）、姫路市・新潟市・高知市・徳島市・宇都宮市・甲府市（いずれも 2023年度）、名古屋市・高松市（いずれも 2022年度）、札幌市・松本市・松山市・北九州市・那覇市（いずれも 2020年度）（国土交通省）。[PLATEAU のサイトポリシー](https://www.mlit.go.jp/plateau/site-policy/)に従って使います（公共データ利用規約 PDL1.0、CC BY 4.0 と互換）。ここで作る絵や画面は、このデータを加工したものです。国や市・区が作ったものではありません。
- 地面：[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（全国最新写真・標高タイル）を加工して使います。ウェブ上でリアルタイムに読み込む使い方なので、出典とリンクを示せば申請は要りません（2026-12-24 に上のページで確認）。タイルを保存して配るときは条件が変わることがあります。
- コード：[MIT](LICENSE)
