// 道すじの表を、画面を止めずに作る
import { buildField, buildReach, buildReaches } from './field.js';

let town;
onmessage = ({ data }) => {
  if (data.town) { town = data.town; return; }
  if (data.around) {
    const meters = buildReach(town, data.around.starts, data.around.limit, undefined, data.around.gates, data.around.offRiver);
    postMessage({ reach: meters }, [meters.buffer]);
    return;
  }
  if (data.reach) {
    const { start, limit, avoid } = data.reach, reach = buildReaches(town, start, limit, avoid);
    postMessage({ reach }, [...new Set([reach.all.buffer, reach.clean.buffer])]);
    return;
  }
  const next = buildField(town, data.goals, data.avoid, data.gates, data.offRiver);
  postMessage({ id: data.id, mode: data.mode, next }, [next.buffer]);
};
