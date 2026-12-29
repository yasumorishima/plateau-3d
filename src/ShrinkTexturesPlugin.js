import { Box3, Sphere } from 'three';
import { fitSize } from './fitSize.js';

// PLATEAU の建物の画像は 1 枚 8192×8192（展開すると約 340 MB）のものがあり、
// そのままではメモリが足りず、タイルの読み込みが途中で止まる。
// 表示の前に、タイルの広さに合わせた大きさ（2 のべき乗、上限つき）まで縮める。
// ふつうは photos.js が先に縮めている。ここでは、まだ大きいものだけを縮める。
export class ShrinkTexturesPlugin {
  // pixelsPerMeter は、タイルの半径 1 m あたりの画素数
  constructor({ minSize, maxSize, pixelsPerMeter }) {
    this.name = 'SHRINK_TEXTURES_PLUGIN';
    Object.assign(this, { minSize, maxSize, pixelsPerMeter });
  }

  limitOf(radius) {
    const fitted = 2 ** Math.round(Math.log2(Math.max(radius, 1) * this.pixelsPerMeter));
    return Math.min(Math.max(fitted, this.minSize), this.maxSize);
  }

  async processTileModel(scene) {
    const limit = this.limitOf(new Box3().setFromObject(scene).getBoundingSphere(new Sphere()).radius);
    const textures = new Set();
    scene.traverse(({ material }) => {
      if (material?.map) textures.add(material.map);
    });
    for (const texture of textures) {
      const { image } = texture;
      const size = fitSize(image, limit);
      if (!size) continue;
      texture.image = await createImageBitmap(image, {
        ...size,
        resizeQuality: 'medium',
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      texture.needsUpdate = true;
      image.close?.();
    }
  }
}
