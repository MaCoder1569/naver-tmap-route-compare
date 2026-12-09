/**
 * 브라우저 현재 위치 (2026-11-27 사용자: "현재 위치가 느림").
 * - 2분 안에 잡은 위치는 다시 쓴다 (브라우저 캐시 maximumAge + 이 모듈의 마지막 위치).
 * - 위치 권한을 이미 허락했으면 화면을 열 때 미리 잡아 두어(warmUpLocation), 버튼을 누르면 바로 쓴다.
 * - 2026-12-09 사용자(삼성 인터넷): "두세 번 눌러야 되고, 한참 기다리다 위치 권한이 필요하다고 뜸".
 *   원인: 와이파이·기지국 위치(enableHighAccuracy: false)만 물었는데, 휴대폰 설정에 따라(와이파이 꺼짐,
 *   Google 위치 정확도 꺼짐 등) 이 방식이 10초 동안 답을 못 해 시간 초과가 났고, 모든 실패를 "권한 필요"로
 *   보여 줬다. 두 번째 누를 때는 그사이 휴대폰이 위치를 잡아 둬서 됐다.
 *   → 빠른 위치(와이파이·기지국)와 GPS 위치를 **같이** 묻고 먼저 오는 것을 쓴다. 권한 거부만 "권한 필요"로,
 *     시간 초과·위치 없음은 "다시 눌러 달라"로 나눠 보여 준다.
 */
export type Locate = () => Promise<{ lng: number; lat: number }>;

export const LOCATION = {
  /** 이 시간 안에 잡은 위치는 다시 쓴다 */
  reuseMs: 120_000,
  /** 빠른 위치(와이파이·기지국)를 기다리는 시간 */
  coarseTimeoutMs: 8_000,
  /** GPS 위치를 기다리는 시간. 이 시간이 지나도 둘 다 못 잡으면 오류 */
  timeoutMs: 15_000,
} as const;

export const LOCATION_MESSAGES = {
  unsupported: "이 브라우저는 위치를 지원하지 않아요.",
  denied: "위치 권한이 필요해요. 브라우저 설정에서 이 사이트의 위치 권한을 허용해 주세요.",
  failed: "위치를 잡지 못했어요. 잠시 뒤 다시 눌러 주세요.",
} as const;

/** GeolocationPositionError.PERMISSION_DENIED (테스트에서 navigator를 바꿔도 쓰게 숫자로) */
const PERMISSION_DENIED = 1;

type Fix = { lng: number; lat: number; at: number };

class LocateError extends Error {
  constructor(readonly denied: boolean) {
    super(denied ? LOCATION_MESSAGES.denied : LOCATION_MESSAGES.failed);
  }
}

/** 진행 중이거나 마지막으로 잡은 위치. 나이는 브라우저가 준 측위 시각(timestamp)으로 잰다 */
let last: { startedAt: number; promise: Promise<Fix>; fixAt?: number } | null = null;

function ask(geo: Geolocation, highAccuracy: boolean): Promise<Fix> {
  return new Promise((resolve, reject) => {
    geo.getCurrentPosition(
      (pos) =>
        resolve({
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
          at: Number.isFinite(pos.timestamp) ? pos.timestamp : Date.now(),
        }),
      (err) => reject(new LocateError(err?.code === PERMISSION_DENIED)),
      {
        enableHighAccuracy: highAccuracy,
        timeout: highAccuracy ? LOCATION.timeoutMs : LOCATION.coarseTimeoutMs,
        maximumAge: LOCATION.reuseMs,
      },
    );
  });
}

/** 빠른 위치와 GPS 위치를 같이 묻고 먼저 잡힌 것을 쓴다. 권한 거부면 바로, 둘 다 실패하면 오류 */
function requestPosition(): Promise<Fix> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.reject(new Error(LOCATION_MESSAGES.unsupported));
  }
  const geo = navigator.geolocation;
  const tries = [ask(geo, false), ask(geo, true)];
  return new Promise((resolve, reject) => {
    let failed = 0;
    for (const t of tries) {
      t.then(resolve, (e: LocateError) => {
        failed += 1;
        if (e.denied) reject(e);
        else if (failed === tries.length) reject(e);
      });
    }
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
