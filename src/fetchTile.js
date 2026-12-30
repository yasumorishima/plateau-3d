// 建物のタイル（b3dm・glb）から、要る所だけを受け取る。飛ばすのは次の 3 つ。
// - 画面で使わない属性の表（住所・用途など）
// - 面の向き。形のデータの 4 割を占めるが、三角形の 3 点の位置から計算できる（計算は mergeTile.js）
// - 遠くにしか見えない建物の写真（farPhotos.js が、かわりに小さい写真を渡したとき）
const B3DM_HEADER = 28; // バイト。b3dm の見出しの大きさ
const GLB_HEADER = 20; // glb の見出しと、その後ろの JSON の見出し
const HEAD = 1024; // b3dm で最初に受け取る量。見出しと、その後ろの小さい表（位置の基準など）が入る
const FIRST = 16384; // モデルの最初に受け取る量。たいてい JSON が全部入る
const WORTH = 8192; // バイト。飛ばして減るのがこれより小さい所は、つなげて受け取る

let usable = true; // 一部だけの受け取りができないブラウザや配信元では、ふつうに受け取る

export async function fetchPart(url, options, start, end) {
  const response = await fetch(url, { ...options, headers: { ...options.headers, Range: `bytes=${start}-${end - 1}` } });
  if (response.status !== 206) throw new Error(`一部だけを受け取れない（${response.status}）`);
  return { bytes: new Uint8Array(await response.arrayBuffer()), total: Number(response.headers.get('content-range')?.split('/')[1]) };
}

// ファイルの始めを読んで、作りを調べる。
// 戻り値：head（b3dm の、残す見出し。glb では空）、model（モデルの始まり）、total（全体の大きさ）、json、data（形と写真の始まり）、got（受け取った所）
export async function readLayout(url, options) {
  let head = new Uint8Array(), model = 0, total;
  if (/\.b3dm($|\?)/.test(url)) {
    const { bytes } = await fetchPart(url, options, 0, HEAD);
    // 見出し：印・版・全体の大きさ・小さい表の大きさ 2 つ・属性の表の大きさ 2 つ
    const header = new DataView(bytes.buffer);
    const size = (i) => header.getUint32(i * 4, true);
    const kept = B3DM_HEADER + size(3) + size(4);
    if (kept > HEAD) throw new Error('見出しの後ろの表が大きい');
    total = size(2);
    model = kept + size(5) + size(6);
    head = bytes.slice(0, kept);
  }
  const first = await fetchPart(url, options, model, model + FIRST);
  total ??= first.total; // ほかのサイトの見出しは、許可が無いと読めない（そのときは NaN）
  let { bytes } = first;
  const view = new DataView(bytes.buffer);
  if (!total) total = view.getUint32(8, true);
  const data = GLB_HEADER + view.getUint32(12, true) + 8;
  if (data > bytes.length) bytes = join([bytes, (await fetchPart(url, options, model + bytes.length, model + data)).bytes]);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(GLB_HEADER, data - 8)));
  return { head, model, total, json, data: model + data, got: { start: model, bytes } };
}

// 飛ばす所（ファイルの中の [始まり, 終わり]）を集める。面の向きを飛ばす部品には、印を付ける
function findSkips({ json, data }) {
  const skips = [];
  const at = (index) => {
    const { byteOffset = 0, byteLength } = json.bufferViews[index];
    return [data + byteOffset, data + byteOffset + byteLength];
  };

  // 属性の表：glb では、写真・形のどれにも使われていない所
  const used = new Set((json.images ?? []).map((image) => image.bufferView));
  for (const { bufferView, sparse } of json.accessors) {
    if (sparse) return [];
    used.add(bufferView);
  }
  const parts = json.meshes.flatMap((mesh) => mesh.primitives);
  for (const { extensions } of parts) used.add(extensions?.KHR_draco_mesh_compression?.bufferView);
  json.bufferViews.forEach((_, index) => { if (!used.has(index)) skips.push(at(index)); });
  if (json.extensions?.EXT_structural_metadata) {
    // 表が無くなるので、表を読む指定も外す
    delete json.extensions.EXT_structural_metadata;
    for (const { extensions } of parts) {
      delete extensions?.EXT_mesh_features;
      delete extensions?.EXT_structural_metadata;
    }
    json.extensionsUsed = json.extensionsUsed.filter((name) => !/^EXT_(mesh_features|structural_metadata)$/.test(name));
  }

  // 面の向き：三角形が点を共有していない部品では、点ごとの数字が圧縮されずに「位置・向き・ほか」の順で並ぶ。
  // その前後には、長さの分からない短いデータがある（合わせて rest バイト）。どちらにあってもよいように、内側だけを飛ばす
  for (const part of parts) {
    const draco = part.extensions?.KHR_draco_mesh_compression;
    if (!draco || draco.attributes.POSITION !== 0 || draco.attributes.NORMAL !== 1) continue;
    const { count } = json.accessors[part.attributes.POSITION];
    if (json.accessors[part.indices]?.count !== count) continue;
    const other = (part.attributes.TEXCOORD_0 !== undefined ? 8 : 0) + (part.attributes.COLOR_0 !== undefined ? 12 : 0);
    const [start, end] = at(draco.bufferView);
    const rest = end - start - count * (24 + other);
    if (rest < 0 || rest > count * 2) continue; // 数字が圧縮されている
    const skip = [start + count * 12 + rest, start + count * 24];
    if (skip[1] - skip[0] < WORTH) continue;
    skips.push(skip);
    part.extras = { ...part.extras, noNormals: true };
  }
  return skips;
}

// 要る所だけを受け取り、飛ばした所を 0 で埋めたファイルを作る。
// small は { photo, start, end }。start から end までの写真を、photo（小さい写真）に替える
async function fetchLean(url, options, small) {
  const layout = await readLayout(url, options);
  const { head, model, total, json, data, got } = layout;
  const skips = findSkips(layout).filter(([start, end]) => end - start >= WORTH);
  if (small) {
    if (small.model !== model || small.total !== total) throw new Error('配信元のファイルが変わった');
    skips.push([small.start, small.end]);
  }
  skips.sort((a, b) => a[0] - b[0]);

  // 残りを、続いている所ごとに同時に受け取る
  const known = Math.min(got.start + got.bytes.length, total);
  const pieces = [];
  const zeros = (start, end) => new Uint8Array(small?.start === start ? Math.ceil(small.photo.length / 8) * 8 : end - start);
  let at = data;
  for (const [start, end] of [...skips, [total, total]]) {
    if (start > at) {
      if (at < known) pieces.push(got.bytes.subarray(at - got.start, Math.min(known, start) - got.start));
      if (start > known) pieces.push(fetchPart(url, options, Math.max(at, known), start).then(({ bytes }) => bytes));
    }
    if (end > start) pieces.push(zeros(start, end));
    if (small?.start === start) pieces.at(-1).set(small.photo);
    at = end;
  }
  const body = await Promise.all(pieces);

  if (small) { // 写真が小さくなった分、後ろのデータの場所をずらす
    const place = small.start - data;
    const shift = Math.ceil(small.photo.length / 8) * 8 - (small.end - small.start);
    for (const view of json.bufferViews) {
      if ((view.byteOffset ?? 0) > place) view.byteOffset += shift;
    }
    json.bufferViews[json.images[0].bufferView].byteLength = small.photo.length;
    json.buffers[0].byteLength += shift;
  }
  return new Response(new Blob(pack(head, json, body)));
}

// b3dm の見出し・JSON・形と写真を、1 つのファイルの形に並べる
function pack(head, json, body) {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(0x20);
  padded.set(text);
  const dataSize = body.reduce((sum, { length }) => sum + length, 0);
  const modelSize = GLB_HEADER + padded.length + 8 + dataSize;
  const numbers = (...values) => new Uint8Array(Uint32Array.from(values).buffer);
  if (head.length) {
    const header = new DataView(head.buffer);
    [[8, head.length + modelSize], [20, 0], [24, 0]].forEach(([at, value]) => header.setUint32(at, value, true));
  }
  // glb の見出し：印（glTF）・版・大きさ、JSON の大きさ・印、形と写真の大きさ・印（BIN）
  return [head, numbers(0x46546c67, 2, modelSize, padded.length, 0x4e4f534a), padded, numbers(dataSize, 0x004e4942), ...body];
}

function join(parts) {
  const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

export async function fetchTile(url, options, small) {
  if (usable && /\.(b3dm|glb)($|\?)/.test(url)) {
    try {
      return await fetchLean(url, options, small);
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (small) return fetchTile(url, options);
      usable = false;
      console.info(error);
    }
  }
  return fetch(url, options);
}

export class FetchTilePlugin {
  name = 'FETCH_TILE_PLUGIN';

  fetchData(url, options) {
    return fetchTile(url, options);
  }
}
