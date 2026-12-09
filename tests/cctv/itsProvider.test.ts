import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { connectErrorCode, fetchItsCctv } from "@/lib/server/providers/its";

const bbox: [[number, number], [number, number]] = [
  [127.0, 37.3],
  [127.1, 37.4],
];

describe("fetchItsCctv 오류 메시지 (키를 드러내지 않는다)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("연결 실패는 원인 코드만 담는다", async () => {
    vi.stubEnv("ITS_API_KEY", "secret-key-123");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } });
    }));
    const err = await fetchItsCctv(bbox, "ex").catch((e: Error) => e);
    expect(String(err)).toContain("국가교통정보센터에 연결하지 못했어요 (UND_ERR_CONNECT_TIMEOUT)");
    expect(String(err)).not.toContain("secret-key-123");
  });

  it("JSON 이 아닌 응답은 앞부분을 보여 주되 키는 가린다", async () => {
    vi.stubEnv("ITS_API_KEY", "secret-key-123");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<error>invalid key secret-key-123</error>", { status: 200 })));
    const err = await fetchItsCctv(bbox, "ex").catch((e: Error) => e);
    expect(String(err)).toContain("<error>invalid key ***</error>");
    expect(String(err)).not.toContain("secret-key-123");
  });

  it("connectErrorCode 는 대문자 코드만", () => {
    expect(connectErrorCode({ cause: { code: "ECONNRESET" } })).toBe("ECONNRESET");
    expect(connectErrorCode({ cause: { code: "https://x?apiKey=1" } })).toBe("");
    expect(connectErrorCode(null)).toBe("");
  });
});
