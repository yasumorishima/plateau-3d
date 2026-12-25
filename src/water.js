import { Color, DataTexture, LinearFilter, RedFormat } from 'three';
import { SKY_GLSL } from './sky.js';

export const createWaterUniforms = () => ({ waterColor: { value: new Color() }, waterSun: { value: new Color() }, shoreGlow: { value: new Color() } });

// 水面なら 255、陸なら 0 の絵
export function createWaterMask(isWater, size) {
  const data = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 写真（CanvasTexture）と同じ向きになるよう、上下を入れかえる
      data[(size - 1 - y) * size + x] = isWater(y * size + x) ? 255 : 0;
    }
  }
  const texture = new DataTexture(data, size, size, RedFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// 地面の材質に、水面の色・空の映り込み・太陽の照り返しを足す。
// 写真の海は、つなぎ目や波の写り方がばらばらなので、薄く残すだけにする。
export function addWater(material, mask, uniforms) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    before.call(material, shader); // 水面で上書きするので、地面の処理を先に差し込む
    Object.assign(shader.uniforms, uniforms, { waterMask: { value: mask } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWaterPosition;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWaterPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */`
        #include <common>
        ${SKY_GLSL}
        uniform sampler2D waterMask;
        uniform vec3 waterColor;
        uniform vec3 waterSun;
        uniform vec3 shoreGlow;
        varying vec3 vWaterPosition;
        float waterHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float waterNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), f.x),
            mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
      .replace('#include <opaque_fragment>', /* glsl */`
        // まわりとならして、岸の階段状のぎざぎざを目立たなくする
        vec2 texel = 1.0 / vec2(textureSize(waterMask, 0));
        float water = 0.2 * (texture2D(waterMask, vMapUv).r
          + texture2D(waterMask, vMapUv + texel * vec2(1.0, 0.5)).r + texture2D(waterMask, vMapUv + texel * vec2(-0.5, 1.0)).r
          + texture2D(waterMask, vMapUv + texel * vec2(-1.0, -0.5)).r + texture2D(waterMask, vMapUv + texel * vec2(0.5, -1.0)).r);
        water = smoothstep(0.4, 0.6, water);
        if (water > 0.0) {
          vec3 toEye = cameraPosition - vWaterPosition;
          float distanceToEye = length(toEye);
          toEye /= distanceToEye;
          // 細かい波は遠くでちらつくので、離れるほど弱める
          float detail = 1.0 / (1.0 + distanceToEye / 500.0);
          vec2 p = vWaterPosition.xz;
          vec2 slope = vec2(waterNoise(p / 3.5), waterNoise(p / 3.5 + 40.0)) - 0.5;
          slope = slope * 0.16 * detail + (vec2(waterNoise(p / 23.0), waterNoise(p / 23.0 + 40.0)) - 0.5) * 0.04;
          vec3 waveNormal = normalize(vec3(slope.x, 1.0, slope.y));
          float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(toEye, waveNormal), 0.0), 5.0);
          vec3 mirrored = reflect(-toEye, waveNormal);
          mirrored.y = abs(mirrored.y);
          // 水の色は、光の強さによらず waterColor が見えるようにする
          vec3 body = waterColor * (0.8 + 0.6 * dot(diffuseColor.rgb, vec3(0.33)));
          // 夜は、岸の街明かりが低い角度で映る
          vec3 sky = skyColor(mirrored) + shoreGlow * exp(-mirrored.y * 7.0) / (1.0 + distanceToEye / 700.0) * (0.6 + 0.8 * waterNoise(p / vec2(9.0, 9.0)));
          vec3 surface = mix(body, sky, clamp(fresnel, 0.0, 0.75));
          surface += waterSun * pow(max(dot(mirrored, sunDirection), 0.0), 180.0);
          outgoingLight = mix(outgoingLight, surface, water);
        }
        #include <opaque_fragment>`);
  };
}
