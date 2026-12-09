/**
 * 지도 위 "내 위치" 파란 점 (2026-12-09 사용자: "현재 내 위치도 지도에 찍을 수 있나?").
 * - 화면을 열자마자 권한 창을 띄우지 않는다. 권한이 이미 "허용"이거나, 사용자가 위치 버튼(지도·출발지 칸)을
 *   눌러 허용했을 때만 위치를 따라간다.
 * - 바라보는 방향(부채꼴)은 나침반(기기 방향 센서)이 있으면 그것을, 없으면 움직일 때 GPS 진행 방향을 쓴다.
 * - 위치·센서는 어떤 이유로 실패해도 점만 안 보이고 지도·경로에는 영향이 없다 (장애 격리).
 */
import { LOCATION, LOCATION_MESSAGES } from "./location";

export interface MyFix {
  lng: number;
  lat: number;
  /** 정확도 반경 (m) */
  accuracyM: number;
  /** 진행 방향 (북쪽 0°, 시계 방향). 움직이지 않으면 null */
  heading: number | null;
}

/** GeolocationPositionError.PERMISSION_DENIED */
const PERMISSION_DENIED = 1;

/**
 * 위치를 계속 따라간다. 반환 함수로 멈춘다. 권한을 아직 안 물었으면 브라우저가 권한 창을 띄운다.
 * onError 는 권한 거부·위치 없음일 때 사용자에게 보일 문구.
 */
export function watchMyLocation(onFix: (f: MyFix) => void, onError: (message: string, denied: boolean) => void): () => void {
  try {
    const geo = typeof navigator !== "undefined" ? navigator.geolocation : undefined;
    if (!geo?.watchPosition) {
      onError(LOCATION_MESSAGES.unsupported, false);
      return () => {};
    }
    const id = geo.watchPosition(
      (pos) => {
        const h = pos.coords.heading;
        const moving = (pos.coords.speed ?? 0) > 0.5;
        onFix({
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
          accuracyM: pos.coords.accuracy,
          heading: moving && h !== null && Number.isFinite(h) ? h : null,
        });
      },
      (err) => {
        const denied = err?.code === PERMISSION_DENIED;
        onError(denied ? LOCATION_MESSAGES.denied : LOCATION_MESSAGES.failed, denied);
      },
      { enableHighAccuracy: true, timeout: LOCATION.timeoutMs, maximumAge: 10_000 },
    );
    return () => {
      try {
        geo.clearWatch(id);
      } catch {
        // 이미 멈췄으면 그만
      }
    };
  } catch {
    onError(LOCATION_MESSAGES.failed, false);
    return () => {};
  }
}

/**
 * 위치 권한이 "허용"이 되면(이미 허용이었거나, 다른 버튼에서 허용하면) onGranted 를 부른다.
 * 권한 조회를 지원하지 않는 브라우저는 아무것도 하지 않는다 (지도 위치 버튼으로만 켠다).
 */
export function whenLocationGranted(onGranted: () => void): () => void {
  let alive = true;
  let status: PermissionStatus | null = null;
  const check = () => {
    if (alive && status?.state === "granted") onGranted();
  };
  try {
    navigator?.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((s) => {
        if (!alive) return;
        status = s;
        s.addEventListener?.("change", check);
        check();
      })
      .catch(() => {});
  } catch {
    // 권한 조회가 없으면 버튼으로만
  }
  return () => {
    alive = false;
    status?.removeEventListener?.("change", check);
  };
}

type OrientationEventWithCompass = DeviceOrientationEvent & { webkitCompassHeading?: number };
type OrientationCtor = { requestPermission?: () => Promise<"granted" | "denied"> };

/**
 * 나침반 방향(북쪽 0°, 시계 방향)을 onHeading 으로 넘긴다. 반환 함수로 멈춘다.
 * - 안드로이드 Chrome·삼성 인터넷: deviceorientationabsolute (권한 창 없음)
 * - iPhone Safari: webkitCompassHeading. 센서 권한은 사용자가 버튼을 누를 때만 물을 수 있어 askCompass 로 따로 묻는다.
 */
export function watchCompass(onHeading: (deg: number) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onAbsolute = (e: DeviceOrientationEvent) => {
    if (e.absolute && e.alpha !== null) onHeading((360 - e.alpha) % 360);
  };
  const onIos = (e: DeviceOrientationEvent) => {
    const h = (e as OrientationEventWithCompass).webkitCompassHeading;
    if (typeof h === "number" && Number.isFinite(h)) onHeading(h);
  };
  try {
    window.addEventListener("deviceorientationabsolute", onAbsolute as EventListener);
    window.addEventListener("deviceorientation", onIos);
  } catch {
    // 센서가 없으면 GPS 진행 방향만
  }
  return () => {
    window.removeEventListener("deviceorientationabsolute", onAbsolute as EventListener);
    window.removeEventListener("deviceorientation", onIos);
  };
}

/** iPhone: 버튼을 누른 순간에만 센서 권한을 물을 수 있다. 다른 브라우저는 할 일 없음 */
export async function askCompass(): Promise<void> {
  try {
    const ctor = (typeof window !== "undefined" ? window.DeviceOrientationEvent : undefined) as OrientationCtor | undefined;
    if (typeof ctor?.requestPermission === "function") await ctor.requestPermission();
  } catch {
    // 거부해도 위치 점은 그대로 (방향만 빠진다)
  }
}

/** 방향이 이만큼 바뀌어야 다시 그린다 (지도 마커를 너무 자주 다시 만들지 않게) */
export const HEADING_STEP_DEG = 8;

export function headingChanged(prev: number | null, next: number | null): boolean {
  if (prev === null || next === null) return prev !== next;
  const d = Math.abs(((next - prev + 540) % 360) - 180);
  return d >= HEADING_STEP_DEG;
}
