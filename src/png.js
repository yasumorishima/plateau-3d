// PNG の画素の値を、そのまま取り出す（8 bit の RGB / RGBA・インターレースなしだけ）。
// canvas の getImageData は使わない。Brave などは追跡を防ぐために値を少し変えて返すので、
// 色に高さを入れた標高タイルでは、地面が針や穴だらけになる。
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

async function inflate(chunks) {
  const stream = new Blob(chunks).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function paeth(a, b, c) {
  const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

// 戻り値の data は、1 画素あたり channels 個の値が左上から並ぶ
export async function decodePng(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (SIGNATURE.some((v, i) => bytes[i] !== v)) throw new Error('PNG ではありません');

  let width, height, channels;
  const chunks = [];
  for (let offset = 8; offset < bytes.length;) {
    const size = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const body = offset + 8;
    if (type === 'IHDR') {
      width = view.getUint32(body);
      height = view.getUint32(body + 4);
      const [depth, color, , , interlace] = bytes.subarray(body + 8, body + 13);
      channels = { 2: 3, 6: 4 }[color];
      if (depth !== 8 || !channels || interlace) throw new Error(`読めない形式の PNG です（${depth} bit、種類 ${color}）`);
    } else if (type === 'IDAT') {
      chunks.push(bytes.subarray(body, body + size));
    } else if (type === 'IEND') {
      break;
    }
    offset = body + size + 4; // 4 は CRC
  }

  const raw = await inflate(chunks);
  const stride = width * channels;
  const data = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const source = y * (stride + 1) + 1;
    const row = y * stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? data[row + i - channels] : 0;
      const up = y ? data[row + i - stride] : 0;
      const corner = y && i >= channels ? data[row + i - stride - channels] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) guess = paeth(left, up, corner);
      data[row + i] = raw[source + i] + guess;
    }
  }
  return { width, height, channels, data };
}
