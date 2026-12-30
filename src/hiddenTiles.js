// 手前の建物に隠れて見えないタイルを受け取らない。
// 決まった視点と飛行の道すじから見えないタイルは、scripts/find-hidden.mjs で前もって調べてある
// （areas/<街>/hidden/<場所>.json。視点ごとに 1 桁、最後の 1 桁は飛行の、2 進数の印）。
// 自分で動かして見て回るときは、どのタイルも省かない
export const tileKey = (tile) => tile.content?.uri?.replace(/^.*\/(?=data\/)|^\.\//, '');

export class HiddenTilesPlugin {
  // marks は、タイルの名前 → 印。current() は、今の視点の印（自分で動かした後は 0）
  constructor(marks, current) {
    this.name = 'HIDDEN_TILES_PLUGIN';
    this.marks = marks;
    this.current = current;
    this.known = new WeakMap();
  }

  // 細かいタイルが全部隠れていれば、そのまとめ役の粗いタイルも隠れている
  markOf(tile) {
    let mark = this.known.get(tile);
    if (mark === undefined) {
      mark = this.marks[tileKey(tile)] ?? 0;
      if (tile.children?.length) mark |= tile.children.reduce((all, child) => all & this.markOf(child), ~0);
      this.known.set(tile, mark);
    }
    return mark;
  }

  // 隠れているタイルは、視界の外と答える（視界の外のタイルは読まれない）。false は「このタイルには口を出さない」
  calculateTileViewError(tile, result) {
    const current = this.current();
    if (!current || (this.markOf(tile) & current) !== current) return false;
    result.inView = false;
    return true;
  }
}
