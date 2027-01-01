# plateau-3d

国土交通省 [Project PLATEAU](https://www.mlit.go.jp/plateau/) の 3D 都市モデルを使って、日本の街並みをブラウザの中に 3D で描く試みです。横浜から始めて、今は 51 都市・64 か所を見られます。

*Drawing Japanese cities in 3D from Project PLATEAU, Japan's open 3D city models, right in the browser. 64 places in 51 cities so far.*

[![空から見たみなとみらいの 3D 画面](docs/images/minatomirai.jpg)](https://yasumorishima.github.io/plateau-3d/)

**[▶ ブラウザで見る（みなとみらい）](https://yasumorishima.github.io/plateau-3d/)**　建物の写真を読み込むので、Wi-Fi をおすすめします。

- **空を飛ぶ**：街の上を自動で飛びます。画面に触れると、その場で止まって自由に見回せます。
- **自由に見て回る**：中心から約 3 km まで動けて、どこでも街に寄れます。端や、建物のデータが無い所では、画面にそう出ます。
- **見る向き・時間**：場所ごとの 3 つの視点と、昼・夕景・夜景を切り替えられます。
- **場所**：地方ごとの一覧から選べます。パソコンでは左にいつも出ていて、スマホでは「場所を変える」で開き、名前や県名で探せます。

## 街を歩く（横浜・関内）

[![横浜・関内の街をカモメが歩く画面](docs/images/walk-kannai.jpg)](https://yasumorishima.github.io/plateau-3d/walk.html)

**[▶ 横浜・関内を歩く](https://yasumorishima.github.io/plateau-3d/walk.html)**

> **あくまで参考です。** 個人が公開データから作った画面で、国や市が作ったものではありません。水の深さ・道すじ・時間は、実際とは違うことがあります。避難の判断には使わず、災害のときは、市や気象庁の情報と、まわりの状況に従ってください。

カモメになって、横浜の関内を歩けます。9 か所のスタンプを集めながら、その場所に来る水の想定を見くらべられます。

- **歩き方**：スマホでは、いちばん下の丸を親指で動かします。「自動で歩く」を押すと矢印の道を進むので、手を離して街を見られます。パソコンは矢印か WASD です。
- **空を飛ぶ**：「空を飛ぶ」を押すと、歩いているカモメがその場から飛び立ちます。左右で曲がり、上下で高さを変えます。「降りる」で近くの道に戻ります。水の想定を出したまま飛べますが、水を出すのは地図の範囲の中だけです。
- **水の想定**：津波・高潮・大岡川の洪水を選ぶと、想定で最大の深さまで水が上がります。今いる所の深さと、おとなのどこまで来るかが出ます。
- **避難場所**：指定緊急避難場所と、津波から逃げ込める建物（市の津波避難施設、2026 年 11 月 16 日現在の一覧）まで、歩ける道に沿った道すじが地面に出ます。道のり・歩く時間と、途中でいちばん深い水の想定も分かります。「水の浅い道」に切り替えると、少し遠回りして深い水を避ける道を、近い道と見くらべられます（信号や通行止めは考えない、計算の目安です）。受け入れの時間が決まっている建物は、選んだ時刻に開いている所だけを案内します。
- **津波の案内**：最大の波は後から来ることと、避難先までゆっくり歩いたときの時間も出します。「あと何分」という残り時間は、逃げ遅れにつながるので出しません。
- **歩いて着ける範囲**：いまいる所から、ゆっくり歩いて 5 分・10 分で着ける範囲を地図のように色で見せ、その中の避難場所などの数を出します。津波などの想定では、深い水（最大で 0.5 m 以上）を通らないと着けない所を、「揺れの後」では、幅 13 m 未満の狭い道を通らないと着けない所を、オレンジに分けます。計算の目安で、範囲の中なら安全という意味ではありません。
- **街ぜんたいの遠さ**：道ごとに、いちばん近い避難場所などまでゆっくり歩く時間を色で見せます。時刻を変えると、閉まる建物があるので、夜は遠い所が増えます。遠さだけの目安で、危険の度合いではありません。地図のすぐ外にある避難先も数え、いちばん近ければ、地図の端まで案内します。近くに、位置などを確かめられなかった避難先がある道は、色を付けません。地図の道をさわると、そこに立って、避難場所などまでの道すじを見られます。給水所とトイレは外を調べていないので、地図の端の近くに色の付かない道があります。
- **揺れ**：建物の高さの半分より近い、落ちてくる物に注意する所と、離れた広い所への道を出します。近い道と、建物から離れて歩く道を見くらべられます。建物の形だけから出した目安です。揺れている間は歩かず、頭を守ります。
- **揺れの後**：昔は海や川だった所、砂州だった所などを、強い地震で液状化する傾向の強さで色分けします。土地の成り立ちごとの一般的な傾向で、その場所を調べた結果ではありません。地震のあとにふさがりやすい、狭い道を避ける道すじ（広い道）も選べます。
- **病院**：「揺れの後」では、市の「災害時救急病院一覧」（2026 年 2 月 1 日時点）にある病院まで案内します。診療しているとは限りません。診療できるときは「診療中」の旗が出ます。
- **横浜スタジアム**：外側のスロープや階段を上って、2 階の通路を歩けます。通路の口から客席に出て、階段でグラウンドにも降りられます（空から降りることもできます）。本物の球場の中は、ふだん自由に入れません。段・座席・グラウンドへの階段は計算で付けた目安です。外側の形は、[3D プリント用に作った非公式の模型](https://github.com/yasumorishima/3d-prints/tree/main/works/2026-12-yokohama-stadium)のものです。色は、公開されている外観の写真を見て決めたおおよその色です。球場や球団とは関係ありません。

漢字にはふりがなが付きます（ボタンで消せます）。
- **トイレ**：公衆トイレの場所と、車いすやオストメイトの設備が分かります。
- **給水所**：断水のときに水をもらえる場所と、いつごろから使えるかが分かります。
- **時刻と車**：1 時間ごとの交通量の実測に合わせて、車の数が変わります（[japan-road-traffic](https://github.com/yasumorishima/japan-road-traffic) で集めているデータ）。夜は窓と街灯がつきます。

![いまいる所からゆっくり歩いて 5 分・10 分で着ける範囲を、深い水を通るかどうかで色分けした画面](docs/images/walk-range.jpg)

水の深さは国や県の想定で最大の場合のもので、必ずこうなる、または水の来ない所なら安全だ、という意味ではありません。避難は[横浜市のハザードマップ](https://www.city.yokohama.lg.jp/bousai-kyukyu-bohan/bousai-saigai/map/)で確かめてください。

## 見られる場所

| 地域 | 場所 |
| --- | --- |
| 北海道・東北 | [札幌](https://yasumorishima.github.io/plateau-3d/?area=sapporo/odori)・[仙台駅](https://yasumorishima.github.io/plateau-3d/?area=sendai/station)・[福島駅](https://yasumorishima.github.io/plateau-3d/?area=fukushima/station)・[郡山](https://yasumorishima.github.io/plateau-3d/?area=koriyama/station)・[南相馬・小高](https://yasumorishima.github.io/plateau-3d/?area=minamisoma/odaka) |
| 東京 | [東京駅・丸の内](https://yasumorishima.github.io/plateau-3d/?area=tokyo/marunouchi)・[人形町・日本橋](https://yasumorishima.github.io/plateau-3d/?area=tokyo/ningyocho)・[東京タワー](https://yasumorishima.github.io/plateau-3d/?area=tokyo/tower)・[新宿](https://yasumorishima.github.io/plateau-3d/?area=tokyo/shinjuku)・[渋谷](https://yasumorishima.github.io/plateau-3d/?area=tokyo/shibuya)・[浅草・スカイツリー](https://yasumorishima.github.io/plateau-3d/?area=tokyo/asakusa)・[豊洲](https://yasumorishima.github.io/plateau-3d/?area=tokyo/toyosu)・[池袋](https://yasumorishima.github.io/plateau-3d/?area=tokyo/ikebukuro)・[八王子](https://yasumorishima.github.io/plateau-3d/?area=hachioji/station)・[狛江](https://yasumorishima.github.io/plateau-3d/?area=komae/station) |
| 神奈川 | [みなとみらい](https://yasumorishima.github.io/plateau-3d/?area=yokohama/minatomirai)・[山下町・元町](https://yasumorishima.github.io/plateau-3d/?area=yokohama/yamashita)・[横浜駅](https://yasumorishima.github.io/plateau-3d/?area=yokohama/station)・[鎌倉](https://yasumorishima.github.io/plateau-3d/?area=kamakura/town)・[本厚木](https://yasumorishima.github.io/plateau-3d/?area=atsugi/station) |
| 北関東・埼玉・千葉 | [つくば](https://yasumorishima.github.io/plateau-3d/?area=tsukuba/center)・[宇都宮](https://yasumorishima.github.io/plateau-3d/?area=utsunomiya/station)・[前橋](https://yasumorishima.github.io/plateau-3d/?area=maebashi/center)・[熊谷](https://yasumorishima.github.io/plateau-3d/?area=kumagaya/station)・[大宮駅](https://yasumorishima.github.io/plateau-3d/?area=saitama/omiya)・[さいたま新都心](https://yasumorishima.github.io/plateau-3d/?area=saitama/shintoshin)・[浦和駅](https://yasumorishima.github.io/plateau-3d/?area=saitama/urawa)・[宮代](https://yasumorishima.github.io/plateau-3d/?area=miyashiro/station)・[柏](https://yasumorishima.github.io/plateau-3d/?area=kashiwa/station) |
| 甲信越・北陸 | [甲府](https://yasumorishima.github.io/plateau-3d/?area=kofu/castle)・[松本城](https://yasumorishima.github.io/plateau-3d/?area=matsumoto/castle)・[茅野](https://yasumorishima.github.io/plateau-3d/?area=chino/station)・[新潟](https://yasumorishima.github.io/plateau-3d/?area=niigata/bandai)・[長岡](https://yasumorishima.github.io/plateau-3d/?area=nagaoka/station)・[高岡](https://yasumorishima.github.io/plateau-3d/?area=takaoka/station)・[加賀・大聖寺](https://yasumorishima.github.io/plateau-3d/?area=kaga/daishoji)・[山代温泉](https://yasumorishima.github.io/plateau-3d/?area=kaga/yamashiro) |
| 東海 | [名古屋駅](https://yasumorishima.github.io/plateau-3d/?area=nagoya/station)・[沼津](https://yasumorishima.github.io/plateau-3d/?area=numazu/station)・[豊川](https://yasumorishima.github.io/plateau-3d/?area=toyokawa/suwa)・[豊橋](https://yasumorishima.github.io/plateau-3d/?area=toyohashi/station)・[岐阜](https://yasumorishima.github.io/plateau-3d/?area=gifu/station)・[大垣](https://yasumorishima.github.io/plateau-3d/?area=ogaki/station) |
| 近畿 | [京都駅・東山](https://yasumorishima.github.io/plateau-3d/?area=kyoto/station)・[西陣・二条城](https://yasumorishima.github.io/plateau-3d/?area=kyoto/nishijin)・[大阪城](https://yasumorishima.github.io/plateau-3d/?area=osaka/castle)・[堺](https://yasumorishima.github.io/plateau-3d/?area=sakai/kofun)・[姫路城](https://yasumorishima.github.io/plateau-3d/?area=himeji/castle)・[和田山](https://yasumorishima.github.io/plateau-3d/?area=asago/wadayama) |
| 中国地方 | [岡山城](https://yasumorishima.github.io/plateau-3d/?area=okayama/castle)・[広島](https://yasumorishima.github.io/plateau-3d/?area=hiroshima/peace)・[松江城](https://yasumorishima.github.io/plateau-3d/?area=matsue/castle)・[境港](https://yasumorishima.github.io/plateau-3d/?area=sakaiminato/port) |
| 四国 | [高松](https://yasumorishima.github.io/plateau-3d/?area=takamatsu/sunport)・[徳島](https://yasumorishima.github.io/plateau-3d/?area=tokushima/station)・[松山城](https://yasumorishima.github.io/plateau-3d/?area=matsuyama/castle)・[宇和島](https://yasumorishima.github.io/plateau-3d/?area=uwajima/castle)・[高知城](https://yasumorishima.github.io/plateau-3d/?area=kochi/castle) |
| 九州・沖縄 | [小倉](https://yasumorishima.github.io/plateau-3d/?area=kitakyushu/kokura)・[飯塚](https://yasumorishima.github.io/plateau-3d/?area=iizuka/center)・[佐世保](https://yasumorishima.github.io/plateau-3d/?area=sasebo/port)・[大町町](https://yasumorishima.github.io/plateau-3d/?area=omachi/center)・[日田](https://yasumorishima.github.io/plateau-3d/?area=hita/town)・[那覇](https://yasumorishima.github.io/plateau-3d/?area=naha/kokusai) |

試作なので、実際の街と違う所があります。

- 灰色の建物は、元のデータに写真が無いものです。街によっては、中心部の外がほとんど灰色になります。
- 夜の窓明かりは計算で付けたもので、実際の灯りではありません。
- 公園や街路の木の多くは、航空写真の緑の所に計算で置いたもので、実際の木の位置や大きさではありません。

## フォルダ

| 場所 | 中身 |
| --- | --- |
| [`areas/`](areas/) | 街ごとのデータの一覧・場所の設定・分かっていること（[横浜](areas/yokohama/)・[東京](areas/tokyo/)・[名古屋](areas/nagoya/)・[京都](areas/kyoto/)・[大阪](areas/osaka/)・[札幌](areas/sapporo/)・[仙台](areas/sendai/)・[広島](areas/hiroshima/)・[姫路](areas/himeji/)・[岡山](areas/okayama/)・[松山](areas/matsuyama/)・[北九州](areas/kitakyushu/)・[那覇](areas/naha/)・[新潟](areas/niigata/)・[さいたま](areas/saitama/)・[堺](areas/sakai/)・[高松](areas/takamatsu/)・[鎌倉](areas/kamakura/)・[松本](areas/matsumoto/)・[松江](areas/matsue/)・[高知](areas/kochi/)・[岐阜](areas/gifu/)・[高岡](areas/takaoka/)・[福島](areas/fukushima/)・[徳島](areas/tokushima/)・[宇都宮](areas/utsunomiya/)・[甲府](areas/kofu/)・[長岡](areas/nagaoka/)・[豊橋](areas/toyohashi/)・[八王子](areas/hachioji/)・[つくば](areas/tsukuba/)・[沼津](areas/numazu/)・[前橋](areas/maebashi/)・[佐世保](areas/sasebo/)・[大垣](areas/ogaki/)・[熊谷](areas/kumagaya/)・[厚木](areas/atsugi/)・[柏](areas/kashiwa/)・[境港](areas/sakaiminato/)・[郡山](areas/koriyama/)・[豊川](areas/toyokawa/)・[飯塚](areas/iizuka/)・[加賀](areas/kaga/)・[狛江](areas/komae/)・[宇和島](areas/uwajima/)・[日田](areas/hita/)・[南相馬](areas/minamisoma/)・[朝来](areas/asago/)・[宮代](areas/miyashiro/)・[茅野](areas/chino/)・[大町](areas/omachi/)） |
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

別の場所を描くときは `areas/<街>/scenes/` に設定を足し、`?area=<街>/<場所>` を付けて開きます（例：`?area=yokohama/minatomirai`）。`geoid_height` はその場所のジオイド高です（[国土地理院の計算サイト](https://vldb.gsi.go.jp/sokuchi/surveycalc/geoid/calcgh/calc_f.html)で調べられます）。ほかの設定は[作りと、つまずいた所](docs/how-it-works.md)に書いています。

## 出典とライセンス

- データ：3D都市モデル（Project PLATEAU）横浜市（2024年度）（国土交通省・横浜市）、千代田区・中央区・港区・新宿区・渋谷区・台東区・墨田区・江東区・豊島区・京都市・大阪市・岡山市・さいたま市・岐阜市・福島市・八王子市・大垣市・熊谷市・狛江市・宇和島市（いずれも 2025年度）、仙台市・広島市・堺市・鎌倉市・松江市・高岡市・長岡市・豊橋市・加賀市（いずれも 2024年度）、姫路市・新潟市・高知市・徳島市・宇都宮市・甲府市・つくば市・沼津市・前橋市・厚木市・宮代町・茅野市（いずれも 2023年度）、名古屋市・高松市・佐世保市・境港市・豊川市・南相馬市・朝来市・大町町（いずれも 2022年度）、札幌市・松本市・松山市・北九州市・那覇市・柏市・郡山市・飯塚市・日田市（いずれも 2020年度）（国土交通省）。[PLATEAU のサイトポリシー](https://www.mlit.go.jp/plateau/site-policy/)に従って使います（公共データ利用規約 PDL1.0、CC BY 4.0 と互換）。ここで作る絵や画面は、このデータを加工したものです。国や市・区が作ったものではありません。
- 地面：[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（全国最新写真・標高タイル）を加工して使います。ウェブ上でリアルタイムに読み込む使い方なので、出典とリンクを示せば申請は要りません（2026-12-24 に上のページで確認）。タイルを保存して配るときは条件が変わることがあります。
- 街を歩く画面：上の 2 つに加えて、地理院タイルの指定緊急避難場所データ・道路中心線・鉄道中心線・地形分類（ベクトルタイル提供実験）、横浜市の「公衆トイレ一覧」（CC BY 4.0）、「[災害時救急病院一覧](https://www.city.yokohama.lg.jp/kenko-iryo-fukushi/kenko-iryo/iryo/kyukyu/saigai/saigaiiryo.html)」（病院の名前だけ）、「交通量 API（国土交通省）機能による交通量（参考値）」（データ提供：[日本道路交通情報センター](https://www.jartic-open-traffic.org/)）を加工して使います。給水所は、横浜市水道局「[災害時給水所](https://www.city.yokohama.lg.jp/kurashi/sumai-kurashi/suido-gesui/suido/torikumi/saigai/oukyu-kyusui.html)」（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)）を加工して使います。津波避難施設は、横浜市の「[津波避難施設一覧](https://www.city.yokohama.lg.jp/bousai-kyukyu-bohan/bousai-saigai/map/tsunami/tsunami.html)」の名前と時間に、確かめた位置を付けたものです。避難場所や施設は、最新でない場合や載っていない場合があります。津波の時間の説明は神奈川県「[津波浸水想定について（解説）](https://www.pref.kanagawa.jp/uploaded/attachment/774580.pdf)」（2015 年）、ゆっくり歩く速さは横浜市「[地震被害想定調査報告書](https://www.city.yokohama.lg.jp/bousai-kyukyu-bohan/bousai-saigai/data/shiryodata/jishinjoho/higaisoutei.html)」（2026 年 10 月）の数字を引いています。
- 横浜スタジアムの外側（`areas/yokohama/walks/kannai/model.bin`）：[作者の模型](https://github.com/yasumorishima/3d-prints/tree/main/works/2026-12-yokohama-stadium)から作りました。PLATEAU と © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors のデータをもとにしているので、このファイルは [ODbL](https://opendatacommons.org/licenses/odbl/) で公開します
- 街の階段と公園のトイレ（`areas/yokohama/walks/kannai/` の `steps.json` と `toilets.json`）：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors のデータから作りました。この 2 つのファイルも [ODbL](https://opendatacommons.org/licenses/odbl/) で公開します
- コード：[MIT](LICENSE)
