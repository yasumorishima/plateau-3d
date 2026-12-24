// ?measure：速さとメモリを測って画面に出す。scripts/verify.mjs も同じ値を読む。
const WINDOW = 10_000; // ms。コマ数を数える長さ
const SETTLED = 2000; // ms。これだけ続けて読み込みが無ければ、最初の読み込みは終わり

export function createMeasure(element) {
  const values = { loadSeconds: null, fps: null, slowestMs: null, memoryGB: null };
  let idleSince = null;
  let times = [];
  let shown = 0;

  // 毎コマ呼ぶ。now はページを開いてからの ms
  return (now, { loading, flying, memoryBytes }) => {
    if (loading) idleSince = null;
    else idleSince ??= now;
    if (values.loadSeconds === null && idleSince !== null && now - idleSince >= SETTLED) {
      values.loadSeconds = +(idleSince / 1000).toFixed(1);
    }

    // 飛んでいる間の直近 10 秒。止まったら最後の値を残す
    if (!flying) {
      times = [];
    } else {
      times.push(now);
      while (now - times[0] > WINDOW) times.shift();
      const span = now - times[0];
      if (span > WINDOW * 0.9) {
        values.fps = +((times.length - 1) / span * 1000).toFixed(1);
        values.slowestMs = Math.round(times.reduce((max, t, i) => (i ? Math.max(max, t - times[i - 1]) : 0), 0));
      }
    }
    values.memoryGB = +(memoryBytes / 1e9).toFixed(2);

    if (now - shown < 500) return;
    shown = now;
    const { loadSeconds, fps, slowestMs, memoryGB } = values;
    element.dataset.values = JSON.stringify(values);
    element.textContent = [
      `読み込み ${loadSeconds ?? '…'} 秒`,
      `飛行 ${fps ?? '…'} コマ/秒（いちばん遅いコマ ${slowestMs ?? '…'} ms）`,
      `建物のメモリ ${memoryGB} GB`,
    ].join('、');
  };
}
