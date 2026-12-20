// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAVED_PLACES } from "@/lib/place/savedPlaces";
import type { Place } from "@/lib/shared/types";

const place = (id: string): Place => ({ id, name: id, address: "", lng: 127, lat: 37 });

afterEach(() => vi.restoreAllMocks());

describe("useSavedPlaces 저장소가 막힐 때", () => {
  it("메모리로 바꿀 때 다른 탭에서 바뀐 즐겨찾기를 새로 읽어 온다", async () => {
    vi.resetModules();
    const { useSavedPlaces } = await import("@/lib/place/useSavedPlaces");
    const { result } = renderHook(() => useSavedPlaces());
    act(() => result.current.toggleFavorite(place("a")));
    // 다른 탭이 즐겨찾기를 바꿈
    localStorage.setItem(SAVED_PLACES.favoriteKey, JSON.stringify([place("a"), place("b")]));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    act(() => result.current.rememberRecent(place("r")));
    expect(result.current.recent.map((p) => p.id)).toEqual(["r"]);
    expect(result.current.favorites.map((p) => p.id)).toEqual(["a", "b"]);
  });
});
