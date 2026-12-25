import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

// 空の色を決める値。水面の映り込みも同じものを使う
export function createSkyUniforms() {
  return {
    skyHorizon: { value: new Color() },
    skyZenith: { value: new Color() },
    skyGlow: { value: new Color() },
    skyGlowPower: { value: 1 },
    sunDirection: { value: new Vector3(0, 1, 0) },
  };
}

// 地平線は霧と同じ色、上に行くほど空の色。太陽のまわりは明るい
export const SKY_GLSL = /* glsl */`
  uniform vec3 skyHorizon;
  uniform vec3 skyZenith;
  uniform vec3 skyGlow;
  uniform float skyGlowPower;
  uniform vec3 sunDirection;
  vec3 skyColor(vec3 direction) {
    vec3 color = mix(skyHorizon, skyZenith, pow(clamp(direction.y, 0.0, 1.0), 0.55));
    return color + skyGlow * pow(max(dot(direction, sunDirection), 0.0), skyGlowPower);
  }`;

export function createSky(uniforms, radius) {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */`
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${SKY_GLSL}
      varying vec3 vDirection;
      void main() {
        vec3 direction = normalize(vDirection);
        // 地面の霧とつながるように、地平線の下では太陽の明るさを足さない
        vec3 color = mix(skyHorizon, skyColor(direction), smoothstep(-0.01, 0.03, direction.y));
        float disc = smoothstep(0.99985, 0.99992, dot(direction, sunDirection));
        gl_FragColor = vec4(color + skyGlow * disc * 3.0, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new Mesh(new SphereGeometry(radius, 32, 24), material);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  sky.onBeforeRender = (renderer, scene, camera) => {
    sky.position.setFromMatrixPosition(camera.matrixWorld);
    sky.updateMatrixWorld();
    sky.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, sky.matrixWorld);
  };
  return sky;
}
