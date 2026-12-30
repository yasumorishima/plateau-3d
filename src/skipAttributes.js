// 建物のタイル（b3dm）には、画面で使わない属性の表（住所・用途など）が入っている。通信量を減らすため、
// 先頭だけを受け取って表の場所を調べ、続きは表を飛ばして受け取る
const HEADER = 28; // バイト。b3dm の見出しの大きさ
export const HEAD = 1024; // 最初に受け取る量。見出しと、その後ろの小さい表（位置の基準など）が入る

let usable = true; // 一部だけの受け取りができないブラウザや配信元では、ふつうに受け取る

export async function fetchPart(url, options, range) {
  const response = await fetch(url, { ...options, headers: { ...options.headers, Range: `bytes=${range}` } });
  if (response.status !== 206) throw new Error(`一部だけを受け取れない（${response.status}）`);
  return new Uint8Array(await response.arrayBuffer());
}

// 先頭を読んで、全体の大きさ（total）・残す所の大きさ（kept）・その後ろの属性の表の大きさ（skipped）を返す
export function readHeader(head) {
  // 見出し：印・版・全体の大きさ・小さい表の大きさ 2 つ・属性の表の大きさ 2 つ
  const header = new DataView(head.buffer, 0, HEADER);
  const size = (i) => header.getUint32(i * 4, true);
  const kept = HEADER + size(3) + size(4);
  if (kept > HEAD) throw new Error('見出しの後ろの表が大きい');
  return { header, total: size(2), kept, skipped: size(5) + size(6) };
}

async function fetchWithoutAttributes(url, options) {
  const head = await fetchPart(url, options, `0-${HEAD - 1}`);
  const { header, kept, skipped } = readHeader(head);
  const model = await fetchPart(url, options, `${kept + skipped}-`);
  header.setUint32(8, kept + model.length, true);
  header.setUint32(20, 0, true);
  header.setUint32(24, 0, true);
  return new Response(new Blob([head.subarray(0, kept), model]));
}

export async function fetchTile(url, options) {
  if (usable && /\.b3dm($|\?)/.test(url)) {
    try {
      return await fetchWithoutAttributes(url, options);
    } catch (error) {
      if (options.signal?.aborted) throw error;
      usable = false;
      console.info(error);
    }
  }
  return fetch(url, options);
}

export class SkipAttributesPlugin {
  name = 'SKIP_ATTRIBUTES_PLUGIN';

  fetchData(url, options) {
    return fetchTile(url, options);
  }
}
