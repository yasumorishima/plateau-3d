// 長い辺が limit に収まる大きさ。縮めなくてよければ null
export function fitSize({ width, height }, limit) {
  const scale = limit / Math.max(width, height);
  return scale < 1 ? { resizeWidth: Math.round(width * scale), resizeHeight: Math.round(height * scale) } : null;
}
