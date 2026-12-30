// 画面の文字とボタン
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
const DRINK = 3; // L。1 人が 1 日に要る飲み水の目安
const SUPPLIES = {
  災害用地下給水タンク: '災害のあと、およそ 3 日間使えます。地域の人が仮設の蛇口を付けて配ります。',
  緊急給水栓: '4 日目ごろから、断水の様子を見て水道局が順に蛇口を付けます。',
  耐震給水栓: '地震に強い管につながった、屋外の水飲み場です。',
  配水池: '断水の様子を見て、水道局の職員が配ります。',
};

export function createPanel(walk) {
  document.title = walk.title;
  $('name').textContent = walk.name;
  const link = ({ text, url }) => make('a', { textContent: text, href: url, target: '_blank', rel: 'noopener' });
  const GSI = 'https://maps.gsi.go.jp/development/ichiran.html';
  const API = 'https://www.jartic-open-traffic.org/';
  $('credit').append(
    '出典：', link(walk.credit), '、', link({ text: '地理院タイル', url: GSI }),
    ...(walk.supply ? ['、', link({ text: walk.city_name, url: walk.supply.page })] : []),
    ...(walk.traffic ? ['、', link({ text: '交通量 API（国土交通省）', url: API })] : []),
    'を加工して作成',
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
  const about = () => open(
    make('h2', { textContent: 'この画面について' }),
    make('h3', { textContent: '水の深さ' }),
    text('国や県が想定した最大の深さを、3D都市モデルの浸水想定区域データから出しています。必ずこうなる、または水の来ない所なら安全だ、という意味ではありません。水が上がる速さは、見せるための演出です。'),
    make('p', {}, '避難のときは、', link(walk.official), 'で確かめてください。'),
    make('h3', { textContent: '避難場所と道のり' }),
    text(`国土地理院の指定緊急避難場所データと、市の津波避難施設の一覧（${walk.tsunami_date}現在）です。津波避難施設は、選んだ時刻に受け入れている所だけを案内します。位置を確かめられなかった施設は載せていません。最新でない場合や、載っていない場所があります。地面の黄色い矢印は、歩道を優先して計算した道すじです。信号や横断歩道の位置、工事・通行止め、物でふさがることは考えていません。「水の浅い道」は、想定で最大の深さのときに、深い所をなるべく避けた道です。浅い所でも、流れやふたの外れた穴で危ないことがあり、安全な道という意味ではありません。国や市が決めた避難経路でもありません。歩く時間は 1 分 80 m で計算した目安です。カモメは、見て回りやすいように、人より速く走ります。`),
    ...(walk.traffic ? [make('h3', { textContent: '車の数' }), text(`${walk.traffic.place}の計測点の、1 時間ごとの台数の平均に合わせて増減します（画面の 1 台が約 40 台）。計測点はこの範囲の外にあり、渋滞や、この道の台数を表すものではありません。`)] : []),
    make('h3', { textContent: '街の形と飾り' }),
    text('建物・道・標識・信号・街路樹の位置と大きさは 3D都市モデル、建物の写真も 3D都市モデルのものです（撮った時のもので、今とは違うことがあります）。データの無い所の木は航空写真の緑から置いたもの、写真が粗い壁の窓、細かいデータの無い道の歩道と中央の線、路面のざらつき、葉の形、車、空の雲は、計算で付けた飾りです。道の外の地面は航空写真です。信号は点けていません。国や市が作ったものではありません。'),
    make('p', { className: 'small' }, '出典：', link(walk.credit), '、', link({ text: '地理院タイル（全国最新写真・標高タイル・道路中心線・指定緊急避難場所）', url: GSI }), ...(walk.supply ? ['、', link({ text: `${walk.supply.name}（CC BY 4.0）`, url: walk.supply.page }), '、', link({ text: '市の津波避難施設一覧', url: walk.tsunami_page })] : []), ...(walk.traffic ? ['、', link({ text: '「交通量 API（国土交通省）機能による交通量（参考値）」（データ提供：日本道路交通情報センター）', url: API })] : []), 'を加工して作成'),
  );
  $('about').addEventListener('click', about);
  const text = (value, className = '') => make('p', { textContent: value, className });

  const waterButtons = [{ name: 'なし' }, ...walk.water].map(({ name }, i) => make('button', { type: 'button', textContent: name, onclick: () => handlers.setWater(i - 1) }));
  $('waters').append(...waterButtons);
  const routeButtons = Object.fromEntries([['near', '近い道'], ['shallow', '水の浅い道']].map(([mode, name]) => {
    const facts = make('small');
    const button = make('button', { type: 'button', onclick: () => handlers.setRouteMode(mode) }, make('b', { textContent: name }), facts);
    $('routes-buttons').append(button);
    return [mode, { button, facts }];
  }));
  const pages = ['goal', 'water', 'hour'];
  const openPage = (chosen) => pages.forEach((id) => {
    $(`tab-${id}`).setAttribute('aria-selected', id === chosen);
    $(`page-${id}`).hidden = id !== chosen;
  });
  pages.forEach((id) => $(`tab-${id}`).addEventListener('click', () => openPage(id)));
  openPage('goal');
  const goalButtons = { stamp: $('goal-stamp'), shelter: $('goal-shelter'), supply: $('goal-supply') };
  goalButtons.supply.hidden = !walk.supply;
  Object.entries(goalButtons).forEach(([kind, button]) => button.addEventListener('click', () => handlers.setGoal(kind)));
  $('bird').addEventListener('click', () => {
    const bird = $('bird').getAttribute('aria-pressed') !== 'true';
    $('bird').setAttribute('aria-pressed', bird);
    handlers.setBird(bird);
  });
  const dayButtons = { weekday: $('weekday'), weekend: $('weekend') };
  $('hour').addEventListener('input', () => handlers.setHour(Number($('hour').value), dayKind));
  let dayKind = 'weekday';
  Object.entries(dayButtons).forEach(([kind, button]) => button.addEventListener('click', () => handlers.setHour(Number($('hour').value), kind)));
  $('start').addEventListener('click', () => { $('intro').hidden = true; $('hud').inert = false; });

  const set = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
  return {
    connect(next) { handlers = next; },
    // 上と下の枠に隠れない所の中心（画面の座標）
    freeCenter() {
      const bottom = $('bottom').getBoundingClientRect(), head = $('head').getBoundingClientRect();
      return bottom.top < innerHeight * 0.25
        ? { x: bottom.left / 2, y: innerHeight * 0.55 }
        : { x: innerWidth / 2, y: head.bottom + (bottom.top - head.bottom) * 0.62 };
    },
    isOpen: () => card.open || !$('intro').hidden,
    loading: (count) => set('start', count ? `街を組み立てています（残り ${count}）` : '街を組み立てています'),
    ready() { $('start').disabled = false; set('start', '歩きはじめる'); },
    fail(message) { set('start', message); $('start').disabled = true; },
    markWater: (index) => waterButtons.forEach((button, i) => button.setAttribute('aria-pressed', i - 1 === index)),
    markGoal: (kind) => Object.entries(goalButtons).forEach(([id, button]) => button.setAttribute('aria-pressed', id === kind)),
    setStamps: (count, total) => set('stamp-count', `${count}/${total}`),
    setDepth(value) {
      $('depth').hidden = !value;
      if (!value) return;
      set('depth-value', value.depth ? metersOf(value.depth) : '0 m');
      set('depth-words', value.words);
      $('depth-level').style.height = `${Math.min(value.depth / 1.65, 1) * 100}%`;
    },
    setGoal(goal, kind) {
      set('goal-name', goal ? goal.name : kind === 'stamp' ? 'スタンプがそろいました！' : 'この範囲に、いま案内できる場所がありません');
      set('goal-far', goal ? `${goal.isRoute ? '道のり' : 'まっすぐ'} ${farOf(goal.distance)}・歩いて約 ${Math.max(1, Math.round(goal.minutes))} 分${goal.deepest === undefined ? '' : `・途中の水 最大 ${metersOf(goal.deepest)}`}` : '');
      $('goal-arrow').hidden = !goal;
      if (goal) $('goal-arrow').style.transform = `rotate(${goal.angle}rad)`;
    },
    // 近い道と水の浅い道の見くらべ。差が小さいときは、そう伝える
    setRoutes(paths, chosen) {
      $('routes').hidden = !paths;
      if (!paths) return;
      for (const [mode, { button, facts }] of Object.entries(routeButtons)) {
        const { meters, deep } = paths[mode];
        button.setAttribute('aria-pressed', mode === chosen);
        const value = `${farOf(meters)}・深い水 ${deep < 1 ? 'なし' : farOf(deep)}`;
        if (facts.textContent !== value) facts.textContent = value;
      }
      const { near, shallow } = paths;
      const isBetter = near.deep - shallow.deep >= 20 || near.deepest - shallow.deepest >= 0.2;
      set('routes-note', isBetter ? '深い水＝0.5 m 以上の所を歩く長さ。浅い道でも安全とは限りません。' : 'ここからは、回り道をしても水の深さはほとんど変わりません。水が来る前に動くのが大切です。');
    },
    setNotice(value) { set('notice', value); },
    setHour(hour, kind, traffic) {
      dayKind = kind;
      $('hour').value = hour;
      $('hour').setAttribute('aria-valuetext', `${hour} 時`);
      set('hour-label', `${hour} 時`);
      Object.entries(dayButtons).forEach(([id, button]) => button.setAttribute('aria-pressed', id === kind));
      const date = (value) => `${Number(value.slice(4, 6))}/${Number(value.slice(6))}`;
      set('traffic', traffic ? `車の数の目安：${walk.traffic.place} ${traffic.vehicles.toLocaleString()} 台/時（${DAYS[kind]}の平均、${date(traffic.from)}～${date(traffic.to)}）` : '');
    },
    showStamp({ name, depths, isNew, count, total }) {
      open(
        make('div', { className: 'seal', textContent: isNew ? 'スタンプ！' : '来ました' }),
        make('h2', { textContent: name }),
        text('ここに水が来る想定の深さを、3 つで見くらべます。'),
        bars(depths),
        text(count === total ? `${total} か所すべて集まりました。おつかれさまでした！` : `あと ${total - count} か所です。`, 'strong'),
      );
    },
    showSupply({ name, equipment, depths }) {
      open(
        make('div', { className: 'seal blue', textContent: '災害時給水所' }),
        make('h2', { textContent: name }),
        ...equipment.flatMap(({ type, cubic }) => [
          make('h3', { textContent: type }),
          text(`${SUPPLIES[type] ?? ''}${cubic ? `水の量は ${cubic.toLocaleString()} m³。1 人 1 日 ${DRINK} L として、約 ${(Math.floor(cubic * 1000 / DRINK / 3 / 100) * 100).toLocaleString()} 人の 3 日分です。` : ''}`),
        ]),
        text('容器は、自分で持って行きます。', 'strong'),
        text('このあたりの、水の想定の深さ：'),
        bars(depths),
        make('p', { className: 'small' }, link({ text: walk.supply.name, url: walk.supply.page }), 'の一覧から。いつ開くかは、災害のときの市の案内で確かめてください。'),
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
          text(`受け入れの時間：${building.hours}`, 'strong'),
          text(building.isOpen ? `いま選んでいる${DAYS[building.dayKind]}の ${building.hour} 時は、受け入れの時間内です。` : `いま選んでいる${DAYS[building.dayKind]}の ${building.hour} 時は、受け入れの時間外です。ほかの避難先へ。`),
        ] : []),
        text('建物の前のあたりの、水の想定の深さ：'),
        bars(depths),
        ...(deepest >= 0.05 ? [text('建物の前にも水が来る想定です。水が来る前に着いて、上の階へ上がるのが大切です。')] : []),
        building
          ? make('p', { className: 'small' }, '市と協定を結んだ、津波から逃げるための建物です。時間内でも開けない場合があります。旗は建物の近くの道にあり、入口の位置ではありません。', link({ text: '市の一覧', url: walk.tsunami_page }), 'で確かめてください。')
          : text('指定の情報は、最新でない場合があります。', 'small'),
      );
    },
  };
}
