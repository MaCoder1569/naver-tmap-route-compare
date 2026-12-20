import { afterEach } from "vitest";

// jsdom 테스트끼리 최근 검색·즐겨찾기(localStorage)가 이어지지 않게
afterEach(() => {
  if (typeof window !== "undefined") window.localStorage?.clear();
});
