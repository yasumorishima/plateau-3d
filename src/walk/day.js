// 時刻に合わせた空と光（12 月の横浜くらいの日の出と日の入り）。色は、空から見る画面（looks.js）に合わせる
import { Color, MathUtils } from 'three';
import { LOOKS } from '../looks.js';

const SUNRISE = 6.75, SUNSET = 16.6;
const partsOf = ({ sky, sun, fill, ambient }) => ({
  colors: Object.fromEntries(Object.entries({
    horizon: sky.horizon, zenith: sky.zenith, glow: sky.glow, sun: sun.color, fill: fill.color, sky: ambient.sky, ground: ambient.ground,
  }).map(([name, value]) => [name, new Color(value)])),
  powers: { glowPower: sky.glowPower, glowStrength: sky.glowStrength, sunPower: sun.intensity, fillPower: fill.intensity, skyPower: ambient.intensity },
});
const DAY = partsOf(LOOKS.day), DUSK = partsOf(LOOKS.evening), NIGHT = partsOf(LOOKS.night);

// 戻り値：night（0〜1）、色、光の強さ、太陽の向き（方角と高さ、度）
export function lightAt(hour) {
  const edge = Math.min(Math.abs(hour - SUNRISE), Math.abs(hour - SUNSET));
  const up = hour > SUNRISE && hour < SUNSET;
  const dusk = 1 - MathUtils.smoothstep(edge, 0.2, 1.4);
  const base = up ? DAY : NIGHT;
  const t = MathUtils.clamp((hour - SUNRISE) / (SUNSET - SUNRISE), 0, 1);
  return {
    ...Object.fromEntries(Object.entries(base.colors).map(([name, color]) => [name, color.clone().lerp(DUSK.colors[name], dusk)])),
    ...Object.fromEntries(Object.entries(base.powers).map(([name, value]) => [name, MathUtils.lerp(value, DUSK.powers[name], dusk)])),
    night: MathUtils.lerp(up ? 0 : 1, 0.45, dusk),
    azimuth: up ? 118 + 124 * t : 150,
    altitude: up ? 12 + 24 * Math.sin(Math.PI * t) : 38,
  };
}
