// 空の薄い雲（飾り。実際の天気ではない）
import { BackSide, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, RedFormat, RepeatWrapping, ShaderMaterial, SphereGeometry } from 'three';

// 細かさの違うむらを 5 枚重ねた絵。画素ごとに重ねると重いので、始めに 1 枚作る。TILE の幅でつながる
const TILE = 16, SIZE = 512;
function createPattern() {
  const sum = new Float32Array(SIZE * SIZE);
  let seed = 4711, size = 0.5;
  for (let cells = TILE; cells <= TILE * 16; cells *= 2, size *= 0.5) {
    const grid = Float32Array.from({ length: cells * cells }, () => { seed = (seed * 48271) % 2147483647; return (seed % 256) / 255; });
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE * cells, j = Math.floor(v), b = (v - j) ** 2 * (3 - 2 * (v - j)), up = j * cells, down = (j + 1) % cells * cells;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE * cells, i = Math.floor(u), a = (u - i) ** 2 * (3 - 2 * (u - i)), next = (i + 1) % cells;
        sum[y * SIZE + x] += size * ((grid[up + i] * (1 - a) + grid[up + next] * a) * (1 - b) + (grid[down + i] * (1 - a) + grid[down + next] * a) * b);
      }
    }
  }
  const map = new DataTexture(Uint8Array.from(sum, (value) => value * 255), SIZE, SIZE, RedFormat);
  Object.assign(map, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  return map;
}

export function createClouds(radius) {
  const uniforms = { pattern: { value: createPattern() }, cloudColor: { value: new Color('#fff') }, time: { value: 0 }, strength: { value: 0.8 } };
  const mesh = new Mesh(new SphereGeometry(radius, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), new ShaderMaterial({
    side: BackSide, transparent: true, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 vDirection; void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 cloudColor; uniform float time; uniform float strength; varying vec3 vDirection;
      uniform sampler2D pattern;
      void main() {
        vec3 d = normalize(vDirection);
        vec2 p = d.xz / (max(d.y, 0.0) + 0.12) * 1.3 + time * 0.004;
        float value = texture2D(pattern, p / ${TILE.toFixed(1)}).r;
        if (value < 0.46 || d.y < 0.03) discard; // 雲の無い所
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
