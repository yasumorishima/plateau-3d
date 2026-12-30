# 南相馬市

出典：[3D都市モデル（Project PLATEAU）南相馬市（2022年度）](https://www.geospatial.jp/ckan/dataset/plateau-07212-minamisoma-shi-2022)（国土交通省）

- [`datasets_2022.json`](datasets_2022.json)：建物の配信 URL の一覧（7 件）。元は `https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`（認証なし）の `city_code` が `07212`
- [`scenes/`](scenes/)：場所ごとの設定。今あるのは `odaka.json`（小高駅のまわり）
- [`trees/`](trees/)：計算で置いた木の位置（地理院タイルの航空写真を加工したもの）

## 分かっていること（2026-12-30 に確認）

- 使う条件は横浜市と同じ（PLATEAU のサイトポリシー。商用も含めて無償）。
- 出典のページはまだ開けていない。G空間情報センターが 2026-12-29〜2027-01-03 の予定で止まっていて、URL はほかの街と同じ形から作った。再開したら開いて確かめる。
- 建物の写真は、小高駅のまわりではほぼすべての建物にある（写真つきの面が 100%）。原町駅のまわりは、まだ調べていない。橋と木のデータもあるが、まだ使っていない。
- 街の標高は約 25 m。`ground_height` に入れている。
- ジオイド高は場面の中心で 小高駅のまわり 42.05 m（国土地理院の計算サイト）。
