// 時間帯ごとの空と光。街には関係しないもの。
// sun：azimuth は北から時計回り、altitude は地平線からの角度（度）
export const LOOKS = {
  day: {
    name: '昼',
    sky: { horizon: '#c9dcea', zenith: '#3f83c4', glow: '#ffd999', glowPower: 40, glowStrength: 0.25 },
    sun: { azimuth: 133, altitude: 44, color: '#fff1dc', intensity: 2.3 },
    fill: { color: '#e6f1ff', intensity: 0.7 }, // 太陽の反対側から、影の面を起こす
    ambient: { sky: '#e6f1ff', ground: '#b3aa9c', intensity: 2.6 },
    water: { color: '#24546f', glint: 0.5 },
  },
  evening: {
    name: '夕景',
    sky: { horizon: '#e6b196', zenith: '#3c5698', glow: '#ff9a4d', glowPower: 9, glowStrength: 0.75 },
    sun: { azimuth: 248, altitude: 11, color: '#ff9a55', intensity: 4.2 },
    fill: { color: '#a9b4e6', intensity: 0.8 },
    ambient: { sky: '#b9b6dc', ground: '#8a6f6c', intensity: 1.9 },
    water: { color: '#27455f', glint: 1.6 },
  },
  night: {
    name: '夜景',
    sky: { horizon: '#2b3350', zenith: '#070b1c', glow: '#8fa3d8', glowPower: 60, glowStrength: 0.12 },
    sun: { azimuth: 150, altitude: 38, color: '#9db4ec', intensity: 0.45 }, // 月
    fill: { color: '#5a6aa8', intensity: 0.12 },
    ambient: { sky: '#5b6a9c', ground: '#4a3d3a', intensity: 0.55 },
    water: { color: '#0a1424', glint: 0.35, shore: '#6e6238' },
    windows: { light: 1.1, street: 0.3 },
  },
};
export const DEFAULT_LOOK = 'day';
