/** 오피넷 클라이언트 (서버 전용): 반경 내 주유소, 전국 평균가. 좌표 KATEC 변환은 lib/shared/geo.ts 에서만 한다. */
import "server-only";
import { ENDPOINTS, OPINET_FUEL_CODES, STATION_SEARCH } from "@/lib/shared/config";
import { getServerEnv } from "@/lib/server/env";
import { wgs84ToKatec } from "@/lib/shared/geo";
import { readJson } from "@/lib/server/providers/http";
import type { FuelType, LngLat } from "@/lib/shared/types";

export async function fetchOpinetAround(center: LngLat, fuel: FuelType, signal?: AbortSignal): Promise<unknown> {
  const [x, y] = wgs84ToKatec(center);
  const params = new URLSearchParams({
    code: getServerEnv("OPINET_KEY"),
    out: "json",
    x: x.toFixed(1),
    y: y.toFixed(1),
    radius: String(STATION_SEARCH.searchRadiusM),
    prodcd: OPINET_FUEL_CODES[fuel],
    sort: "1",
  });
  const res = await fetch(`${ENDPOINTS.opinetAround.url}?${params}`, { signal, cache: "no-store" });
  return readJson(res, "오피넷");
}

export async function fetchOpinetAvgAll(signal?: AbortSignal): Promise<unknown> {
  const params = new URLSearchParams({ code: getServerEnv("OPINET_KEY"), out: "json" });
  const res = await fetch(`${ENDPOINTS.opinetAvgAll.url}?${params}`, { signal, cache: "no-store" });
  return readJson(res, "오피넷");
}
