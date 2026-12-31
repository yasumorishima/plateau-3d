// 道すじの表を、画面を止めずに作る
import { buildField, buildReach } from './field.js';

let town;
onmessage = ({ data }) => {
  if (data.town) { town = data.town; return; }
  if (data.reach) {
    const meters = buildReach(town, data.reach.start, data.reach.limit);
    postMessage({ reach: meters }, [meters.buffer]);
    return;
  }
  const next = buildField(town, data.goals, data.avoid);
  postMessage({ id: data.id, mode: data.mode, next }, [next.buffer]);
};
