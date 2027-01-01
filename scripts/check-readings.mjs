// 画面に出る文字に、ふりがなの付かない漢字が無いかを調べる。足りない言葉は src/readings.js か areas/<街>/readings.json に足す。
// 使い方：node scripts/check-readings.mjs [--all]   --all を付けると、全部の文をふりがな付きで出す（読みの見直し用）
import { readdirSync, readFileSync } from 'node:fs';
import { createReader } from '../src/furigana.js';

const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const list = (path) => { try { return readdirSync(path); } catch { return []; } };
const withoutComments = (source) => source.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|\s)\/\*\*?\s[\s\S]*?\*\//g, '$1').replace(/(^|[\s;,{])\/\/ .*$/gm, '$1');
// 途中に入る数（${...}）は 5 として読む
const textsOf = (path) => [...withoutComments(readFileSync(path, 'utf8')).replace(/\$\{[^{}`]*\}/g, '5').matchAll(/(?:[0-9A-Za-z .]*[^\x00-\x7f])+/g)].map(([text]) => text.trim());
// 画面に出さない、調べた根拠や出典のメモ
const HIDDEN = new Set(['basis', 'source', 'building', 'why', 'unsure']);
const stringsIn = (value, key = '') => (HIDDEN.has(key) ? [] : typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.entries(value).flatMap(([name, child]) => stringsIn(child, name)) : []);

const readings = Object.fromEntries(list('areas').map((area) => [area, json(`areas/${area}/readings.json`)]));
const checks = [
  ['街を歩く画面', ['walk.html', ...list('src/walk').map((file) => `src/walk/${file}`)].flatMap(textsOf), createReader(...Object.keys(readings).filter((area) => list(`areas/${area}/walks`).length).map((area) => readings[area]))],
  ['空から見る画面', ['index.html', ...list('src').filter((file) => file.endsWith('.js') && !['readings.js', 'furigana.js'].includes(file)).map((file) => `src/${file}`)].flatMap(textsOf), createReader()],
  ...Object.keys(readings).map((area) => [area, [
    ...list(`areas/${area}/scenes`).flatMap((file) => { const { name, title, views } = json(`areas/${area}/scenes/${file}`); return [name, title, ...views.map((view) => view.name)]; }),
    ...list(`areas/${area}/walks`).flatMap((place) => ['scene', 'map', 'outside', 'toilets'].flatMap((file) => stringsIn(json(`areas/${area}/walks/${place}/${file}.json`)))),
  ], createReader(readings[area])]),
];
// 空から見る画面は、全部の街の読みをまとめて使う。まとめても読みが変わらないことも見る
const everyPlace = createReader(...Object.values(readings));
const missing = new Map();
let changed = 0;
for (const [name, texts, read] of checks) {
  for (const text of new Set(texts.filter((value) => /[一-龠々]/.test(value)))) {
    const shown = (reader) => reader(text).map(([part, reading]) => (reading ? `${part}(${reading})` : part)).join('');
    for (const [part, reading] of read(text)) if (!reading) for (const [word] of part.matchAll(/[一-龠々]+/g)) missing.set(`${word}（${name}：${text.slice(0, 40)}）`, true);
    if (readings[name] && shown(read) !== shown(everyPlace)) { changed++; console.log(`街をまとめると読みが変わる：${shown(read)} → ${shown(everyPlace)}`); }
    if (process.argv.includes('--all')) console.log(shown(read));
  }
}
console.log(missing.size || changed ? `読みの無い漢字 ${missing.size} か所\n${[...missing.keys()].join('\n')}` : 'どの漢字にも読みがある');
process.exitCode = missing.size || changed ? 1 : 0;
