// 模型の形（球場など）が、2 つの点の間をさえぎるか。カメラが壁の向こうに入って、主人公が隠れないようにするため
const SIZE = 8; // m。三角形を仕分けるマス

// meshes の三角形を集める。isWall(mesh, 点の番号) が false の面（座席など）は数えない
export function createSight(meshes, isWall) {
  const cells = new Map();
  for (const mesh of meshes) {
    const { array } = mesh.geometry.attributes.position, index = mesh.geometry.index?.array, count = index?.length ?? array.length / 3;
    for (let i = 0; i < count; i += 3) {
      const points = [0, 1, 2].map((k) => index ? index[i + k] : i + k);
      if (!isWall(mesh, points[0])) continue;
      const corners = points.flatMap((p) => [array[p * 3], array[p * 3 + 1], array[p * 3 + 2]]);
      const range = (k) => { const v = [corners[k], corners[k + 3], corners[k + 6]]; return [Math.floor(Math.min(...v) / SIZE), Math.floor(Math.max(...v) / SIZE)]; };
      const [west, east] = range(0), [north, south] = range(2);
      for (let z = north; z <= south; z++) {
        for (let x = west; x <= east; x++) {
          const key = `${x}/${z}`;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(...corners);
        }
      }
    }
  }
  // from から to までのうち、さえぎられずに見える所までの割合（0〜1）
  return (from, to) => {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    let nearest = 1;
    for (let z = Math.floor(Math.min(from.z, to.z) / SIZE); z <= Math.floor(Math.max(from.z, to.z) / SIZE); z++) {
      for (let x = Math.floor(Math.min(from.x, to.x) / SIZE); x <= Math.floor(Math.max(from.x, to.x) / SIZE); x++) {
        const list = cells.get(`${x}/${z}`) ?? [];
        for (let i = 0; i < list.length; i += 9) {
          const ax = list[i + 3] - list[i], ay = list[i + 4] - list[i + 1], az = list[i + 5] - list[i + 2];
          const bx = list[i + 6] - list[i], by = list[i + 7] - list[i + 1], bz = list[i + 8] - list[i + 2];
          const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, size = ax * px + ay * py + az * pz;
          if (Math.abs(size) < 1e-9) continue;
          const sx = from.x - list[i], sy = from.y - list[i + 1], sz = from.z - list[i + 2], u = (sx * px + sy * py + sz * pz) / size;
          if (u < 0 || u > 1) continue;
          const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = (dx * qx + dy * qy + dz * qz) / size;
          if (v < 0 || u + v > 1) continue;
          const t = (bx * qx + by * qy + bz * qz) / size;
          if (t > 0 && t < nearest) nearest = t;
        }
      }
    }
    return nearest;
  };
}
