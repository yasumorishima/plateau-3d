// 影を受ける計算を軽くする（three.js の部品の書き換え）。材料を作る前に読み込む
import { ShaderChunk } from 'three';

const swap = (chunk, from, to) => {
  // three.js を上げて書き方が変わったら、元のまま動かす（重くなるだけで、見た目は同じ）
  if (!ShaderChunk[chunk].includes(from)) { console.warn(`かげの計算を軽くできません：${chunk}`); return; }
  ShaderChunk[chunk] = ShaderChunk[chunk].replace(from, to);
};

// 太陽に背を向けた面には、もともと光が当たらない。影を調べない
swap('lights_fragment_begin',
  '( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]',
  '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directionalShadowMap[ i ]');

// 遠くでは、影のふちのぼかしは 1 画素より小さい。5 回でなく 1 回だけ読む
const FAR = 110; // m
const BLUR = 'float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;';
swap('shadowmap_pars_fragment', BLUR,
  `if ( gl_FragCoord.w < ${(1 / FAR).toFixed(5)} ) return mix( 1.0, texture( shadowMap, shadowCoord.xyz ), shadowIntensity );\n${BLUR}`);
