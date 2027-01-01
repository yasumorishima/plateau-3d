// 場所の一覧（地方ごと）。街の名前はここに書かない。
// 県と地方は、その場所で使うデータの番号（先頭の 2 桁が都道府県の番号）から決めるので、場所を足すときに書き足すものは無い。
const PREFECTURES = `北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県
茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県
新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県
三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県
鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県
福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県`.split(/\s+/);
// [地方の名前, その地方の最後の都道府県の番号]
const REGIONS = [['北海道・東北', 7], ['関東', 14], ['中部', 23], ['近畿', 30], ['中国・四国', 39], ['九州・沖縄', 47]];

const prefectureNumber = (scene) => Number(scene.dataset_ids[0].slice(0, 2));
export const prefectureOf = (scene) => PREFECTURES[prefectureNumber(scene) - 1] ?? '';

// 名前だけでは分からないことを足す。例：「浅草」→「東京都　浅草とスカイツリー」
export function describe(scene) {
  const detail = scene.title.split('・').slice(1).join('・');
  return [prefectureOf(scene), detail === scene.name ? '' : detail].filter(Boolean);
}

// places は { id: 場所の設定 }。urlOf(id) は、その場所を開く URL
// 戻り値の refresh() は、時間帯が変わったときなどに、行き先の URL を作り直す
// readingOf(文) は、その文のよみ（ひらがなでも探せるようにする）
export function createPlaces({ places, currentId, urlOf, readingOf }) {
  const $ = (id) => document.getElementById(id);
  const panel = $('places');
  const opener = $('change');
  const byPlace = Object.entries(places)
    .map(([id, scene]) => ({ id, scene, prefecture: prefectureNumber(scene) }))
    .sort((a, b) => a.prefecture - b.prefecture || b.scene.origin.lat - a.scene.origin.lat); // 同じ県の中は北から南へ

  const links = [];
  let first = 1;
  for (const [name, last] of REGIONS) {
    const inRegion = byPlace.filter(({ prefecture }) => prefecture >= first && prefecture <= last);
    first = last + 1;
    if (!inRegion.length) continue;
    const section = document.createElement('section');
    const heading = document.createElement('h2');
    heading.textContent = `${name}　${inRegion.length}か所`;
    const list = document.createElement('ul');
    for (const { id, scene } of inRegion) {
      const link = document.createElement('a');
      link.textContent = scene.name;
      link.title = scene.title;
      if (id === currentId) link.setAttribute('aria-current', 'page');
      link.dataset.id = id;
      const item = document.createElement('li');
      item.append(link);
      list.append(item);
      links.push({
        item, link, section,
        // 県と地方は頭からだけ比べる（「京都」で東京都を出さない）
        matches: (word) => `${scene.name} ${scene.title} ${readingOf(scene.title)} ${readingOf(scene.name)}`.toLowerCase().includes(word)
          || [prefectureOf(scene), name].some((area) => area.startsWith(word) || readingOf(area).startsWith(word)),
      });
    }
    section.append(heading, list);
    $('regions').append(section);
  }
  $('count').textContent = `${links.length}か所`;

  const search = $('search');
  function filter() {
    const wanted = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const { item, matches } of links) item.hidden = !wanted.every(matches);
    for (const section of new Set(links.map((l) => l.section))) section.hidden = !section.querySelector('li:not([hidden])');
    $('none').hidden = links.some(({ item }) => !item.hidden);
  }
  search.addEventListener('input', filter);

  // 狭い画面では、一覧は「場所を変える」で開く 1 枚の画面になる（広い画面では、いつも左に出ている）
  function setOpen(open) {
    if (open === panel.classList.contains('open')) return;
    panel.classList.toggle('open', open);
    $('main').inert = open;
    opener.setAttribute('aria-expanded', open);
    if (open) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      showCurrent();
      $('close').focus({ preventScroll: true });
    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
      search.value = '';
      filter();
      opener.focus();
    }
  }
  const showCurrent = () => panel.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  opener.addEventListener('click', () => setOpen(true));
  $('close').addEventListener('click', () => setOpen(false));
  panel.addEventListener('keydown', ({ key, isComposing }) => { if (key === 'Escape' && !isComposing) setOpen(false); });
  // 開いたまま画面が広くなったら（スマホを横にしたときなど）、下の操作をまた押せるようにする
  matchMedia('(min-width: 1000px) and (min-height: 561px)').addEventListener('change', ({ matches }) => { if (matches) setOpen(false); });

  const refresh = () => { for (const { link } of links) link.href = urlOf(link.dataset.id); };
  refresh();
  showCurrent();
  return { refresh };
}
