import { Matrix4, Vector3, MathUtils } from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer/three';

// 緯度経度と、画面の座標（x=東、y=上、z=南、単位 m、原点は origin の標高 ground_height）をつなぐ。
// 高原の街では ground_height に街の標高を入れ、画面の座標の 0 を地面に合わせる（窓明かりや影は地面からの高さで計算する）。
// PLATEAU の 3D Tiles は楕円体高なので、標高にはジオイド高を足して合わせる。
export function createFrame({ origin, geoid_height: geoid, ground_height: ground = 0 }) {
  const { lat, lon } = origin;
  const enu = WGS84_ELLIPSOID.getEastNorthUpFrame(
    lat * MathUtils.DEG2RAD, lon * MathUtils.DEG2RAD, geoid + ground, new Matrix4());
  const ecefToLocal = new Matrix4()
    .makeRotationX(-Math.PI / 2)
    .multiply(enu.invert());

  function toLocal(lonDeg, latDeg, elevation, target = new Vector3()) {
    WGS84_ELLIPSOID.getCartographicToPosition(
      latDeg * MathUtils.DEG2RAD, lonDeg * MathUtils.DEG2RAD, elevation + geoid, target);
    return target.applyMatrix4(ecefToLocal);
  }

  return { ecefToLocal, toLocal };
}
