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

type Fix = { lng: number; lat: number; at: number };

/** 진행 중이거나 마지막으로 잡은 위치. 나이는 브라우저가 준 측위 시각(timestamp)으로 잰다 */
let last: { startedAt: number; promise: Promise<Fix>; fixAt?: number } | null = null;

function requestPosition(): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("이 브라우저는 위치를 지원하지 않아요."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
          at: Number.isFinite(pos.timestamp) ? pos.timestamp : Date.now(),
        }),
      () => reject(new Error("위치 권한이 필요해요.")),
      { enableHighAccuracy: false, timeout: LOCATION.timeoutMs, maximumAge: LOCATION.reuseMs },
    );
  });
}

function reusable(now: number): boolean {
  if (!last) return false;
  // 아직 찾는 중이면 그 요청을 같이 기다린다
  if (last.fixAt === undefined) return now - last.startedAt < LOCATION.timeoutMs;
  // 브라우저 캐시 위치도 측위 시각 기준으로 2분까지만 (두 캐시가 겹쳐 더 오래되지 않게)
  return now - last.fixAt < LOCATION.reuseMs;
}

export const browserLocate: Locate = async () => {
  if (!reusable(Date.now())) {
    const promise = requestPosition();
    const entry: NonNullable<typeof last> = { startedAt: Date.now(), promise };
    last = entry;
    promise.then(
      (fix) => {
        entry.fixAt = fix.at;
      },
      // 실패한 요청은 다시 쓰지 않는다
      () => {
        if (last === entry) last = null;
      },
    );
  }
  const { lng, lat } = await last!.promise;
  return { lng, lat };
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
