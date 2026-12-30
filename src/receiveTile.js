// タイルを受け取る。建物のタイルは、できるだけ別のスレッド（fetchWorker.js）で受け取る
import { fetchTile } from './fetchTile.js';
import { dropPhotos, keepPhotos } from './photoUrls.js';
import { createWorkers } from './workers.js';

const workers = createWorkers(1, () => new Worker(new URL('./fetchWorker.js', import.meta.url), { type: 'module' }));

// using は fetchTile と同じ。ただし small.photo は、渡した後は使えなくなるので、写しを渡す
export async function receiveTile(url, options, using = {}) {
  if (!/\.(b3dm|glb)($|\?)/.test(url)) return fetch(url, options);
  const { signal, ...rest } = options; // signal は別のスレッドに渡せない
  const { content, photos } = await (workers.ready()
    ? workers.ask({ url, options: rest, using }, using.small ? [using.small.photo.buffer] : [], signal)
    : fetchTile(url, options, using));
  // 写真は、読み終えたら片付く（photos.js）。その前にタイルが要らなくなったときは、ここで片付ける
  keepPhotos(photos);
  if (signal?.aborted) dropPhotos(photos);
  else if (photos.length) signal?.addEventListener('abort', () => dropPhotos(photos), { once: true });
  return content;
}

export class FetchTilePlugin {
  name = 'FETCH_TILE_PLUGIN';

  // isOneGray(URL) は、色だけの部品の色がどれも 1 つの灰色だと分かっているタイルか
  constructor(isOneGray) {
    this.isOneGray = isOneGray;
  }

  fetchData(url, options) {
    return receiveTile(url, options, { oneGray: this.isOneGray(url) });
  }
}
