// 階段の線（scripts/bake-steps.mjs が作る steps.json）を、1 m のマスの表にする。STEPS は階段の上、BESIDE はそのまわり 1 m、
// CURB は 5 cm 以上の縁石のある所（scripts/bake-curbs.mjs が作る curbs.json。細かい道路のデータがある道だけ）
export const STEPS = 1, BESIDE = 2, CURB = 3;
export function createSteps({ left, top, width, height }, steps, curbs = []) {
  const cells = new Uint8Array(width * height);
  for (const { wide, line } of steps) {
    const half = Math.max(wide, 3) / 2; // m。1 m のマスですき間ができないよう、3 m より細くはしない
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i], length = Math.hypot(bx - ax, bz - az);
      if (!length) continue;
      const dx = (bx - ax) / length, dz = (bz - az) / length;
      for (let along = 0; along <= length; along += 0.5) for (let side = -half; side <= half; side += 0.5) {
        const column = Math.floor(ax + dx * along - dz * side - left), row = Math.floor(az + dz * along + dx * side - top);
        if (column >= 0 && row >= 0 && column < width && row < height) cells[row * width + column] = STEPS;
      }
    }
  }
  // 道すじを少しまっすぐに直しても階段の角をかすめないよう、まわりも避ける
  const inside = cells.slice();
  for (let i = width + 1; i < cells.length - width - 1; i++) {
    if (!inside[i] && [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1].some((step) => inside[i + step])) cells[i] = BESIDE;
  }
  let at = 0;
  for (const gap of curbs) {
    at += gap;
    if (cells[at] !== STEPS) cells[at] = CURB;
  }
  return cells;
}

// 続いた坂の表（scripts/bake-slopes.mjs が作る slopes.json）。1 は坂
export function createSlopes({ width, height }, runs) {
  const cells = new Uint8Array(width * height);
  let at = 0;
  for (let i = 0; i < runs.length; i += 2) {
    at += runs[i];
    cells.fill(1, at, at += runs[i + 1]);
  }
  return cells;
}
