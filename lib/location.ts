/**
 * 브라우저 현재 위치 (2026-11-27 사용자: "현재 위치가 느림").
 * - GPS 정밀 측위(enableHighAccuracy)는 휴대폰에서 몇 초씩 걸려서 쓰지 않는다. 출발지·주변 5km 조회에는
 *   와이파이·기지국 위치(수십 m)로 충분하다.
 * - 2분 안에 잡은 위치는 다시 쓴다 (브라우저 캐시 maximumAge + 이 모듈의 마지막 위치).
 * - 위치 권한을 이미 허락했으면 화면을 열 때 미리 잡아 두어(warmUpLocation), 버튼을 누르면 바로 쓴다.
 */
export type Locate = () => Promise<{ lng: number; lat: number }>;

export const LOCATION = {
  /** 이 시간 안에 잡은 위치는 다시 쓴다 */
  reuseMs: 120_000,
  /** 위치를 못 잡으면 이 시간 뒤 오류 */
  timeoutMs: 10_000,
} as const;

let last: { at: number; promise: Promise<{ lng: number; lat: number }> } | null = null;

function requestPosition(): Promise<{ lng: number; lat: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("이 브라우저는 위치를 지원하지 않아요."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lng: pos.coords.longitude, lat: pos.coords.latitude }),
      () => reject(new Error("위치 권한이 필요해요.")),
      { enableHighAccuracy: false, timeout: LOCATION.timeoutMs, maximumAge: LOCATION.reuseMs },
    );
  });
}

export const browserLocate: Locate = () => {
  const now = Date.now();
  if (last && now - last.at < LOCATION.reuseMs) return last.promise;
  const promise = requestPosition();
  last = { at: now, promise };
  // 실패한 요청은 다시 쓰지 않는다
  promise.catch(() => {
    if (last?.promise === promise) last = null;
  });
  return promise;
};

/**
 * 위치 권한이 이미 "허용"이면 미리 위치를 잡고 onReady 로 넘긴다 (이름 찾기도 미리 해 두게).
 * 권한을 아직 안 물었으면 아무것도 하지 않는다 (화면을 열자마자 권한 창이 뜨지 않게).
 */
export async function warmUpLocation(onReady?: (p: { lng: number; lat: number }) => void): Promise<void> {
  try {
    if (typeof navigator === "undefined" || !navigator.permissions?.query || !navigator.geolocation) return;
    const status = await navigator.permissions.query({ name: "geolocation" as PermissionName });
    if (status.state !== "granted") return;
    const p = await browserLocate();
    onReady?.(p);
  } catch {
    // 미리 잡기는 실패해도 그만 (버튼을 누르면 다시 시도)
  }
}

/** 테스트용 */
export function resetLocationCache(): void {
  last = null;
}
