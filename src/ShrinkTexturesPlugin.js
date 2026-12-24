import { Box3, Sphere } from 'three';

const PIXELS_PER_METER = 5; // タイルの半径 1 m あたり
const MIN_SIZE = 512;

// PLATEAU の建物の画像は 1 枚 8192×8192（展開すると約 340 MB）のものがあり、
// そのままではメモリが足りず、タイルの読み込みが途中で止まる。
// 表示の前に、タイルの広さに合わせた大きさ（2 のべき乗、上限つき）まで縮める。
export class ShrinkTexturesPlugin {
  constructor({ maxSize }) {
    this.name = 'SHRINK_TEXTURES_PLUGIN';
    this.maxSize = maxSize;
  }

  async processTileModel(scene) {
    const { radius } = new Box3().setFromObject(scene).getBoundingSphere(new Sphere());
    const fitted = 2 ** Math.round(Math.log2(Math.max(radius, 1) * PIXELS_PER_METER));
    const limit = Math.min(Math.max(fitted, MIN_SIZE), this.maxSize);

    const textures = new Set();
    scene.traverse(({ material }) => {
      if (material?.map) textures.add(material.map);
    });
    for (const texture of textures) {
      const { image } = texture;
      const scale = limit / Math.max(image.width, image.height);
      if (scale >= 1) continue;
      texture.image = await createImageBitmap(image, {
        resizeWidth: Math.round(image.width * scale),
        resizeHeight: Math.round(image.height * scale),
        resizeQuality: 'medium',
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      texture.needsUpdate = true;
      image.close?.();
    }
  }
}
