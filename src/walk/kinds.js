// 地面の種類（<場所>-ground.png の B）。scripts/bake-walk.mjs と画面で同じものを使う
export const KIND = { water: 0, land: 1, street: 2, road: 3, sidewalk: 4, planting: 5, motorway: 6, rail: 7 }; // motorway：高速道路。人は入れない。rail：線路の高架の下で、道の通っていない所。柵の有無が分からないので、道すじは避ける
export const BLOCKED = 128; // 建物があって通れない所には、これを足す
