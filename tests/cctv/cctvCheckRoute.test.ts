import { afterEach, describe, expect, it, vi } from "vitest";
// CCTV 기능은 지금 꺼 두었지만(CCTV_FEATURE), 다시 켤 때를 위해 켠 상태의 동작을 계속 확인한다
vi.mock("@/lib/shared/config", async (orig) => ({ ...(await orig<typeof import("@/lib/shared/config")>()), CCTV_FEATURE: { enabled: true } }));

vi.mock("server-only", () => ({}));

import { GET } from "@/app/api/cctv/check/route";

describe("GET /api/cctv/check (ITS 점검)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("걸린 시간과 응답 요약만, 키와 영상 주소 경로는 숨긴다", async () => {
    vi.stubEnv("ITS_API_KEY", "secret-key-123");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          response: { data: [{ cctvname: "[경부선] 양재", cctvformat: "HLS", coordx: 127.03, coordy: 37.46, cctvurl: "https://cctv.example/tok/abc.m3u8?k=1" }] },
        }),
      ),
    );
    const res = await GET(new Request("https://x/api/cctv/check?size=0.1&type=ex", { headers: { "x-forwarded-for": "1.1.1.1" } }));
    const json = await res.json();
    const text = JSON.stringify(json);
    expect(json.ok).toBe(true);
    expect(json.count).toBe(1);
    expect(json.firstFormat).toBe("HLS");
    expect(json.urlShape).toBe("https://cctv.example/… (m3u8)");
    expect(text).not.toContain("secret-key-123");
    expect(text).not.toContain("tok/abc");
  });

  it("확장자 없는 영상 주소는 경로 조각을 내보이지 않는다", async () => {
    vi.stubEnv("ITS_API_KEY", "secret-key-123");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ response: { data: [{ cctvurl: "https://cctv.example/live/secret-token-123" }] } })),
    );
    const res = await GET(new Request("https://x/api/cctv/check", { headers: { "x-forwarded-for": "2.2.2.2" } }));
    const json = await res.json();
    expect(json.urlShape).toBe("https://cctv.example/… (확장자 없음)");
    expect(JSON.stringify(json)).not.toContain("secret-token-123");
  });
});
