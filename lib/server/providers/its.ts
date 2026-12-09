/** 국가교통정보센터(ITS) CCTV 클라이언트 (서버 전용). 파라미터는 CCTV_SEARCH 의 검증 전 가정을 따른다. */
import "server-only";
import { CCTV_SEARCH, ENDPOINTS } from "@/lib/shared/config";
import { getServerEnv } from "@/lib/server/env";
import { readJson } from "@/lib/server/providers/http";
import type { LngLat } from "@/lib/shared/types";

export type ItsRoadType = (typeof CCTV_SEARCH.roadTypes)[number];

/** 경계 상자 안의 CCTV 목록 (원본 응답) */
export async function fetchItsCctv(
  [[minLng, minLat], [maxLng, maxLat]]: [LngLat, LngLat],
  roadType: ItsRoadType,
  signal?: AbortSignal,
): Promise<unknown> {
  const params = new URLSearchParams({
    apiKey: getServerEnv("ITS_API_KEY"),
    type: roadType,
    cctvType: CCTV_SEARCH.cctvType,
    minX: minLng.toFixed(4),
    maxX: maxLng.toFixed(4),
    minY: minLat.toFixed(4),
    maxY: maxLat.toFixed(4),
    getType: "json",
  });
  let res: Response;
  try {
    res = await fetch(`${ENDPOINTS.itsCctv.url}?${params}`, { signal, cache: "no-store" });
  } catch (e) {
    if (signal?.aborted) throw e;
    // 연결 자체가 안 될 때(차단·인증서·DNS) 원인 코드만 남긴다. 주소에는 키가 있어 메시지에 넣지 않는다
    const code = connectErrorCode(e);
    console.error(`[its] 연결 실패${code ? ` (${code})` : ""}`);
    throw new Error(`국가교통정보센터에 연결하지 못했어요${code ? ` (${code})` : ""}.`);
  }
  const text = await res.text();
  try {
    return await readJson(new Response(text, { status: res.status }), "국가교통정보센터");
  } catch (e) {
    // JSON 이 아니면(키 오류 안내가 XML·HTML 로 올 수 있음) 앞부분을 보여 원인을 알 수 있게. 키는 가린다
    const snippet = text.split(params.get("apiKey") ?? "").join("***").replace(/\s+/g, " ").trim().slice(0, 120);
    if (snippet && e instanceof Error && e.message.includes("JSON이 아닙니다")) throw new Error(`${e.message} ${snippet}`);
    throw e;
  }
}

/** fetch 실패 원인 코드 (undici 는 cause 에 code 를 담는다) */
export function connectErrorCode(e: unknown): string {
  const cause = (e as { cause?: { code?: unknown } } | null)?.cause;
  const code = cause?.code ?? (e as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? code : "";
}
