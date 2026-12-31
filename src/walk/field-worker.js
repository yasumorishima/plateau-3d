// 道すじの表を、画面を止めずに作る
import { buildField, buildReaches } from './field.js';

let town;
onmessage = ({ data }) => {
  if (data.town) { town = data.town; return; }
  if (data.reach) {
    const { start, limit, avoid } = data.reach, reach = buildReaches(town, start, limit, avoid);
    postMessage({ reach }, [...new Set([reach.all.buffer, reach.clean.buffer])]);
    return;
  }
  const next = buildField(town, data.goals, data.avoid);
  postMessage({ id: data.id, mode: data.mode, next }, [next.buffer]);
};
