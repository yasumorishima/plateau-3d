// 土地の成り立ち（国土地理院のベクトルタイル「地形分類」）と、強い地震のときの液状化の起こりやすさ。
// 成り立ちと傾向は、国土地理院の解説（https://www.gsi.go.jp/bousaichiri/lfc_index.html）を短くしたもの。
// 分類ごとの一般的な傾向で、その場所を調べた結果ではない。
// 番号（1 から）は land.png の値。R は元の地形、G は人が手を加えた地形（0 は無し）
export const LANDS = [
  { codes: [10101], name: '山地・斜面', story: '尾根や谷、傾きの急な土地', level: 0, caution: '大雨や地震での、崖崩れに注意。' },
  { codes: [10305, 10314], name: '台地・段丘', story: 'まわりより階段のように高い、平らな土地', level: 1, caution: '地盤は良く、揺れは小さめ。へりの斜面では崖崩れに注意。' },
  { codes: [10406], name: '山のふもと', story: '崖崩れなどの土砂がたまった、ゆるい斜面', level: 0, caution: '地盤は不安定で、地震での崖崩れに注意。' },
  { codes: [10512], name: '砂州・砂丘', story: '波や風が運んだ砂でできた、まわりより少し高い土地', level: 2 },
  { codes: [10701, 10702], name: '低い平野', story: '川の砂や泥がたまったり、昔の海底が陸になったりした平らな土地', level: 3 },
  { codes: [10703], name: '低い湿地', story: 'まわりより低く、泥がたまった土地', level: 2 },
  { codes: [10903], name: '水面', story: '海や川', level: 0 },
  { codes: [10904], name: 'もとは水の中', story: '昔の地図や写真では海・川・池だった所を、陸にした土地', level: 4, tendency: '強い～非常に強い' },
  { codes: [11001], name: '切り開いた土地', story: '斜面を切って平らにした土地', level: 0, caution: '地盤はおおむね良好。切った斜面の崩れに注意。' },
  { codes: [11005, 11014], name: '盛り土・埋立地', story: '土を盛ったり、海や川を埋めたりした土地', level: 4 },
];
export const LEVELS = [
  { name: '傾向の記載なし', color: '#8d97a5' },
  { name: '弱い', color: '#3fa37c' },
  { name: 'やや強い', color: '#f2d04b' },
  { name: 'やや強い～強い', color: '#f29a38' },
  { name: '非常に強い', color: '#dc4a3d' },
];
const FILL = LANDS.findIndex(({ codes }) => codes.includes(11005)) + 1;
const OLD_WATER = LANDS.findIndex(({ codes }) => codes.includes(10904)) + 1;
const HIGH = [1, 2, 3]; // 山・台地・ふもと。ここに盛った土は、液状化ではなく崩れに気をつける
export const WATER = LANDS.findIndex(({ codes }) => codes.includes(10903)) + 1;

// 元の地形と人の手の加わり方から、その場所の説明をまとめる
export function describeLand(natural, made) {
  const base = LANDS[natural - 1], top = LANDS[made - 1];
  if (!base && !top) return null;
  if (made === FILL && HIGH.includes(natural)) return { name: `${top.name}（${base.name}の上）`, story: top.story, level: 0, tendency: LEVELS[0].name, caution: '大雨や地震で、盛った土が崩れることがある。' };
  if (made === FILL && natural === OLD_WATER) return { name: `${base.name}、いまは${top.name}`, story: base.story, level: top.level, tendency: LEVELS[top.level].name };
  const main = top ?? base;
  return { tendency: LEVELS[main.level].name, ...main, name: top && base && natural !== WATER ? `${top.name}（${base.name}）` : main.name };
}
