// 写真の無い建物の見せ方。タイルの建物（tiles.js）と、遠くの街の箱（skyline.js）で使う
import { addWindows } from '../windows.js';
import { passPlace, SURFACE_GLSL } from './surface.js';

// 写真の無い建物。白い箱に見えないよう、壁には建物ごとの色と窓の列を計算で付け、屋根は航空写真の色にする（実際の色や窓を表すものではない）
const look = (mark) => /* glsl */`
  #include <color_fragment>
  if (${mark} > 0.0
    #ifdef USE_MAP
    && vMapUv.x < -50.0
    #endif
  ) {
    vec3 wall = vWall.rgb;
    float age = vWall.a;
    if (vCell.z > 0.5) {
      if (overPower > 0.0) diffuseColor.rgb = farPhoto(texture2D(overPhoto, vPlace.xz * overPlace.xz + overPlace.yw).rgb);
      else diffuseColor.rgb = mix(vec3(0.27, 0.27, 0.265), wall, 0.25) * (0.8 + 0.4 * stain(vPlace.xz));
    } else {
      bool isNear = distance(vPlace, cameraPosition) < 90.0; // 遠くでは見えない細かい違いは、計算しない
      vec2 cell = vCell.xy;
      vec2 f = fract(cell), w = min(max(fwidth(cell), vec2(1e-4)), vec2(1.0));
      float isRow = step(0.62, age); // 横に続く窓の建物
      float pane = mix(windowBand(f.x, 0.2, 0.8, w.x), windowBand(f.x, 0.03, 0.97, w.x), isRow) * windowBand(f.y, 0.3, mix(0.78, 0.7, isRow), w.y);
      vec3 glass = vec3(0.09, 0.105, 0.125);
      if (isNear) {
        glass *= 0.6 + 0.7 * hash2(floor(cell) + ${mark});
        wall *= 0.92 + 0.16 * stain(vPlace.xz + vPlace.y);
      }
      float joint = windowBand(f.y, 0.0, 0.05, w.y);
      diffuseColor.rgb = mix(wall * (1.0 - 0.2 * joint), glass, pane * 0.85);
    }
  }`;

// 壁の色と窓の番号は、点ごとに先に求めておく（画素ごとに求めると重い）。vWall は色と新しさ、vCell は窓の番号と、屋根なら 1
const vertex = (mark, place, color) => /* glsl */`
  #include <project_vertex>
  vCell = vec3(0.0);
  vWall = vec4(0.0);
  if (${mark} > 0.0) {
    float mark = ${mark}, kind = fract(mark * 17.3), age = fract(mark * 131.7);
    vec3 facing = normalize(mat3(${place}) * objectNormal), at = (${place} * vec4(transformed, 1.0)).xyz;
    vec3 wall = kind < 0.28 ? vec3(0.50, 0.47, 0.41) : kind < 0.52 ? vec3(0.40, 0.40, 0.39) : kind < 0.72 ? vec3(0.58, 0.56, 0.52) : kind < 0.88 ? vec3(0.40, 0.32, 0.24) : vec3(0.25, 0.17, 0.13);
    vWall = vec4(wall * (0.82 + 0.45 * age), age);${color ? `
    if (${color}.r >= 0.0) vWall.rgb = ${color} * mix(0.67, 1.0, smoothstep(-0.5, 0.5, facing.z)); // 写真の北向きの壁は、撮ったときの日陰で暗い` : ''}
    vec2 along = normalize(vec2(-facing.z, facing.x) + vec2(1e-5, 0.0));
    along = normalize(floor(along * 24.0 + 0.5)); // 同じ壁の中で、窓の並びがずれないようにする
    vCell = vec3(dot(at.xz, along) / mix(2.2, 3.6, age), (at.y + mark * 3.0) / mix(3.0, 3.6, kind), step(0.5, abs(facing.y)));
  }`;

export const OVER_GLSL = 'uniform sampler2D overPhoto;\nuniform vec4 overPlace;\nuniform float overPower;'; // 屋根に使う航空写真

// 壁の色・窓・屋根と、夜の窓明かりを付ける。mark は建物ごとに違う 0〜1 の値（0 なら写真のある面）、place は位置を出す行列、color は壁の色（赤が負なら、計算で付ける）
export function addPlain(shader, nightUniforms, { mark = 'vColor.a', place = 'modelMatrix', color } = {}) {
  addWindows(shader, nightUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec4 vWall;\nvarying vec3 vCell;')
    .replace('#include <project_vertex>', vertex(mark, place, color));
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec4 vWall;\nvarying vec3 vCell;')
    .replace('#include <color_fragment>', look(place === 'modelMatrix' ? mark : 'vMark'));
  // addWindows の位置は vPlace と同じなので、2 つは渡さない
  for (const stage of ['vertexShader', 'fragmentShader']) shader[stage] = shader[stage].replace('varying vec3 vWallPosition;', '').replaceAll('vWallPosition', 'vPlace');
}

// 箱のように、全部の面に写真が無いもの
export function dressPlain(shader, nightUniforms, { mark, place, color }) {
  passPlace(shader);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${SURFACE_GLSL}\n${OVER_GLSL}\nvarying float vMark;`);
  addPlain(shader, nightUniforms, { mark, place, color });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vMark;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvMark = ${mark};`)
    .replaceAll('(modelMatrix * vec4(transformed, 1.0)).xyz', `(${place} * vec4(transformed, 1.0)).xyz`);
}
