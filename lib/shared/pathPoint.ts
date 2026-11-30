/** 클라이언트용 가벼운 경로 계산 (turf·proj4 없이). */
import type { LngLat } from "@/lib/shared/types";

const R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineM([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** 경로 길이의 fraction(0~1) 지점 좌표 (구간 안은 선형 보간) */
export function pointAtFraction(path: LngLat[], fraction: number): LngLat {
  if (path.length === 0) throw new Error("빈 경로");
  if (path.length === 1) return path[0];
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = haversineM(path[i - 1], path[i]);
    seg.push(d);
    total += d;
  }
  let target = Math.min(Math.max(fraction, 0), 1) * total;
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i] || i === seg.length - 1) {
      const t = seg[i] === 0 ? 0 : Math.min(target / seg[i], 1);
      const [a, b] = [path[i], path[i + 1]];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    target -= seg[i];
  }
  return path[path.length - 1];
}
