import { afterEach, describe, expect, it, vi } from "vitest";
import { CCTV_CLIENT_TIMEOUT_MS, fetchCctvs } from "@/lib/cctv/useCctvs";

const body = { routes: [] };

describe("fetchCctvs 시간 제한", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("본문이 멈춰도 30초가 지나면 오류", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init: RequestInit) => ({
        ok: true,
        status: 200,
        // 머리는 왔지만 본문은 abort 될 때까지 멈춤
        text: () =>
          new Promise<string>((_, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))),
      })),
    );
    const p = fetchCctvs(body, new AbortController().signal);
    const check = expect(p).rejects.toThrow("너무 오래 걸려요");
    await vi.advanceTimersByTimeAsync(CCTV_CLIENT_TIMEOUT_MS + 1);
    await check;
  });

  it("호출한 쪽이 취소하면 본문 읽기도 멈춘다", async () => {
    let aborted = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init: RequestInit) => ({
        ok: true,
        status: 200,
        text: () =>
          new Promise<string>((_, reject) =>
            init.signal!.addEventListener("abort", () => {
              aborted = true;
              reject(new DOMException("aborted", "AbortError"));
            }),
          ),
      })),
    );
    const caller = new AbortController();
    const p = fetchCctvs(body, caller.signal);
    await Promise.resolve();
    caller.abort();
    await expect(p).rejects.toThrow();
    expect(aborted).toBe(true);
  });
});
