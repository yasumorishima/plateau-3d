// 画面の漢字に、ふりがなを付ける。
// よみは <rt> の属性に入れて CSS で描くので、元の文字（textContent）はそのままで、読み上げや検査には影響しない。
import { READINGS } from './readings.js';

const KANJI = /[一-龠々]/, KANA = (text) => text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
const SKIP = 'script, style, svg, input, textarea, title, x-yomi, [data-plain]';
const SAVED = 'furigana';
const DAYS = ['', 'ついたち', 'ふつか', 'みっか', 'よっか', 'いつか', 'むいか', 'なのか', 'ようか', 'ここのか', 'とおか'];
const PUN = /[0134689]$/; // 「ふん」ではなく「ぷん」になる数

// 「揺れの後」と「ゆれのあと」を、[漢字, よみ] とかなに分ける
function split(word, reading) {
  const parts = word.match(/[一-龠々]+|[^一-龠々]+/g);
  const found = KANA(reading).match(new RegExp(`^${parts.map((part) => (KANJI.test(part) ? '(.+?)' : KANA(part).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`));
  // かなの位置が合わないとき（1 人＝ひとり）は、まとめて 1 つにする
  if (!found) return [[word, reading]];
  let k = 1;
  return parts.map((part) => (KANJI.test(part) ? [part, found[k++]] : [part]));
}

// readings を足した辞書で、文を [文字, よみ（無いこともある）] の並びにする関数を作る
export function createReader(...readings) {
  const byFirst = new Map();
  for (const [word, reading] of Object.entries(Object.assign({}, READINGS, ...readings))) {
    if (!byFirst.has(word[0])) byFirst.set(word[0], []);
    byFirst.get(word[0]).push({ word, parts: split(word, reading) });
  }
  byFirst.forEach((list) => list.sort((a, b) => b.word.length - a.word.length));
  // 数の後ろは、数によって読みが変わる
  const counted = (text, at) => {
    const number = text.slice(0, at).match(/(\d+) ?$/)?.[1], rest = text.slice(at);
    if (!number) return null;
    if (/^分の \d/.test(rest)) return [['分', 'ぶん']];
    if (/^分後/.test(rest)) return [['分後', PUN.test(number) ? 'ぷんご' : 'ふんご']];
    if (rest[0] === '分') return [['分', PUN.test(number) ? 'ぷん' : 'ふん']];
    if (rest[0] === '月') return [['月', 'がつ']];
    if (/^時(?!間|刻|点)/.test(rest)) return [['時', 'じ']];
    if (/^日間/.test(rest)) return [['日間', 'にちかん']];
    if (rest[0] === '日') return [['日', 'にち']];
    if (rest[0] === '人') return [['人', 'にん']];
    return null;
  };
  return (text) => {
    const out = [];
    const plain = (value) => { if (out.length && out.at(-1).length === 1) out.at(-1)[0] += value; else out.push([value]); };
    for (let i = 0; i < text.length;) {
      const date = (i === 0 || !/\d/.test(text[i - 1])) && /月 ?$/.test(text.slice(0, i)) && text.slice(i).match(/^(\d{1,2}) ?日/);
      if (date && DAYS[date[1]]) { out.push([date[0], DAYS[date[1]]]); i += date[0].length; continue; }
      const found = counted(text, i) ?? (/\d/.test(text[i]) && /\d/.test(text[i - 1] ?? '') ? null : byFirst.get(text[i])?.find(({ word }) => text.startsWith(word, i))?.parts);
      if (!found) { plain(text[i++]); continue; }
      for (const [part, reading] of found) { if (reading) out.push([part, reading]); else plain(part); i += part.length; }
    }
    return out;
  };
}

// root の中の漢字に付け、あとから変わった文字にも付け続ける。buttons は、付ける・消すを切り替えるボタン
// data-plain の付いた所（出典など、決まった書き方の所）には付けない
export function startFurigana(root, buttons, ...readings) {
  const read = createReader(...readings), known = new Map();
  const made = (text) => {
    if (!known.has(text)) {
      if (known.size > 2000) known.clear();
      const holder = document.createElement('x-yomi');
      for (const [part, reading] of read(text)) {
        if (!reading) { holder.append(part); continue; }
        const isNext = holder.lastChild?.nodeName === 'RUBY', ruby = document.createElement('ruby'), rt = document.createElement('rt');
        rt.dataset.yomi = reading;
        rt.ariaHidden = 'true';
        if (isNext) ruby.className = 'next'; // よみどうしがくっつかないよう、少しあける
        ruby.append(part, rt);
        holder.append(ruby);
      }
      known.set(text, holder);
    }
    return known.get(text).cloneNode(true);
  };
  const add = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (KANJI.test(node.data) && node.parentElement && !node.parentElement.closest(SKIP)) node.replaceWith(made(node.data));
    } else if (node.nodeType === Node.ELEMENT_NODE && !node.closest(SKIP)) [...node.childNodes].forEach(add);
  };
  // ふりがなで文字が細かく分かれても、ボタンやリンクの読み上げ名は元の文のままにする
  const named = new WeakSet();
  const nameOf = (node) => {
    const host = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest('button, a, summary');
    if (!host || (host.hasAttribute('aria-label') && !named.has(host))) return;
    named.add(host);
    host.setAttribute('aria-label', host.textContent.trim());
  };
  add(root);
  root.querySelectorAll('button, a, summary').forEach(nameOf);
  const watcher = new MutationObserver((changes) => {
    for (const { type, target, addedNodes } of changes) {
      (type === 'characterData' ? [target] : addedNodes).forEach((node) => {
        if (!node.isConnected) return;
        if (node.nodeType === Node.ELEMENT_NODE) node.querySelectorAll('button, a, summary').forEach(nameOf);
        add(node);
      });
      if (target.isConnected) nameOf(target);
    }
    watcher.takeRecords(); // 自分で付けた分は見ない
  });
  watcher.observe(root, { childList: true, characterData: true, subtree: true });

  const show = (on) => {
    document.documentElement.classList.toggle('no-furigana', !on);
    buttons.forEach((button) => { button.textContent = on ? 'ふりがなを けす' : 'ふりがなを つける'; });
  };
  let isOn = true; // 何も選んでいなければ付ける
  try { isOn = localStorage.getItem(SAVED) !== 'off'; } catch { /* 保存できないブラウザ */ }
  show(isOn);
  buttons.forEach((button) => button.addEventListener('click', () => {
    isOn = !isOn;
    show(isOn);
    try { localStorage.setItem(SAVED, isOn ? 'on' : 'off'); } catch { /* 同上 */ }
  }));
}
