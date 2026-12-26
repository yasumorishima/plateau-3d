// 夜の窓明かり。建物の壁に、階と柱の間隔で区切った窓を計算で光らせる。
// 実際の窓の位置や、灯りがついているかを表すものではない。
import { Vector3 } from 'three';

const FLOODLIT_MAX = 4;

export const createNightUniforms = () => ({
  windowLight: { value: 0 },
  streetGlow: { value: 0 },
  // 塔のように、窓ではなく全体を照らす建物。x・z は画面の座標、y は半径（0 なら使わない）
  floodlit: { value: Array.from({ length: FLOODLIT_MAX }, () => new Vector3()) },
});

export function setFloodlit(uniforms, towers, toLocal) {
  towers.slice(0, FLOODLIT_MAX).forEach(({ center, radius }, i) => {
    toLocal(...center, 0, uniforms.floodlit.value[i]).y = radius;
  });
}

export function addWindows(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWallPosition;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvWallPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', /* glsl */`
      #include <common>
      uniform float windowLight;
      uniform float streetGlow;
      uniform vec3 floodlit[${FLOODLIT_MAX}];
      varying vec3 vWallPosition;
      float windowHash(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }
      // a から b までの帯を、画素の大きさ w でならした濃さ
      float windowBand(float x, float a, float b, float w) {
        return clamp((min(x + w * 0.5, b) - max(x - w * 0.5, a)) / w, 0.0, 1.0);
      }
      // 窓の灯り。xyz は色つきの明るさ。cell は窓の番号、width は 1 画素が窓いくつ分か
      vec3 windowLights(vec2 cell, vec2 width, float busy, float cool, float seed) {
        vec2 id = floor(cell), f = fract(cell);
        float a = windowHash(vec3(id, seed)), b = fract(a * 57.31);
        float lit = step(1.0 - busy, a) * (0.45 + 0.75 * b);
        float shape = windowBand(f.x, 0.14, 0.86, min(width.x, 1.0)) * windowBand(f.y, 0.3, 0.78, min(width.y, 1.0));
        return lit * shape * mix(vec3(1.0, 0.66, 0.34), vec3(0.85, 0.93, 1.0), step(cool, fract(b * 23.17)));
      }`)
    .replace('#include <opaque_fragment>', /* glsl */`
      if (windowLight > 0.0) {
        float flood = 0.0;
        for (int i = 0; i < ${FLOODLIT_MAX}; i++) flood = max(flood, step(distance(vWallPosition.xz, floodlit[i].xz), floodlit[i].y - 0.01));
        outgoingLight += (diffuseColor.rgb * 0.75 + 0.12) * vec3(1.0, 0.5, 0.18) * flood * windowLight;
        vec3 wall = normalize(cross(dFdx(vWallPosition), dFdy(vWallPosition)));
        float upright = 1.0 - smoothstep(0.2, 0.4, abs(wall.y));
        if (flood == 0.0 && upright > 0.0 && vWallPosition.y > 2.0) {
          // 面の向きを細かく区切り、同じ壁の中で窓の並びがずれないようにする
          float angle = floor(atan(wall.z, wall.x) * 36.0 / 3.14159265 + 0.5) * 3.14159265 / 36.0;
          vec2 cell = vec2(dot(vWallPosition.xz, vec2(-sin(angle), cos(angle))) / 3.2, vWallPosition.y / 3.8);
          vec2 width = max(fwidth(cell), vec2(1e-4));
          float mood = windowHash(vec3(floor(vWallPosition.xz / 45.0), 7.0)); // 建物ごとの違い
          float busy = mix(0.16, 0.65, mood);
          float cool = mix(0.55, 0.9, fract(mood * 37.7));
          // 遠くの窓は 1 画素より小さくなってちらつくので、2 倍・4 倍…の大きさにまとめ、間はなめらかにつなぐ
          float level = max(log2(max(width.x, width.y) / 0.22), 0.0);
          float size = exp2(floor(level));
          vec3 lights = windowLights(cell / size, width / size, busy, cool, angle * 9.0);
          float next = smoothstep(0.0, 1.0, fract(level));
          if (level > 0.0) lights = mix(lights, windowLights(cell / size * 0.5, width / size * 0.5, busy, cool, angle * 9.0), next);
          // 数画素しかない遠くの建物は、まとめてもちらつくので平均の明るさにする
          float far = smoothstep(0.6, 2.4, level);
          lights = mix(lights, vec3(0.96, 0.73, 0.5) * busy * 0.22, far);
          outgoingLight += lights * upright * windowLight;
        }
        // 街灯の照り返しで、足もとほど明るい
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.6, 0.3) * exp(-max(vWallPosition.y, 0.0) / 14.0) * streetGlow;
      }
      #include <opaque_fragment>`);
}

// 地面は、写真の灰色の所（道や広場）を街灯の色で照らす。草木や水面は暗いまま残す
export function addStreetGlow(shader, uniforms) {
  shader.uniforms.streetGlow = uniforms.streetGlow;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float streetGlow;')
    .replace('#include <opaque_fragment>', /* glsl */`
      if (streetGlow > 0.0) {
        float high = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
        float low = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        float paved = 1.0 - smoothstep(0.15, 0.4, (high - low) / max(high, 0.01));
        outgoingLight += vec3(1.0, 0.6, 0.3) * high * paved * streetGlow * 0.8;
      }
      #include <opaque_fragment>`);
}
