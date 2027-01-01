// 地面と水の質感（計算で付けるもの）と、街灯の明かり。地面・細かい道路・水で同じものを使う
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';
import { SKY_GLSL } from '../sky.js';

// むらの絵。画素ごとに計算すると重いので、1 枚作っておいて読む。遠くでは、縮めた絵（mipmap）が平均の明るさになる
export function createNoise() {
  const SIZE = 256;
  const data = new Uint8Array(SIZE * SIZE);
  let value = 12345;
  for (let i = 0; i < data.length; i++) { value = (value * 48271) % 2147483647; data[i] = value >> 8; }
  const map = new DataTexture(data, SIZE, SIZE, RedFormat);
  Object.assign(map, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  return map;
}

// 点の場所（vPlace）を、頂点の計算から画素の計算へ渡す
export function passPlace(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
}

export const SURFACE_GLSL = /* glsl */`
  varying vec3 vPlace;
  uniform sampler2D noiseMap;
  uniform sampler2D lampMap;
  uniform vec4 townBox;
  uniform float night;
  uniform sampler2D reachMap;
  uniform vec3 reachColors[3];
  uniform float reachPower;
  float hash2(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
  float noise2(vec2 p) { return texture2D(noiseMap, p / 256.0).r; }
  float fine(vec2 p, float scale) { return noise2(p * scale); }
  float stain(vec2 p) { return noise2(p * 0.11) * 0.6 + noise2(p * 0.55 + 7.0) * 0.4; }
  vec3 asphalt(vec2 p) {
    float value = 0.105 + 0.045 * stain(p) + 0.05 * (fine(p, 28.0) - 0.5) + 0.03 * (fine(p, 9.0) - 0.5);
    return vec3(value, value * 1.01, value * 1.03);
  }
  // 30 cm の平板。目地は暗い
  vec3 paving(vec2 p) {
    vec2 q = p / 0.3, w = max(fwidth(q), vec2(1e-4));
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 f = abs(fract(q) - 0.5);
    float joint = max(smoothstep(0.46, 0.49, f.x), smoothstep(0.46, 0.49, f.y)) * (1.0 - smoothstep(0.15, 0.5, max(w.x, w.y)));
    float tile = mix(hash2(floor(q)), 0.5, smoothstep(0.3, 0.9, max(w.x, w.y)));
    return vec3(0.40, 0.375, 0.34) * (0.82 + 0.16 * tile + 0.22 * (stain(p) - 0.5) + 0.12 * (fine(p, 30.0) - 0.5)) * (1.0 - 0.38 * joint);
  }
  // 遠くから見たとき。細かい模様と目地を、平均の明るさにしたもの
  vec3 farAsphalt(vec2 p) { float value = 0.105 + 0.045 * stain(p); return vec3(value, value * 1.01, value * 1.03); }
  vec3 farPaving(vec2 p) { return vec3(0.40, 0.375, 0.34) * (0.9 + 0.22 * (stain(p) - 0.5)); }
  vec3 concrete(vec2 p) { return vec3(0.42, 0.41, 0.39) * (0.86 + 0.24 * stain(p) + 0.1 * (fine(p, 24.0) - 0.5)); }
  vec3 farConcrete(vec2 p) { return vec3(0.42, 0.41, 0.39) * (0.98 + 0.144 * (noise2(p * 0.11) - 0.5)); }
  vec3 grass(vec2 p) { return mix(vec3(0.07, 0.115, 0.035), vec3(0.16, 0.2, 0.075), noise2(p * 0.8) * 0.5 + fine(p, 14.0) * 0.5); }
  // 範囲の外の航空写真（色の変換をせずに読んだ値）を、明るさにする。範囲の中と同じ pow(色, 0.85) * 0.95 の近似。ずれは 255 段階で 0.4 以内（ごく暗い所は 4 まで）
  vec3 farPhoto(vec3 raw) { return raw * (0.1081 + raw * (0.7699 + raw * 0.0754)); }
  // 街灯の明かり
  vec3 lampLight(vec2 place) { return night <= 0.0 ? vec3(0.0) : vec3(1.0, 0.78, 0.52) * texture2D(lampMap, (place - townBox.xy) / townBox.zw).r * night; }
  // 歩いて着ける範囲の色を混ぜる。reachMap は、赤が近い方、緑が範囲の全部、青が注意の要る所
  vec3 withReach(vec3 color, vec2 place) {
    if (reachPower <= 0.0) return color;
    vec3 within = smoothstep(0.35, 0.65, texture2D(reachMap, (place - townBox.xy) / townBox.zw).rgb);
    return mix(color, mix(mix(reachColors[1], reachColors[0], within.r), reachColors[2], within.b), within.g * reachPower);
  }
`;

// 空の映る水。body は水の色（にごり）
export const WATER_GLSL = /* glsl */`
  ${SKY_GLSL}
  uniform float time;
  uniform vec3 waterBody;
  vec4 waterLook(vec3 place, float depth, vec3 light) {
    vec3 toEye = cameraPosition - place;
    float far = length(toEye);
    toEye /= far;
    float detail = 1.0 / (1.0 + far / 40.0);
    vec2 p = place.xz;
    vec2 a = p * 0.9 + vec2(time * 0.35, time * 0.22), b = p * 2.7 - vec2(time * 0.5, -time * 0.31), c = p * 0.16 + time * 0.06;
    vec2 slope = (vec2(noise2(a), noise2(a + 41.0)) - 0.5) * 0.16 * detail + (vec2(noise2(b), noise2(b + 17.0)) - 0.5) * 0.10 * detail + (vec2(noise2(c), noise2(c + 9.0)) - 0.5) * 0.05;
    vec3 facing = normalize(vec3(slope.x, 1.0, slope.y));
    float fresnel = 0.03 + 0.85 * pow(1.0 - max(dot(toEye, facing), 0.0), 4.0);
    vec3 mirrored = reflect(-toEye, facing);
    mirrored.y = abs(mirrored.y);
    vec3 color = mix(waterBody * light * (0.85 + 0.3 * noise2(p * 0.3 + time * 0.05)), skyColor(mirrored) * 0.85, fresnel);
    color += skyGlow * 3.0 * pow(max(dot(mirrored, sunDirection), 0.0), 240.0);
    return vec4(color, max(smoothstep(0.0, 0.8, depth) * 0.6 + 0.3, fresnel) * smoothstep(0.0, 0.06, depth));
  }
`;
