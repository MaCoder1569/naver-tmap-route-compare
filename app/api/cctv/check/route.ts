/**
 * ITS CCTV 점검 (2026-12-09): 배포에서 ITS 가 왜 느린지·응답이 어떤 모양인지 브라우저로 열어 확인한다.
 * GET /api/cctv/check?size=0.1&type=ex → ITS 1회 호출, 걸린 시간과 응답 요약만 (키·영상 주소의 경로·토큰은 숨김).
 * 경부고속도로 서울~수원 근처 상자. 한 번에 ITS 1건을 쓰므로 IP당 분당 6회.
 */
import { CCTV_FEATURE } from "@/lib/shared/config";
import { MissingEnvError } from "@/lib/server/env";
import { fetchItsCctv } from "@/lib/server/providers/its";
import { RateLimiter, clientIp } from "@/lib/server/rateLimit";
import type { LngLat } from "@/lib/shared/types";

export const maxDuration = 30;

const limiter = new RateLimiter(6, 60_000);
const CENTER: LngLat = [127.05, 37.4];

const KNOWN_EXT = new Set(["m3u8", "mp4", "ts", "jpg", "jpeg", "png", "mjpg", "mjpeg", "flv", "html", "jsp", "do"]);

function summarize(raw: unknown) {
  const obj = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
  const container = obj && typeof obj.response === "object" && obj.response ? (obj.response as Record<string, unknown>) : obj;
  const data = container?.data;
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  const first = rows[0] && typeof rows[0] === "object" ? (rows[0] as Record<string, unknown>) : null;
  const url = first ? String(first.cctvurl ?? first.CCTVURL ?? "") : "";
  let urlShape = "";
  try {
    const u = new URL(url);
    const ext = /\.([a-z0-9]{2,5})$/i.exec(u.pathname)?.[1]?.toLowerCase() ?? "";
    urlShape = `${u.protocol}//${u.host}/… (${KNOWN_EXT.has(ext) ? ext : "확장자 없음"})`;
  } catch {
    urlShape = url ? "주소 형식 아님" : "";
  }
  return {
    topKeys: obj ? Object.keys(obj) : typeof raw,
    containerKeys: container ? Object.keys(container) : null,
    count: rows.length,
    firstRowKeys: first ? Object.keys(first) : null,
    firstName: first ? String(first.cctvname ?? first.CCTVNAME ?? "") : null,
    firstFormat: first ? String(first.cctvformat ?? first.CCTVFORMAT ?? "") : null,
    firstType: first ? String(first.cctvtype ?? first.CCTVTYPE ?? "") : null,
    firstCoord: first ? [first.coordx ?? first.COORDX, first.coordy ?? first.COORDY] : null,
    urlShape,
  };
}

export async function GET(request: Request) {
  // CCTV 기능을 꺼 둔 동안은 ITS 를 부르지 않는다 (CCTV_FEATURE, 2026-12-18)
  if (!CCTV_FEATURE.enabled) return Response.json({ error: "CCTV 기능을 꺼 두었어요." }, { status: 404 });
  if (!limiter.check(clientIp(request)).allowed) return Response.json({ error: "1분 뒤 다시 열어 주세요." }, { status: 429 });
  const q = new URL(request.url).searchParams;
  const size = Math.min(Math.max(Number(q.get("size")) || 0.1, 0.01), 1);
  const type = q.get("type") === "its" ? "its" : "ex";
  const half = size / 2;
  const box: [LngLat, LngLat] = [
    [CENTER[0] - half, CENTER[1] - half],
    [CENTER[0] + half, CENTER[1] + half],
  ];
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const raw = await fetchItsCctv(box, type, controller.signal);
    return Response.json({ ok: true, type, size, ms: Date.now() - started, ...summarize(raw) });
  } catch (e) {
    if (e instanceof MissingEnvError) return Response.json({ ok: false, error: "ITS_API_KEY 없음" }, { status: 503 });
    const aborted = controller.signal.aborted;
    return Response.json(
      { ok: false, type, size, ms: Date.now() - started, error: aborted ? "25초 안에 응답 없음" : e instanceof Error ? e.message : String(e) },
      { status: 502 },
    );
  } finally {
    clearTimeout(timer);
  }
}
