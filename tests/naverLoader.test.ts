// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadNaverMaps, onNaverAuthFailure, resetNaverMapsLoader } from "@/components/map/NaverMapAdapter";

afterEach(() => {
  resetNaverMapsLoader();
  delete window.naver;
  delete window.navermap_authFailure;
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});

const lastScript = () => document.head.querySelector("script") as HTMLScriptElement;

describe("loadNaverMaps", () => {
  it("스크립트 로딩 뒤에 온 인증 실패도 구독자에게 알린다", async () => {
    const p = loadNaverMaps("id");
    window.naver = { maps: { ok: true } };
    lastScript().onload!(new Event("load"));
    await expect(p).resolves.toEqual({ ok: true });
    const cb = vi.fn();
    onNaverAuthFailure(cb);
    window.navermap_authFailure!();
    expect(cb).toHaveBeenCalledTimes(1);
    // 이미 실패했으면 바로 알리고, 다시 불러도 실패
    const late = vi.fn();
    onNaverAuthFailure(late);
    expect(late).toHaveBeenCalledTimes(1);
    await expect(loadNaverMaps("id")).rejects.toThrow(/인증/);
  });

  it("로딩 중 인증 실패면 reject", async () => {
    const p = loadNaverMaps("id");
    window.navermap_authFailure!();
    await expect(p).rejects.toThrow(/인증/);
  });
});
