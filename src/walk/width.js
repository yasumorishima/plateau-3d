// 道の幅の区分（歩道もふくむ）。land.png の B の番号。scripts/bake-walk.mjs が PLATEAU の道路の形から測る
// clog は、地震のあとのふさがりやすさ。内閣府（2013）の式で「建物被災率」に掛ける係数で、13 m 以上は式の対象になっていない
export const WIDTHS = [
  { name: '道から離れた所', clog: 0 },
  { name: '3 m 未満', below: 3, clog: 1.28 },
  { name: '3～5.5 m', below: 5.5, clog: 0.604 },
  { name: '5.5～13 m', below: 13, clog: 0.194 },
  { name: '13 m 以上', below: Infinity, clog: 0 },
];
export const NEAR_WALL = 16; // 建物の高さの半分より近い所（落ちてくる物に注意する所）には、これを足す
export const OVER_WATER = 32; // 川や海の上を渡る道には、これを足す
export const isNarrow = (width) => width > 0 && width < 4; // 13 m 未満
