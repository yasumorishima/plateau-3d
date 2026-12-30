// 道すじの表を、画面を止めずに作る
import { buildField } from './field.js';

let town;
onmessage = ({ data }) => {
  if (data.town) { town = data.town; return; }
  const next = buildField(town, data.goals);
  postMessage({ id: data.id, next }, [next.buffer]);
};
