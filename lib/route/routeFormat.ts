/** 경로 카드·말풍선 표시용 포맷 (단위: 초, 미터, 원). */
import type { Provider, RouteResult } from "@/lib/shared/types";

export const PROVIDER_LABEL: Record<Provider, string> = { naver: "네이버", tmap: "TMAP" };

/** 초 → "32분", "1시간 5분" (분 단위 반올림) */
export function formatDuration(sec: number): string {
  const totalMin = Math.max(0, Math.round(sec / 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

/** 미터 → "850m", "11.3km", "123km" */
export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)}m`;
  const km = m / 1000;
  return km >= 100 ? `${Math.round(km)}km` : `${km.toFixed(1)}km`;
}

/** 원 → "1,200원" */
export function formatWon(won: number): string {
  return `${Math.round(won).toLocaleString("ko-KR")}원`;
}

/** 지금 출발하면 도착하는 시각 → "오후 3:52 도착" */
export function formatEta(durationSec: number, now: Date = new Date(), timeZone?: string): string {
  const eta = new Date(now.getTime() + durationSec * 1000);
  const t = new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", hour12: true, timeZone }).format(eta);
  return `${t} 도착`;
}

/** 두 경로 중 더 빠른 쪽과 분 차이. 1분 미만 차이면 null */
export function fasterOf(results: RouteResult[]): { provider: Provider; minutes: number } | null {
  if (results.length !== 2) return null;
  const [a, b] = results;
  const diffMin = Math.round(Math.abs(a.durationSec - b.durationSec) / 60);
  if (diffMin < 1) return null;
  return { provider: a.durationSec < b.durationSec ? a.provider : b.provider, minutes: diffMin };
}
