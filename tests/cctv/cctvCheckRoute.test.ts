import { afterEach, describe, expect, it, vi } from "vitest";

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
});
