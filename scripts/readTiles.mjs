// 地図の表を作る道具（bake-walk.mjs・bake-model.mjs）で使う、通信と 3D Tiles の読み取り
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Matrix4, Vector3 } from 'three';

const root = new URL('../', import.meta.url);

export async function get(url, optional) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url);
      if (optional && res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.arrayBuffer();
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
    }
  }
}
export async function pool(items, count, job) {
  const rest = [...items];
  await Promise.all(Array.from({ length: count }, async () => { while (rest.length) await job(rest.shift()); }));
}

// ---- 3D Tiles を三角形にほどく
const dracoSource = await readFile(new URL('node_modules/three/examples/jsm/libs/draco/draco_decoder.js', root), 'utf8');
const { draco } = await new Promise((resolve) => {
  const create = new Function('require', '__dirname', `${dracoSource};return DracoDecoderModule;`)(createRequire(import.meta.url), '');
  create({ onModuleLoaded: (module) => resolve({ draco: module }) });
});

function decodeDraco(bytes, ids) {
  const buffer = new draco.DecoderBuffer(), decoder = new draco.Decoder(), mesh = new draco.Mesh();
  buffer.Init(new Int8Array(bytes), bytes.length);
  if (!decoder.DecodeBufferToMesh(buffer, mesh).ok()) throw new Error('Draco を読めません');
  const read = (attribute) => {
    const values = new draco.DracoFloat32Array();
    decoder.GetAttributeFloatForAllPoints(mesh, decoder.GetAttributeByUniqueId(mesh, attribute), values);
    const array = Float32Array.from({ length: values.size() }, (_, i) => values.GetValue(i));
    draco.destroy(values);
    return array;
  };
  const face = new draco.DracoInt32Array(), index = new Uint32Array(mesh.num_faces() * 3);
  for (let i = 0; i < mesh.num_faces(); i++) {
    decoder.GetFaceFromMesh(mesh, i, face);
    for (let k = 0; k < 3; k++) index[i * 3 + k] = face.GetValue(k);
  }
  const result = { index, position: read(ids.POSITION), batch: '_BATCHID' in ids ? read(ids._BATCHID) : null, uv: 'TEXCOORD_0' in ids ? read(ids.TEXCOORD_0) : null };
  for (const object of [face, mesh, decoder, buffer]) draco.destroy(object);
  return result;
}

export const DEG = Math.PI / 180;

// walk（範囲）と frame（画面の座標）から、範囲にかかる三角形をたどる関数を作る。datasetOf はデータの名前から一覧の 1 行を返す。
// openPhoto(写真のファイル, 種類) を渡すと、広げた写真と、三角形の写真の中の位置も visit に渡す（写真の無い面では null）
export function createReader({ walk, frame, datasetOf, openPhoto }) {
  const { west, south, east, north } = walk.bounds;
  const touches = ({ region }) => region[0] < east * DEG && region[2] > west * DEG && region[1] < north * DEG && region[3] > south * DEG;

  // 範囲にかかる、いちばん細かいタイルの三角形ごとに visit(a, b, c, 属性) を呼ぶ。a・b・c は画面の座標
  async function eachTriangle(dataset, visit) {
    const { url } = datasetOf(dataset);
    const leaves = [];
    const walkTile = (tile) => {
      if (!touches(tile.boundingVolume)) return;
      if (tile.children?.length) tile.children.forEach(walkTile);
      else if (tile.content) leaves.push(new URL(tile.content.uri ?? tile.content.url, url).href);
    };
    walkTile(JSON.parse(Buffer.from(await get(url)).toString()).root);
    await pool(leaves, 12, async (leaf) => {
      const file = Buffer.from(await get(leaf));
      const [featureJson, featureBin, batchJson, batchBin] = [12, 16, 20, 24].map((at) => file.readUInt32LE(at));
      const batchAt = 28 + featureJson + featureBin;
      const table = batchJson ? JSON.parse(file.toString('utf8', batchAt, batchAt + batchJson)) : {};
      const glb = file.subarray(batchAt + batchJson + batchBin);
      const jsonLength = glb.readUInt32LE(12);
      const gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength));
      const bin = glb.subarray(28 + jsonLength);
      const feature = featureJson ? JSON.parse(file.toString('utf8', 28, 28 + featureJson)) : {};
      const center = gltf.extensions?.CESIUM_RTC?.center ?? feature.RTC_CENTER ?? [0, 0, 0];
      const base = new Matrix4().makeTranslation(...center).multiply(new Matrix4().makeRotationX(Math.PI / 2)).premultiply(frame.ecefToLocal);
      const photos = await Promise.all((openPhoto && gltf.images || []).map(({ bufferView, mimeType }) => {
        const { byteOffset = 0, byteLength } = gltf.bufferViews[bufferView];
        return openPhoto(bin.subarray(byteOffset, byteOffset + byteLength), mimeType);
      }));
      const visitNode = (index, parent) => {
        const node = gltf.nodes[index];
        const matrix = parent.clone();
        if (node.matrix) matrix.multiply(new Matrix4().fromArray(node.matrix));
        else if (node.translation) matrix.multiply(new Matrix4().makeTranslation(...node.translation));
        for (const primitive of node.mesh === undefined ? [] : gltf.meshes[node.mesh].primitives) {
          const compressed = primitive.extensions.KHR_draco_mesh_compression;
          const { byteOffset = 0, byteLength } = gltf.bufferViews[compressed.bufferView];
          const texture = gltf.materials?.[primitive.material]?.pbrMetallicRoughness?.baseColorTexture, photo = texture && photos[gltf.textures[texture.index].extensions?.EXT_texture_webp?.source ?? gltf.textures[texture.index].source];
          const { index: order, position, batch, uv } = decodeDraco(bin.subarray(byteOffset, byteOffset + byteLength), compressed.attributes);
          const points = Array.from({ length: position.length / 3 }, (_, i) => new Vector3().fromArray(position, i * 3).applyMatrix4(matrix));
          for (let i = 0; i < order.length; i += 3) {
            visit(points[order[i]], points[order[i + 1]], points[order[i + 2]], table, batch ? batch[order[i]] : 0, photo && uv ? { photo, uv: [0, 1, 2].map((k) => [uv[order[i + k] * 2], uv[order[i + k] * 2 + 1]]) } : null);
          }
        }
        node.children?.forEach((child) => visitNode(child, matrix));
      };
      gltf.scenes[gltf.scene ?? 0].nodes.forEach((node) => visitNode(node, base));
    });
  }
  return eachTriangle;
}
