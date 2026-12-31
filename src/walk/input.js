// 操作。指では、画面のいちばん下の帯（isPad）に触れるとそこが十字キーになり、ほかの所をなぞると見回す。
// 街が指で隠れないよう、歩く指は下の帯だけに置いてもらう。
// キーボードは矢印か WASD で歩き、Shift で走る。マウスはドラッグで見回し、ホイールで近づく・離れる
const TAP = 8; // px。指やマウスが、これだけ動くまでに離れたら、軽くさわったとみなす
const TAP_TIME = 500; // ms
const REACH = 40; // px。指をこれだけ動かすと、いちばん速く走る

export function createInput(stage, stick, { isPad, onTouch, onTap }) {
  const keys = new Set();
  const move = { x: 0, y: 0 }; // 右・前が正。長さは 0〜1
  const look = { x: 0, y: 0, zoom: 0 }; // 前に読んでから動いた量（px）
  const held = new Map(); // 指 → { kind, x, y }
  const knob = stick.firstElementChild;

  const drop = ({ pointerId }) => {
    if (held.get(pointerId)?.kind === 'move') { move.x = move.y = 0; stick.hidden = true; }
    held.delete(pointerId);
  };
  stage.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button, a')) return;
    const box = stage.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    const walking = [...held.values()].some(({ kind }) => kind === 'move');
    if (event.pointerType === 'touch') onTouch();
    const kind = event.pointerType !== 'mouse' && !walking && isPad(event.clientX, event.clientY) ? 'move' : 'look';
    held.set(event.pointerId, { kind, x: event.clientX, y: event.clientY, at: { x, y, time: event.timeStamp, alone: !held.size, moved: 0 } });
    try { stage.setPointerCapture(event.pointerId); } catch { /* もう離れている */ }
    if (kind === 'move') {
      Object.assign(stick.style, { left: `${x}px`, top: `${y}px` });
      knob.style.transform = '';
      stick.hidden = false;
    }
  });
  stage.addEventListener('pointermove', (event) => {
    const hold = held.get(event.pointerId);
    if (!hold) return;
    const dx = event.clientX - hold.x, dy = event.clientY - hold.y;
    if (hold.kind === 'look') {
      hold.at.moved += Math.hypot(dx, dy);
      look.x += dx;
      look.y += dy;
      Object.assign(hold, { x: event.clientX, y: event.clientY });
      return;
    }
    const scale = Math.min(1, REACH / (Math.hypot(dx, dy) || 1));
    move.x = dx * scale / REACH;
    move.y = -dy * scale / REACH;
    knob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
  });
  stage.addEventListener('pointerup', (event) => {
    const { kind, at } = held.get(event.pointerId) ?? {};
    if (kind === 'look' && at.alone && at.moved < TAP && event.timeStamp - at.time < TAP_TIME) onTap(at.x, at.y);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, drop);
  stage.addEventListener('wheel', (event) => { event.preventDefault(); look.zoom += event.deltaY; }, { passive: false });

  const CODES = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ShiftLeft: 'run', ShiftRight: 'run' };
  addEventListener('keydown', (event) => {
    if (event.target.closest?.('input, [role=dialog]') || !CODES[event.code]) return;
    keys.add(CODES[event.code]);
    if (event.code.startsWith('Arrow')) event.preventDefault();
  });
  addEventListener('keyup', ({ code }) => keys.delete(CODES[code]));
  addEventListener('blur', () => { keys.clear(); move.x = move.y = 0; stick.hidden = true; held.clear(); });

  return {
    move() {
      const x = keys.has('right') - keys.has('left'), y = keys.has('up') - keys.has('down');
      if (!x && !y) return move;
      const pace = (keys.has('run') ? 1 : 0.6) / Math.hypot(x, y);
      return { x: x * pace, y: y * pace };
    },
    takeLook() {
      const taken = { ...look };
      look.x = look.y = look.zoom = 0;
      return taken;
    },
  };
}
