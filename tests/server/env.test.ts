import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MissingEnvError, SERVER_ENV_KEYS, getServerEnv, isFixtureMode } from "@/lib/server/env";

describe("lib/server/env", () => {
  it("설정된 키를 앞뒤 공백 없이 반환한다", () => {
    expect(getServerEnv("TMAP_APP_KEY", { TMAP_APP_KEY: "  abc  " })).toBe("abc");
  });

  it("비어 있거나 없는 키는 MissingEnvError", () => {
    expect(() => getServerEnv("OPINET_KEY", {})).toThrow(MissingEnvError);
    expect(() => getServerEnv("OPINET_KEY", { OPINET_KEY: " " })).toThrow(/OPINET_KEY/);
  });

  it("USE_FIXTURES=1 일 때만 픽스처 모드", () => {
    expect(isFixtureMode({ USE_FIXTURES: "1" })).toBe(true);
    expect(isFixtureMode({ USE_FIXTURES: "0" })).toBe(false);
    expect(isFixtureMode({})).toBe(false);
  });

  it(".env.example 에 모든 서버 키 이름이 있고 값은 비어 있다", () => {
    const example = readFileSync(new URL("../../.env.example", import.meta.url), "utf8");
    for (const key of SERVER_ENV_KEYS) {
      expect(example).toMatch(new RegExp(`^${key}=$`, "m"));
    }
    expect(example).not.toMatch(/^NEXT_PUBLIC_.*KEY=/m);
  });
});
