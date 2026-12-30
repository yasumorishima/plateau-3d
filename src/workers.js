// 重い計算を、画面とは別のスレッドで行う。使えないブラウザでは ready() が false のままなので、呼ぶ側が画面と同じスレッドで行う。
// 別のスレッドの側は、準備ができたら { ready: true } を、終わったら { id, result } か { id, error } を送る
export function createWorkers(count, create) {
  const waiting = new Map(); // 番号 → 結果の渡し先
  const workers = []; // 準備ができたもの
  let lastId = 0;

  try {
    for (let i = 0; i < count; i++) {
      const worker = create();
      const entry = { worker, busy: 0 };
      worker.onmessage = ({ data }) => {
        if (data.ready) {
          workers.push(entry);
          return;
        }
        const { resolve, reject } = waiting.get(data.id);
        waiting.delete(data.id);
        entry.busy--;
        if (data.error) reject(new Error(data.error));
        else resolve(data.result);
      };
    }
  } catch (error) {
    console.warn(error);
  }

  return {
    ready: () => workers.length > 0,
    // いちばん空いているスレッドに頼む。transfer は、写さずに渡す配列など（渡した後は、こちらでは使えない）。
    // signal で中断すると { id, cancel: true } を送る。終わりか失敗の知らせは、中断した後も別のスレッドから届く
    ask(message, transfer = [], signal) {
      const entry = workers.reduce((a, b) => (b.busy < a.busy ? b : a));
      entry.busy++;
      return new Promise((resolve, reject) => {
        const id = ++lastId;
        waiting.set(id, { resolve, reject });
        entry.worker.postMessage({ id, ...message }, transfer);
        signal?.addEventListener('abort', () => entry.worker.postMessage({ id, cancel: true }), { once: true });
      });
    },
  };
}
