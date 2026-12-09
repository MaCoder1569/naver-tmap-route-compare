// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useVisibleCctvs } from "@/lib/cctv/useVisibleCctvs";
import type { MapAdapter } from "@/components/map/MapAdapter";
import type { Cctv } from "@/lib/shared/types";

// 동서 1km 간격 9곳
const cams: Cctv[] = Array.from({ length: 9 }, (_, i) => ({
  id: `c${i}`,
  name: `c${i}`,
  position: [127 + i * 0.0113, 37.5],
  roadType: "ex",
  streamUrl: "https://example.invalid/a.m3u8",
  format: "HLS",
  providers: ["tmap"],
  distAlongRouteM: i * 1000,
}));

function fakeAdapter(zoom: number, zoomOffset?: number) {
  let cb: ((z: number) => void) | null = null;
  const a = {
    getZoom: () => zoom,
    zoomOffset,
    onZoomChange: vi.fn((f: (z: number) => void) => {
      cb = f;
      return () => {
        cb = null;
      };
    }),
  } as unknown as MapAdapter;
  return { a, fire: (z: number) => cb?.(z) };
}

describe("useVisibleCctvs", () => {
  it("GL 지도는 zoomOffset 만큼 더해 256px 기준 줌으로 계산한다", () => {
    const gl = fakeAdapter(9, 1); // = 래스터 줌 10
    const { result } = renderHook(() => useVisibleCctvs(gl.a, cams, [], null));
    expect(result.current?.map((c) => c.id)).toEqual(["c0", "c5"]);
  });

  it("지도가 바뀌면 이전 지도의 줌을 쓰지 않는다", () => {
    const first = fakeAdapter(15);
    const second = fakeAdapter(10);
    const { result, rerender } = renderHook(({ a }) => useVisibleCctvs(a, cams, [], null), { initialProps: { a: first.a } });
    act(() => first.fire(15));
    expect(result.current).toHaveLength(9);
    rerender({ a: second.a });
    expect(result.current?.map((c) => c.id)).toEqual(["c0", "c5"]);
  });
});
