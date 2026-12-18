import { afterEach, describe, expect, it, vi } from "vitest";
// CCTV 기능은 지금 꺼 두었지만(CCTV_FEATURE), 다시 켤 때를 위해 켠 상태의 동작을 계속 확인한다
vi.mock("@/lib/shared/config", async (orig) => ({ ...(await orig<typeof import("@/lib/shared/config")>()), CCTV_FEATURE: { enabled: true } }));
import { POST } from "@/app/api/cctv/route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const req = (body: unknown, ip: string) =>
  new Request("http://localhost/api/cctv", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) });
const path = [
  [127.0, 37.5],
  [127.01, 37.5],
];

describe("/api/cctv", () => {
  it("ITS 키가 없으면 외부 호출 없이 503 과 안내 문구 (가짜 결과를 만들지 않는다)", async () => {
    vi.stubEnv("ITS_API_KEY", "");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const res = await POST(req({ routes: [{ provider: "naver", path }] }, "10.0.0.1"));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toContain("키가 아직 설정되지 않았어요");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("잘못된 요청은 400", async () => {
    const res = await POST(req({ routes: [] }, "10.0.0.2"));
    expect(res.status).toBe(400);
  });
});
