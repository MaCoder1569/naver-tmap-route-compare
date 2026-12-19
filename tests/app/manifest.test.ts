import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

// 2026-12-19 사용자: 크롬으로 설치한 앱에서 위 주소 줄을 없애 달라고 함
describe("웹앱 설치 정보 (manifest)", () => {
  it("주소 줄 없이 앱처럼 열리고, 크롬 설치에 필요한 192·512 아이콘이 있다", () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/");
    expect(m.scope).toBe("/");
    const sizes = (m.icons ?? []).map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
  });
});
