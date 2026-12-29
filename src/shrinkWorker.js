// 建物の写真を縮める。大きな写真では 1 枚に数十 ms かかり、画面と同じスレッドで行うと、飛んでいる間に引っかかる
self.onmessage = async ({ data: { id, image, options } }) => {
  try {
    const small = await createImageBitmap(image, options);
    image.close();
    self.postMessage({ id, small }, [small]);
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
self.postMessage({ ready: true });
