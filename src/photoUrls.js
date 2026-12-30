// タイルから分けた写真（blob: の URL）の片付け。読み終わる前にタイルが要らなくなったものを覚えておき、読み込みの失敗と見分ける
const waiting = new Set(); // まだ読み終わっていないもの
const dropped = new Set(); // 読み終わる前に、要らなくなって片付けたもの

export const keepPhotos = (urls) => urls.forEach((url) => waiting.add(url));

// タイルが要らなくなった。読み終わったものは、もう片付いている
export function dropPhotos(urls) {
  for (const url of urls) {
    if (!waiting.delete(url)) continue;
    dropped.add(url);
    URL.revokeObjectURL(url);
  }
}

// 読むのが終わった（失敗もふくむ）。途中で要らなくなっていたら true
export function finishPhoto(url) {
  waiting.delete(url);
  URL.revokeObjectURL(url);
  return dropped.delete(url);
}
