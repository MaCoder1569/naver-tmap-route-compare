"use client";
/** 지도 "내 위치" 점 상태. 위치·나침반 처리는 myLocation.ts, 그리기는 MapView. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { LngLat } from "@/lib/shared/types";
import { askCompass, headingChanged, watchCompass, watchMyLocation, whenLocationGranted, type MyFix } from "./myLocation";

export interface MyLocationState {
  position: LngLat;
  /** 북쪽 0°, 시계 방향. 모르면 null (부채꼴 없이 점만) */
  heading: number | null;
}

/** 이 거리(도) 안에서 움직이면 다시 그리지 않는다 (약 2m) */
const MOVE_EPS_DEG = 0.00002;
/** 안내 문구를 보여 주는 시간 */
const MESSAGE_MS = 3500;

export function useMyLocation(onLocated: (p: LngLat) => void) {
  const [me, setMe] = useState<MyLocationState | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const stops = useRef<(() => void)[]>([]);
  const watching = useRef(false);
  const gps = useRef<MyFix | null>(null);
  const compass = useRef<number | null>(null);
  const shown = useRef<MyLocationState | null>(null);
  const panNext = useRef(false);
  const onLocatedRef = useRef(onLocated);
  useEffect(() => {
    onLocatedRef.current = onLocated;
  }, [onLocated]);

  const publish = useCallback(() => {
    const f = gps.current;
    if (!f) return;
    const next: MyLocationState = { position: [f.lng, f.lat], heading: compass.current ?? f.heading };
    const prev = shown.current;
    const moved =
      !prev ||
      Math.abs(prev.position[0] - next.position[0]) > MOVE_EPS_DEG ||
      Math.abs(prev.position[1] - next.position[1]) > MOVE_EPS_DEG;
    if (moved || headingChanged(prev?.heading ?? null, next.heading)) {
      shown.current = next;
      setMe(next);
    }
    if (panNext.current) {
      panNext.current = false;
      setLocating(false);
      onLocatedRef.current(next.position);
    }
  }, []);

  const flash = useCallback((text: string) => {
    setMessage(text);
    const t = setTimeout(() => setMessage(null), MESSAGE_MS);
    stops.current.push(() => clearTimeout(t));
  }, []);

  const start = useCallback(() => {
    if (watching.current) return;
    watching.current = true;
    let stopCompass = () => {};
    let stopped = false;
    const stopGps = watchMyLocation(
      (f) => {
        gps.current = f;
        publish();
      },
      (text, denied) => {
        if (panNext.current) {
          panNext.current = false;
          setLocating(false);
          flash(text);
        }
        if (denied) {
          // 거부되면 다음 버튼 누름에 다시 묻도록 멈춘다
          watching.current = false;
          stopped = true;
          stopGpsLater();
          stopCompass();
          gps.current = null;
          shown.current = null;
          setMe(null);
        }
      },
    );
    // 오류가 watchPosition 안에서 바로 불려도 멈출 수 있게
    function stopGpsLater() {
      queueMicrotask(() => stopGps());
    }
    if (stopped) return;
    stopCompass = watchCompass((deg) => {
      compass.current = deg;
      publish();
    });
    stops.current.push(stopGps, stopCompass);
  }, [flash, publish]);

  useEffect(() => {
    const stopPerm = whenLocationGranted(start);
    const list = stops.current;
    return () => {
      stopPerm();
      list.forEach((s) => s());
      list.length = 0;
      watching.current = false;
    };
  }, [start]);

  /** 지도 위치 버튼: 권한을 묻고(필요하면), 위치를 잡으면 그곳으로 지도를 옮긴다 */
  const locate = useCallback(() => {
    void askCompass();
    if (gps.current) {
      onLocatedRef.current([gps.current.lng, gps.current.lat]);
      return;
    }
    panNext.current = true;
    setLocating(true);
    start();
  }, [start]);

  return { me, message, locating, locate };
}
