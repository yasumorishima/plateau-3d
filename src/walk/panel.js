// 画面の文字とボタン
import { LEVELS as LAND_LEVELS } from './land.js';
import { DEEP } from './field.js';
import { REACH_COLORS, REACH_MINUTES } from './reach.js';
import { WALL_COLORS } from './wallColors.js';
import { WIDTHS } from './width.js';
const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
};

// おとな（およそ 165 cm）のどこまで水が来るか
const LEVELS = [[0.05, 'ぬれません'], [0.25, '足首くらいまで'], [0.5, 'ひざくらいまで'], [0.8, 'ももくらいまで'], [1.05, '腰くらいまで'], [1.35, '胸くらいまで'], [1.65, '首くらいまで']];
export const depthWords = (depth) => LEVELS.find(([limit]) => depth < limit)?.[1] ?? '背の高さより上';
const metersOf = (depth) => `${depth.toFixed(1)} m`;
const farOf = (meters) => (meters < 1000 ? `${Math.max(10, Math.round(meters / 10) * 10)} m` : `${(meters / 1000).toFixed(1)} km`);

const DAYS = { weekday: '平日', weekend: '土日祝' };
// 歩いて着ける範囲で、色を分けて見せるもの
const CAUTIONS = {
  water: { name: `深い水（${DEEP} m 以上）`, note: '地図の中の数。安全、という意味ではありません。' },
  narrow: { name: '狭い道（13 m 未満）', note: '地図の中の数。安全、という意味ではありません。' },
};
// 近い道と見くらべる道。bad は、避けるものの短い名前
const ROUTES = {
  deep: { title: '水の浅い道', bad: '深い水', better: '深い水＝0.5 m 以上。浅い道でも安全とは限りません。', same: '' },
  narrow: { title: '広い道', bad: '狭い道', better: '狭い道（13 m 未満）は、ふさがりやすい道です。', same: '' },
  slope: { title: '坂の少ない道', bad: '坂', better: '坂＝20 m で 1 m 以上変わる所。計算した目安。' },
  wall: { title: '離れて歩く道', bad: '建物の近く', better: '揺れている間は歩かず、頭を守ります。歩くのはそのあと。', same: '揺れている間は歩かず、頭を守ります。' },
};
const OSM = { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' }; // 模型の外形と、街の階段のもと
const LONG_SLOPE = 20; // m。坂をこれより長く歩くときに知らせる
const GOAL_NOTES = { shelter: '市の避難経路ではありません。', open: '市の避難案内ではありません。', hospital: '診療しているとは限りません。' };
// 0 が北、左回りが正のラジアンの向きを、8 方位の名前にする
const compassOf = (way) => ['北', '北西', '西', '南西', '南', '南東', '東', '北東'][(Math.round(way / (Math.PI / 4)) + 8) % 8];
const GOAL_NAMES = { stamp: 'スタンプ', shelter: '避難場所', supply: '給水所', toilet: 'トイレ', open: '広い所', hospital: '病院' };
const DRINK = 3; // L。1 人が 1 日に要る飲み水の目安
const SUPPLIES = {
  災害用地下給水タンク: '災害のあと、およそ 3 日間使えます。地域の人が仮設の蛇口を付けて配ります。',
  緊急給水栓: '4 日目ごろから、断水の様子を見て水道局が順に蛇口を付けます。',
  耐震給水栓: '地震に強い管につながった、屋外の水飲み場です。',
  配水池: '断水の様子を見て、水道局の職員が配ります。',
};

export function createPanel(walk, hasOsm) {
  document.title = walk.title;
  $('name').textContent = walk.name;
  const link = ({ text, url }) => make('a', { textContent: text, href: url, target: '_blank', rel: 'noopener' });
  const GSI = 'https://maps.gsi.go.jp/development/ichiran.html';
  const API = 'https://www.jartic-open-traffic.org/';
  // いつも出すのは短い形。正式な名前と条件は「説明」の出典に書く
  $('credit').append(
    '出典：', link(walk.credit), '、', link({ text: '地理院タイル', url: GSI }),
    ...(walk.supply ? ['、', link({ text: walk.city_name, url: walk.supply.page })] : []),
    ...(walk.traffic ? ['、', link({ text: '交通量 API', url: API })] : []),
    ...(hasOsm ? ['、', link({ ...OSM, text: 'OpenStreetMap' })] : []),
    'を加工',
  );

  let handlers;
  const card = $('card');
  const open = (...children) => {
    $('card-body').replaceChildren(...children);
    if (!card.open) card.showModal();
  };
  $('card-close').addEventListener('click', () => card.close());
  card.addEventListener('click', ({ target }) => { if (target === card) card.close(); });

  // 水の種類ごとの深さの棒。3 m をいちばん長い棒にする
  const bars = (depths) => make('ul', { className: 'bars' }, ...depths.map(({ name, depth }) => {
    const bar = make('i');
    bar.style.width = `${Math.min(depth / 3, 1) * 100}%`;
    return make('li', {}, make('span', { textContent: name }), make('b', { textContent: depth ? metersOf(depth) : '0 m' }), make('div', { className: 'bar' }, bar), make('small', { textContent: depthWords(depth) }));
  }));
  // 大事な 4 つを先に出し、残りはたたんでおく
  const fold = (title, ...children) => make('details', {}, make('summary', { textContent: title }), ...children);
  // 画面を文字だらけにしないよう、大事な一言だけを見せて、残りはここにしまう
  const more = (...children) => fold('くわしく', ...children);
  const about = () => open(
    make('h2', { textContent: 'この画面について' }),
    make('ul', { className: 'key' },
      make('li', {}, make('b', { textContent: 'あくまで参考の画面' }), make('span', { textContent: '個人が作ったもので、国や市のものではありません。避難の判断には使わないでください。' })),
      make('li', {}, make('b', { textContent: '水の深さは、想定で最大の場合' }), make('span', { textContent: '必ずこうなる、ではありません。水の来ない所も、安全とは限りません。' })),
      make('li', {}, make('b', { textContent: '黄色い矢印は、計算した目安' }), make('span', { textContent: '市の避難経路ではありません。' })),
      make('li', {}, make('b', { textContent: '避難は、公式の情報で確かめる' }), make('span', {}, link(walk.official))),
    ),
    more(
      fold('データと道すじ', text('データには、誤りや古い所、実際との違いがありえます。矢印の道すじは、信号や横断歩道の位置、工事・通行止め、物でふさがることを考えていません。')),
      fold('水の深さと「水の浅い道」', text('深さは、国や県が想定した最大のものを、3D都市モデルの浸水想定区域データから出しています。水が上がる速さは、見せるための演出です。「水の浅い道」は、想定で最大の深さのときに、深い所をなるべく避けた道です。浅い所でも、流れやふたの外れた穴で危ないことがあり、安全な道という意味ではありません。')),
      ...walk.water.filter(({ timing }) => timing).map(({ name, timing }) => fold(`${name}が来る時間`, text(timing.text), make('p', {}, link(timing.link)))),
      fold('揺れ', text('看板やガラスの落下に注意し、丈夫なビルのそばなら中へ入ります。オレンジの所は、建物の高さの半分より近い所です。国の外壁の診断指針（1990 年）などが、外壁の落ちる範囲を「高さの 2 分の 1」としているのをもとにしました。看板や窓ガラスなどは、地震のあとに建物を調べる人の手引き（応急危険度判定マニュアル、2026 年）が、取り付けてある高さの半分を、落ちてくる範囲の目安にしています。はね返って、もっと遠くへ飛ぶこともあります。「離れて歩く道」は、建物の近くと、車道や道でない土地を避けます。歩道と車道の区別がデータに無い道では、端から 4 m より内側を車道とみなした推定です。実際には歩道を歩いてください。建物の形だけから出した目安で、その建物から物が落ちるという意味ではありません。緑の所なら安全という意味でもありません。電線やブロック塀、木は入っていません。'), make('p', {}, link({ text: '外壁の診断指針（国土交通省）', url: 'https://www.mlit.go.jp/notice/noticedata/sgml/102/81000188/81000188.html' }), '、', link({ text: '応急危険度判定マニュアル（日本建築防災協会）', url: 'https://www.ishi-kjk.com/info/2026/260629_1-1.pdf' }), '、', link({ text: '緊急地震速報を見聞きしたときの行動（気象庁）', url: 'https://www.jma.go.jp/jma/kishou/know/jishin/eew/koudou/koudou.html' }))),
      fold('揺れの後', text('地面の色は、国土地理院の「地形分類」から、強い地震で液状化する傾向の強さを色にしたものです。土地の成り立ちごとの一般的な傾向で、地盤を調べた結果でも、地震のときの予測でもありません。地盤改良などの対策は入っていません。境目は、もとの地図が作られたころのものです。「広い道」は、内閣府（2013 年）の道のふさがり方の式で、狭い道ほど係数が大きいことをもとに、狭い道を避けて選んだ道すじです。広い道でも、落ちてくる窓ガラスや看板に注意してください。道の幅は 3D 都市モデルの道路の形から測った目安です。揺れの強さや、建物ごとの倒れやすさは入っていません。海の近くでは、強い揺れのあとに津波が来ることがあります。'), make('p', {}, link(walk.land.official), '、', link({ text: '土地の成り立ちの解説（国土地理院）', url: 'https://www.gsi.go.jp/bousaichiri/lfc_index.html' }))),
      fold('避難場所と歩く時間', text(`国土地理院の指定緊急避難場所データと、市の津波避難施設の一覧（${walk.tsunami_date}現在）です。津波避難施設は、選んだ時刻に受け入れている所だけを案内します。位置を確かめられなかった施設は載せていません。最新でない場合や、載っていない場所があります。道すじは、歩道を優先して計算しています。OpenStreetMap にある街の階段は避け、避けられないときは「階段あり」と出します。歩道と車道の高さまで分かる細かいデータのある道（この範囲の道の約 2 割）では、5 cm 以上の縁石も、なるべく避けます。ほかの道の縁石や、載っていない階段は分かりません。災害の想定を選んでいないとき、坂を避けられる所では「坂の少ない道」も選べます。坂を 20 m 以上歩く道では「坂」の長さを出します（水や建物を避ける道は、坂が増えることがあります。水の浅い道と広い道では、危険が増えない範囲で坂の少ない方を選びます）。坂は、国土地理院の標高などから計算した、20 m で 1 m 以上変わる所です。車いすやベビーカーで必ず通れる道、という意味ではありません。歩く時間は 1 分 80 m で計算した目安です。「ゆっくり」は、手助けが要る人といっしょに避難するときの速さ（1 分に約 32 m）で、横浜市の地震被害想定（2026 年 10 月）が使っている値です。信号や人混み、暗さで、もっとかかることがあります。「街ぜんたい」の地図では、道をさわるとそこに立ち、避難場所などまでの道すじを見られます。色は、道ごとに、いちばん近い避難場所など（選んだ行き先）までの遠さを、時間だけで色にしたものです。避難場所は、地図のすぐ外にある所も数え、いちばん近ければ、地図の端まで案内します（外の道のりは、道路の中心線で測った目安です）。位置や、いまも開いているかを確かめられなかった避難先があり、そこなら 10 分以内かもしれない道は、色を付けていません。給水所とトイレは外を調べていないので、地図の端の近くで 10 分を超える所に、色を付けていません。「歩いて着ける範囲」は、いまいる所からこの「ゆっくり」の速さで歩ける所を計算したものです。津波などの想定を選ぶと、最大の深さのときに 0.5 m 以上の水を通らないと着けない所を、「揺れの後」では、幅 13 m 未満の道を通らないと着けない所を、オレンジにします。水が来る時間や、実際にふさがった道は考えていません。その時間までなら大丈夫、範囲の中なら安全、という意味ではありません。カモメは、見て回りやすいように、人より速く走ります。`)),
      ...(walk.closed ?? []).map(({ name, date, until, source }) => fold('工事中の所', text(`${name}は、工事中（${date}に確認。${until}）なので、トイレや広い所の行き先にしていません。画面の街並みは、工事の前のものです。`), make('p', {}, link(source)))),
      ...(walk.traffic ? [fold('車の数', text(`${walk.traffic.place}の計測点の、1 時間ごとの台数の平均に合わせて増減します（画面の 1 台が約 40 台）。計測点はこの範囲の外にあり、渋滞や、この道の台数を表すものではありません。このサービスは、交通量 API 機能を使用していますが、サービスの内容は国土交通省によって保証されたものではありません。`))] : []),
      fold('街の形と飾り', text('建物・道・標識・信号・街路樹の位置と大きさは 3D都市モデル、建物の写真も 3D都市モデルのものです（撮った時のもので、今とは違うことがあります）。データの無い所と範囲の外の木は、航空写真の緑から置いたもの、写真が粗い壁の窓、写真の無い建物の壁の色と窓、細かいデータの無い道の歩道と中央の線、路面のざらつき、葉の形、車、空の雲は、計算で付けた飾りです。道の外の地面と、写真の無い建物の屋根の色は航空写真です。信号は点けていません。国や市が作ったものではありません。')),
      fold('空を飛ぶ', text('歩いている所から飛び立ち、近くの道に降ります。屋根の高さは 4 m ごとの表で見ているので、細い塔や看板をかすめることがあります。範囲の外の地面は、粗い航空写真と標高です。遠くの建物は、3D都市モデルの大きさと高さだけを使った箱です。色は壁の写真の平均（写真の無い建物は計算）、窓は計算で付けていて、実際のものではありません。水の想定は、範囲の中だけに出します。')),
      ...(walk.model ? [fold(walk.model.name, text('外側の壁・柱・2 階の通路・スロープ・照明塔は、個人が 3D プリント用に作った非公式の模型の形です。球場や球団とは関係ありません。階段の段の数・踊り場・手すりは、建築基準法の寸法の決まりから置いた目安です。柱の数や太さなどには推定があり、外側の色（白い柱、れんが色の低い壁、紺色の帯）は、公開されている外観の写真を見て決めた、おおよその色です。看板やロゴは入れていません。催しのときなど、通路やスロープに入れないことがあります。避難先の案内ではありません。'), text('中の客席とグラウンドにも入れますが、ふだんは自由に入れない所です。客席の傾きは 3D都市モデルの形、通路から客席へ抜ける口の位置と内野の土の形は航空写真、塁の間などは野球の規格の寸法をもとにしています。段や座席の数、座席の色、グラウンドへ降りる階段、夜の照明は、計算で付けた目安です。案内の道すじは、球場の中を通り抜ける近道には使いません。'))] : []),
      fold('出典', make('p', {}, '出典：', link(walk.credit), '、', link({ text: '地理院タイル（全国最新写真・標高タイル・道路中心線・鉄道中心線・指定緊急避難場所・地形分類）', url: GSI }), ...(walk.supply ? ['、', link({ text: `${walk.supply.name}（CC BY 4.0）`, url: walk.supply.page }), '、', link({ text: '市の津波避難施設一覧', url: walk.tsunami_page })] : []), ...(walk.toilet ? ['、', link({ text: `${walk.toilet.name}（CC BY 4.0）`, url: walk.toilet.page })] : []), ...(walk.hospital ? ['、', link({ text: walk.hospital.name, url: walk.hospital.page })] : []), ...(walk.model ? ['、', link({ text: walk.model.name, url: walk.model.page })] : []), ...(hasOsm ? ['、', link(OSM), '（ODbL）'] : []), ...(walk.traffic ? ['、', link({ text: '「交通量 API（国土交通省）機能による交通量（参考値）」（データ提供：日本道路交通情報センター）', url: API })] : []), 'を加工して作成')),
    ),
  );
  $('about').addEventListener('click', about);
  const text = (value, className = '') => make('p', { textContent: value, className });

  const hazardButtons = [
    [-1, 'なし', () => handlers.setWater(-1)],
    ...walk.water.map(({ name, short }, i) => [i, short ?? name, () => handlers.setWater(i)]),
    ['shake', walk.shake.name, () => handlers.setQuake('shake')],
    ['after', walk.land.name, () => handlers.setQuake('after')],
  ].map(([id, textContent, onclick]) => ({ id, button: make('button', { type: 'button', textContent, onclick: () => { closeChoices(); onclick(); } }) }));
  // 地震の 2 つの場面の、色の凡例と一言
  const quakes = {
    shake: {
      legend: [{ name: '建物に近い（高さの半分より内側）', color: WALL_COLORS.near }, { name: '離れている', color: WALL_COLORS.away }],
      note: [],
    },
    after: { legend: LAND_LEVELS.slice(1), note: ['一般的な傾向で、調べた結果ではない。', link(walk.land.official)] },
  };
  $('waters').append(...hazardButtons.map(({ button }) => button));
  const routeButtons = Object.fromEntries([['near', '近い道'], ['careful', '']].map(([mode, name]) => {
    const facts = make('small'), title = make('b', { textContent: name });
    const button = make('button', { type: 'button', onclick: () => { closeChoices(); handlers.setRouteMode(mode); } }, title, facts);
    $('routes-buttons').append(button);
    return [mode, { button, facts, title }];
  }));
  const pages = ['goal', 'water', 'hour'];
  const openPage = (chosen) => pages.forEach((id) => {
    $(`tab-${id}`).setAttribute('aria-selected', id === chosen);
    $(`page-${id}`).hidden = id !== chosen;
  });
  pages.forEach((id) => $(`tab-${id}`).addEventListener('click', () => openPage(id)));
  openPage('goal');
  const goalButtons = { stamp: $('goal-stamp'), shelter: $('goal-shelter'), supply: $('goal-supply'), toilet: $('goal-toilet'), open: $('goal-open'), hospital: $('goal-hospital') };
  goalButtons.supply.hidden = !walk.supply;
  goalButtons.toilet.hidden = !walk.toilet;
  Object.entries(goalButtons).forEach(([kind, button]) => button.addEventListener('click', () => { closeChoices(); handlers.setGoal(kind); }));
  $('bird').addEventListener('click', () => handlers.setBird($('bird').getAttribute('aria-pressed') !== 'true'));
  const rangeButtons = { here: $('range-here'), town: $('range-town') };
  Object.entries(rangeButtons).forEach(([id, button]) => button.addEventListener('click', () => handlers.setRange(button.getAttribute('aria-pressed') === 'true' ? null : id)));
  const dayButtons = { weekday: $('weekday'), weekend: $('weekend') };
  $('hour').addEventListener('input', () => handlers.setHour(Number($('hour').value), dayKind));
  let dayKind = 'weekday';
  Object.entries(dayButtons).forEach(([kind, button]) => button.addEventListener('click', () => handlers.setHour(Number($('hour').value), kind)));
  $('start').addEventListener('click', () => { $('intro').hidden = true; $('hud').inert = false; });
  // 指で使うときは、歩く（下を親指の場所にする）と、選ぶ（枠を開く）を切り替える
  let isTouch = false;
  const setWalking = (walking) => {
    document.body.classList.toggle('walking', isTouch && walking);
    $('menu').textContent = walking ? 'えらぶ' : 'とじて歩く';
    $('menu').setAttribute('aria-expanded', !walking);
  };
  const setTouch = () => {
    if (isTouch) return;
    isTouch = true;
    document.body.classList.add('touch');
    setWalking(true);
  };
  if (matchMedia('(pointer: coarse)').matches) setTouch();
  // 災害や行き先を選んだら、街が見えるように枠をしまう。選び直すときは「えらぶ」で、同じ所が開く
  // 範囲を見ている間は、色の見方が枠の中にあるので、開いたままにする
  const closeChoices = () => { if ($('range-box').hidden) setWalking(true); };
  const isWalking = () => document.body.classList.contains('walking');
  $('menu').addEventListener('click', () => setWalking(!isWalking()));
  let isFlying = false;
  $('fly').addEventListener('click', () => handlers.setFly(!isFlying));
  $('auto').addEventListener('click', () => isFlying ? handlers.setFly(false) : handlers.setAuto($('auto').getAttribute('aria-pressed') !== 'true'));
  const PAD_MARGIN = 16; // px。帯の少し上に触れても歩けるようにする

  const set = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
  return {
    connect(next) { handlers = next; },
    // 上と下の枠に隠れない所の中心（画面の座標）
    freeCenter(bird, range) {
      const bottom = $('dock').getBoundingClientRect(), head = $('head').getBoundingClientRect();
      if (range) {
        const isBeside = bottom.top < innerHeight * 0.25, wide = isBeside ? bottom.left : innerWidth, top = innerWidth > 900 ? head.bottom : $('goal').getBoundingClientRect().bottom, end = isBeside ? innerHeight : bottom.top;
        return { x: wide / 2, y: (top + end) / 2, wide, high: Math.max(end - top, 80) };
      }
      const goal = $('goal').getBoundingClientRect(), under = !bird && goal.right > innerWidth / 2 ? goal.bottom + (bottom.top - goal.bottom) * 0.32 : 0; // 行き先の札が大きいときは、主人公が札に隠れないように下げる
      return bottom.top < innerHeight * 0.25
        ? { x: bottom.left / 2, y: innerHeight * (bird ? 0.86 : 0.55) }
        : { x: innerWidth / 2, y: Math.max(under, head.bottom + (bottom.top - head.bottom) * (bird ? 0.86 : isWalking() ? 0.52 : 0.62)) }; // 上から見るときは行き先の側を広く、歩くときは親指から離す
    },
    setTouch,
    isPad(x, y) {
      const { left, right, top } = $('dock').getBoundingClientRect();
      return isWalking() && x >= left && x <= right && y >= top - PAD_MARGIN;
    },
    // on が null なら、この場所では飛べない
    setFly(on) {
      isFlying = Boolean(on);
      $('fly').hidden = on === null;
      set('fly', isFlying ? '道に降りる' : '空を飛ぶ');
      $('fly').setAttribute('aria-pressed', isFlying);
      $('bird').hidden = isFlying;
      $('away').hidden = on === false; // 飛んでいる間は、街の外の空（空から見る画面）へも行ける
      set('pad', isFlying ? 'ここで\n飛ぶ' : 'ここで\n歩く');
      set('auto', isFlying ? '▼ 降りる' : '▶ 自動で歩く');
      if (isFlying) setWalking(true);
    },
    setAuto(on) {
      if (isFlying) return;
      $('auto').textContent = on ? '■ とまる' : '▶ 自動で歩く';
      $('auto').setAttribute('aria-pressed', on);
      if (on) setWalking(true);
    },
    // 上から見たときの、いまいる所の印。ビルのかげに入っても分かるようにする
    setHere(at) {
      if ($('here').hidden !== !at) $('here').hidden = !at;
      if (at) $('here').style.transform = `translate(${at.x}px, ${at.y}px)`;
    },
    // 上から見たときの、行き先の札。画面の外にあるときは、その方向の端に置いて向きを示す
    setTag(tag) {
      const box = $('goal-tag');
      if (box.hidden !== !tag) box.hidden = !tag;
      if (!tag) return;
      const { name, meters, kind, angle, seen, hero } = tag;
      box.dataset.kind = kind;
      const [arrow, title, far] = box.children;
      if (title.textContent !== name) title.textContent = name;
      const words = `この先 ${farOf(meters)}`;
      if (far.textContent !== words) far.textContent = words;
      const wide = box.offsetWidth / 2 + 10, tall = box.offsetHeight / 2 + 8;
      const dock = $('dock').getBoundingClientRect(), isBeside = dock.top < innerHeight * 0.25;
      const left = wide, right = Math.max(left, (isBeside ? dock.left : innerWidth) - wide);
      const top = $('goal').getBoundingClientRect().bottom + tall, bottom = Math.max(top, (isBeside ? innerHeight : dock.top) - tall);
      const isInside = seen && seen.x >= 0 && seen.x <= innerWidth && seen.y - 34 >= top && seen.y <= bottom;
      let x = seen?.x, y = seen?.y - 34; // 旗に重ならないよう、少し上
      if (!isInside) {
        const dx = Math.sin(angle), dy = -Math.cos(angle);
        const reach = Math.min(dx ? ((dx > 0 ? right : left) - hero.x) / dx : Infinity, dy ? ((dy > 0 ? bottom : top) - hero.y) / dy : Infinity);
        x = hero.x + dx * Math.max(reach, 0);
        y = hero.y + dy * Math.max(reach, 0);
      }
      // 札が長くて、いまいる所の印に重なるときは、上か下へよける
      const middle = Math.min(Math.max(x, left), right), gap = tall + 24;
      const isOver = Math.abs(middle - hero.x) < wide + 24 && Math.abs(y - hero.y) < gap;
      if (isOver) y = hero.y - gap >= top ? hero.y - gap : hero.y + gap;
      arrow.style.transform = `rotate(${isInside && !isOver ? Math.PI : angle}rad)`;
      box.style.transform = `translate(${Math.min(Math.max(x, left), right)}px, ${Math.min(Math.max(y, top), bottom)}px) translate(-50%, -50%)`;
    },
    isClosed: isWalking, // 選ぶ枠をしまっているか
    isOpen: () => card.open || !$('intro').hidden,
    loading: (count) => set('start', count ? `街を組み立てています（残り ${count}）` : '街を組み立てています'),
    ready() { $('start').disabled = false; set('start', '歩きはじめる'); },
    fail(message) { set('start', message); $('start').disabled = true; },
    // chosen は、水の種類の番号（-1 はなし）か、地震の場面（'shake'・'after'）
    markHazard: (chosen) => hazardButtons.forEach(({ id, button }) => button.setAttribute('aria-pressed', id === chosen)),
    markGoal: (kind) => Object.entries(goalButtons).forEach(([id, button]) => button.setAttribute('aria-pressed', id === kind)),
    markBird(bird, range) {
      $('bird').setAttribute('aria-pressed', bird);
      Object.entries(rangeButtons).forEach(([id, button]) => button.setAttribute('aria-pressed', id === range));
      set('range-here', range === 'here' ? '範囲を消す' : '歩ける範囲：ここから');
      set('range-town', range === 'town' ? '範囲を消す' : '歩ける範囲：街ぜんたい');
      $('range-box').hidden = !range;
    },
    // shares は、道の面積の割合 [近い方, 遠い方まで, それより先, 地図の端でわからない]
    // beyond は、数えに入れた、地図のすぐ外の行き先の数
    // isKnown は、地図の外の行き先まで調べてあるか
    setTown(shares, kind, beyond, isKnown) {
      const percent = (share) => (share > 0 && share < 0.01 ? '1% 未満' : `${Math.round(share * 100)}%`);
      $('range-legend').replaceChildren(...[`${REACH_MINUTES[0]} 分以内`, `${REACH_MINUTES.join('～')} 分`, `${REACH_MINUTES[1]} 分より遠い`].map((name, i) => {
        const mark = make('i');
        mark.style.background = REACH_COLORS[i];
        return make('li', {}, mark, `${name} ${percent(shares[i])}`);
      }));
      const names = `${GOAL_NAMES[kind]}${beyond ? `（地図のすぐ外の ${beyond} か所も）` : ''}`;
      set('range-note', `${names}まで、ゆっくり歩く時間。危険の度合いではありません。${shares[3] ? `色の無い道（${percent(shares[3])}）は、${isKnown ? '' : '地図の端で'}わからない所です。` : ''}`);
    },
    // isKnown は setTown と同じ（外にもある行き先は、数が地図の中だけだと分かるようにする）
    // counts は、近い方・遠い方の範囲に入る行き先の数と、caution（'water'・'narrow'）があるときは、それを通らないと着けない数
    setReach(counts, kind, caution, isKnown) {
      $('range-legend').replaceChildren(...counts.map((count, i) => {
        const mark = make('i');
        mark.style.background = REACH_COLORS[i];
        return make('li', {}, mark, `${i < 2 ? `${REACH_MINUTES[i]} 分以内` : `${REACH_MINUTES[1]} 分以内でも、${CAUTIONS[caution].name}を通る`}：${i < 2 ? `${GOAL_NAMES[kind]} ` : ''}${count} か所`);
      }));
      set('range-note', CAUTIONS[caution]?.note ?? `${isKnown ? '地図の中の数。' : ''}安全、という意味ではありません。`);
    },
    setStamps: (count, total) => set('stamp-count', `${count}/${total}`),
    setDepth(value) {
      $('depth').hidden = !value;
      if (!value) return;
      set('depth-value', value.depth ? metersOf(value.depth) : '0 m');
      set('depth-words', value.words);
      $('depth-level').style.height = `${Math.min(value.depth / 1.65, 1) * 100}%`;
    },
    setWarning(value) {
      $('water-warning').hidden = !value;
      set('water-warning', value ?? '');
    },
    showQuake(scene) {
      $('land-box').hidden = !scene;
      goalButtons.open.hidden = scene !== 'shake'; // 広い所は、揺れのときだけの行き先
      goalButtons.hospital.hidden = scene !== 'after' || !walk.hospital; // 病院は、揺れの後だけの行き先
      if (!scene) return;
      $('land-legend').replaceChildren(...quakes[scene].legend.map(({ name, color }) => {
        const mark = make('i');
        mark.style.background = color;
        return make('li', {}, mark, name);
      }));
      $('land-note').hidden = !quakes[scene].note.length;
      $('land-note').replaceChildren(...quakes[scene].note);
    },
    setWall(isNear) {
      $('land').hidden = false;
      set('land-title', 'いまいる所');
      set('land-name', isNear ? '建物に近い所' : '建物から離れた所');
      set('land-level', isNear ? '落ちてくるガラスや外壁に注意' : '建物の高さの半分より離れています');
      set('land-width', '');
      $('land-mark').style.background = WALL_COLORS[isNear ? 'near' : 'away'];
    },
    setLand(land, width) {
      $('land').hidden = !land;
      if (!land) return;
      set('land-title', 'ここの土地');
      set('land-name', land.name);
      set('land-level', land.level ? `液状化の傾向：${land.tendency}` : land.caution ?? '');
      set('land-width', width ? `道の幅：${WIDTHS[width].name}` : '');
      $('land-mark').style.background = LAND_LEVELS[land.level].color;
    },
    setGoal(goal, kind) {
      set('goal-name', goal ? `${goal.name}${goal.isOutside ? '（地図の外）' : ''}` : kind === 'stamp' ? 'スタンプがそろいました！' : 'この範囲に、いま案内できる場所がありません');
      set('goal-far', goal ? `${goal.isRoute ? '' : 'まっすぐ '}${farOf(goal.distance)}・約 ${Math.max(1, Math.round(goal.minutes))} 分${goal.slowMinutes ? `（ゆっくり ${Math.max(1, Math.round(goal.slowMinutes))} 分）` : ''}` : '');
      $('goal-arrow').hidden = !goal;
      $('goal-stairs').hidden = !goal?.hasStairs;
      $('goal-slope').hidden = !(goal?.slope >= LONG_SLOPE);
      if (goal?.slope >= LONG_SLOPE) set('goal-slope', `坂 ${farOf(goal.slope)}`);
      // 注意書きは、いつも出している下の 1 本にまとめる
      set('reference-note', `あくまで参考。${goal?.isWaterCut ? '水を出しているのは地図の範囲だけです。' : ''}${goal && GOAL_NOTES[kind] || ''}`);
      $('way').hidden = goal?.deepest === undefined;
      set('way-title', goal?.isOutside ? '途中（地図の中）' : '途中の最大');
      if (goal?.deepest !== undefined) set('way-value', goal.deepest ? metersOf(goal.deepest) : '0 m');
      $('auto').disabled = !goal && !isFlying;
      if (goal) $('goal-arrow').style.transform = `rotate(${goal.angle}rad)`;
    },
    // 近い道と、caution（ROUTES のどれか）を避ける道の見くらべ。避けても良くならない所では、careful に近い道と同じものが来る
    setRoutes(paths, chosen, caution) {
      $('routes').hidden = !paths;
      if (!paths) return;
      const page = $(caution === 'slope' ? 'page-goal' : 'page-water'); // 坂は、災害を選んでいないときの行き先のところに出す
      if ($('routes').parentElement !== page) page.append($('routes'));
      const { title, bad, better, same } = ROUTES[caution], { near, careful } = paths;
      $('routes-buttons').hidden = careful === near; // 選んでも変わらない所では、選ぶボタンを出さない
      if (routeButtons.careful.title.textContent !== title) routeButtons.careful.title.textContent = title;
      for (const [mode, { button, facts }] of Object.entries(routeButtons)) {
        const { meters, [caution]: length } = paths[mode];
        button.setAttribute('aria-pressed', mode === chosen);
        const value = `${farOf(meters)}・${bad} ${length < 5 ? 'なし' : farOf(length)}`;
        if (facts.textContent !== value) facts.textContent = value;
      }
      set('routes-note', near.goal.beyond ? `近い道の${bad}は、地図の中だけの長さです。地図の外は分かりません。` : careful === near ? same : caution === 'slope' ? `${better}${careful.meters - near.meters < 1 ? '遠回りなし' : `遠回りは約 ${farOf(Math.max(10, careful.meters - near.meters))}`}` : better);
    },
    setNotice(value, isStrong = false) { set('notice', value); $('notice').classList.toggle('strong', isStrong); },
    setHour(hour, kind, traffic) {
      dayKind = kind;
      $('hour').value = hour;
      $('hour').setAttribute('aria-valuetext', `${hour} 時`);
      set('hour-label', `${hour} 時`);
      Object.entries(dayButtons).forEach(([id, button]) => button.setAttribute('aria-pressed', id === kind));
      set('traffic', traffic ? `車の数の目安：1 時間に ${traffic.vehicles.toLocaleString()} 台` : '');
    },
    showStamp({ name, depths, isNew, land, count, total }) {
      open(
        make('div', { className: 'seal', textContent: isNew ? 'スタンプ！' : '来ました' }),
        make('h2', { textContent: name }),
        text('水の想定の深さ'),
        bars(depths),
        ...(land ? [more(make('h3', { textContent: `土地の成り立ち：${land.name}` }), text(`${land.story}です。${land.level ? `強い地震で液状化する傾向は「${land.tendency}」とされています。` : ''}${land.caution ?? ''}`))] : []),
        text(count === total ? `${total} か所すべて集まりました。おつかれさまでした！` : `あと ${total - count} か所です。`, 'strong'),
      );
    },
    showSupply({ name, equipment, depths }) {
      open(
        make('div', { className: 'seal blue', textContent: '災害時給水所' }),
        make('h2', { textContent: name }),
        text('容器は、自分で持って行きます。', 'strong'),
        more(
          ...equipment.flatMap(({ type, cubic }) => [
            make('h3', { textContent: type }),
            text(`${SUPPLIES[type] ?? ''}${cubic ? `水の量は ${cubic.toLocaleString()} m³。1 人 1 日 ${DRINK} L として、約 ${(Math.floor(cubic * 1000 / DRINK / 3 / 100) * 100).toLocaleString()} 人の 3 日分です。` : ''}`),
          ]),
          text('このあたりの、水の想定の深さ：'),
          bars(depths),
          make('p', { className: 'small' }, link({ text: walk.supply.name, url: walk.supply.page }), 'の一覧から。いつ開くかは、災害のときの市の案内で確かめてください。'),
        ),
      );
    },
    showOpen({ name, depths }) {
      const wet = depths.filter(({ depth }) => depth >= 0.05);
      open(
        make('div', { className: 'seal green', textContent: '広い所' }),
        make('h2', { textContent: name }),
        text('揺れている間は動かず、頭を守ります。', 'strong'),
        text('強い揺れや長い揺れのあとは、津波から逃げて高い所へ。'),
        ...(wet.length ? [text(`${wet.map(({ name: kind }) => kind).join('・')}の想定では、水が来る所です。`, 'strong')] : []),
        more(
          text('まわりの建物から、その高さの半分より離れた所です。おさまったら、建物やブロック塀から離れて、次の揺れに備えます。'),
          text('このあたりの、水の想定の深さ：'),
          bars(depths),
          make('p', { className: 'small', textContent: '建物の形だけから選んだ場所で、市が指定した避難場所の案内ではありません。' }),
        ),
      );
    },
    showHospital({ name, entrance, others }) {
      open(
        make('div', { className: 'seal amber', textContent: '災害時救急病院' }),
        make('h2', { textContent: name }),
        text('黄色い「診療中」の旗が目印。旗が無ければ、診療していないかもしれません。', 'strong'),
        make('ul', { className: 'allowed' }, ...['軽いけが：近くの診療所', 'すり傷：自分たちで手当て', '命にかかわるけが：災害拠点病院'].map((line) => make('li', { className: 'no', textContent: line }))),
        more(
          text('災害のとき、被害を免れていれば、おもに入院が要るけがの人を受け入れる病院です。災害拠点病院は、この地図の中にはありません。診療所も、「診療中」の旗がある所へ行きます。'),
          ...(entrance ? [text(entrance)] : []),
          ...(others.length ? [text(`ほかの災害時救急病院：${others.map((other) => `${other.name}（${compassOf(other.way)}へ、まっすぐ約 ${farOf(other.meters)}${other.isOutside ? '。地図の外' : ''}）`).join('、')}`)] : []),
          make('p', { className: 'small' }, `あくまで参考です。${walk.hospital.date}時点の`, link({ text: walk.hospital.name, url: walk.hospital.page }), 'から。いまの受け入れは、災害のときの市の案内で確かめてください。'),
        ),
      );
    },
    // 公園のトイレ（市の一覧に無いもの）は proof が付き、車いす対応のほかは分からない
    showToilet({ name, where, wheelchair, ostomate, baby, proof }) {
      const isPark = Boolean(proof);
      open(
        make('div', { className: 'seal violet', textContent: 'トイレ' }),
        make('h2', { textContent: name }),
        make('ul', { className: 'allowed' }, ...[['車いす', wheelchair], ['オストメイト', ostomate], ['おむつ替えなど', baby]].filter(([, ok]) => ok !== undefined).map(([label, ok]) => make('li', { className: ok ? 'ok' : 'no', textContent: `${label}：${ok ? 'あり' : 'なし'}` }))),
        text('地震や断水のあとは、使えないことがあります。', 'strong'),
        more(
          text(`場所：${where}`),
          text('携帯トイレを持っておくと安心です。'),
          isPark
            ? make('p', { className: 'small' }, `市の一覧に無いトイレで、場所は `, link(OSM), ` から。車いす対応は `, link(proof), 'でも確かめました。ほかの設備や、いま使えるかは分かりません。')
            : make('p', { className: 'small' }, link({ text: walk.toilet.name, url: walk.toilet.page }), 'から。開いている時間や、いま使えるかは載っていません。'),
        ),
      );
    },
    // 範囲の外の避難先へ向かって、範囲の端まで来たとき。way は建物の方角（0 は北、左回りが正のラジアン）
    showOutside({ name, hours, meters, minutes, way }) {
      open(
        make('div', { className: 'seal green', textContent: '地図の端' }),
        make('h2', { textContent: `${name}は、この先です` }),
        text(`ここから${compassOf(way)}の方へ、道のりで約 ${farOf(meters)}。ゆっくり歩いて約 ${Math.max(1, Math.round(minutes))} 分です。`, 'strong'),
        ...(hours ? [text(`受け入れの時間：${hours}`)] : []),
        text('この先は地図の外なので、歩けません。'),
        more(make('p', {}, 'この先の水の深さや、道の広さは分かりません。道のりは、道路の中心線で測った目安です。時間内でも開けない場合があります。', ...(hours ? [link({ text: '市の一覧', url: walk.tsunami_page }), 'で確かめてください。'] : []))),
      );
    },
    showShelter({ name, building, depths, allowed, walked }) {
      const deepest = Math.max(...depths.map(({ depth }) => depth));
      open(
        make('div', { className: 'seal green', textContent: building ? '津波避難施設' : '避難場所' }),
        make('h2', { textContent: name }),
        ...(walked ? [text(`ここまでの道のりは ${farOf(walked.meters)}。ふつうに歩くと約 ${Math.max(1, Math.round(walked.minutes))} 分です。`, 'strong')] : []),
        make('ul', { className: 'allowed' }, ...allowed.map(({ name: hazard, ok }) => make('li', { className: ok ? 'ok' : 'no', textContent: `${hazard}：${ok ? '指定あり' : '指定なし'}` }))),
        ...(building ? [
          text(`受け入れの時間：${building.hours}${building.isOpen ? '（いまは時間内です）' : ''}`),
          ...(building.isOpen ? [] : [text(`${DAYS[building.dayKind]}の ${building.hour} 時は、受け入れの時間外です。ほかの避難先へ。`, 'strong')]),
        ] : []),
        ...(deepest >= 0.05 ? [text('前の道にも水が来る想定です。水が来る前に、上の階へ。', 'strong')] : []),
        more(
        text('建物の前のあたりの、水の想定の深さ：'),
        bars(depths),
        building
          ? make('p', { className: 'small' }, '市と協定を結んだ、津波から逃げるための建物です。時間内でも開けない場合があります。旗は建物の近くの道にあり、入口の位置ではありません。', link({ text: '市の一覧', url: walk.tsunami_page }), 'で確かめてください。')
          : text('指定の情報は、最新でない場合があります。', 'small'),
        ),
      );
    },
  };
}
