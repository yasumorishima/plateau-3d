// 空の薄い雲（飾り。実際の天気ではない）
import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three';

export function createClouds(radius, noiseMap) {
  const uniforms = { noiseMap, cloudColor: { value: new Color('#fff') }, time: { value: 0 }, strength: { value: 0.8 } };
  const mesh = new Mesh(new SphereGeometry(radius, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), new ShaderMaterial({
    side: BackSide, transparent: true, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 vDirection; void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 cloudColor; uniform float time; uniform float strength; varying vec3 vDirection;
      uniform sampler2D noiseMap;
      float noise(vec2 p) { vec2 f = fract(p); return texture2D(noiseMap, (floor(p) + 0.5 + f * f * (3.0 - 2.0 * f)) / 256.0).r; }
      void main() {
        vec3 d = normalize(vDirection);
        if (d.y < 0.03) discard; // 地平線の近くには雲が無い
        vec2 p = d.xz / (d.y + 0.12) * 1.3 + time * 0.004;
        float value = 0.0, size = 0.5;
        for (int i = 0; i < 5; i++) {
          if (value + size * 2.0 < 0.46) discard; // 残りを全部足しても雲にならない所
          value += noise(p) * size; p = p * 2.07 + 11.3; size *= 0.5;
        }
        float cover = smoothstep(0.46, 0.78, value) * smoothstep(0.03, 0.28, d.y);
        gl_FragColor = vec4(cloudColor * (0.86 + 0.28 * value), cover * strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 2.5;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
