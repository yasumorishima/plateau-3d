// 建物の写真を広げて（圧縮を解いて）縮める。大きな写真では 1 枚に 0.1 秒以上かかり、
// 画面と同じスレッドで行うと、飛んでいる間に引っかかる
self.onmessage = async ({ data: { id, url, image, options } }) => {
  try {
    const source = image ?? await (await fetch(url)).blob();
    const result = await createImageBitmap(source, options);
    image?.close();
    self.postMessage({ id, result }, [result]);
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
self.postMessage({ ready: true });
