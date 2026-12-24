import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three';

// 地平線は霧と同じ色、上に行くほど青くなる空。太陽のまわりは少し明るい。
export function createSky({ horizon, zenith, sunDirection, radius }) {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      horizon: { value: new Color(horizon) },
      zenith: { value: new Color(zenith) },
      sunDirection: { value: sunDirection.clone().normalize() },
    },
    vertexShader: /* glsl */`
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform vec3 sunDirection;
      varying vec3 vDirection;
      void main() {
        vec3 direction = normalize(vDirection);
        vec3 color = mix(horizon, zenith, pow(clamp(direction.y, 0.0, 1.0), 0.55));
        color += vec3(1.0, 0.85, 0.6) * 0.25 * pow(max(dot(direction, sunDirection), 0.0), 40.0);
        gl_FragColor = vec4(color, 1.0);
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
