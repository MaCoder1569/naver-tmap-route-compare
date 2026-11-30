// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Home from "@/app/page";
import { BRAND } from "@/lib/shared/brand";

afterEach(cleanup);

describe("홈 화면", () => {
  it("맨 위 앱 이름 제목, 출발·도착 입력, 두 공급사 범례를 보여준다", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { name: BRAND.name })).toBeDefined();
    // 제목을 누르면 처음 화면으로 새로고침 (a 태그, 전체 로드)
    expect(screen.getByRole("link", { name: BRAND.name }).getAttribute("href")).toBe("/");
    expect(screen.getByLabelText("출발지")).toBeDefined();
    expect(screen.getByLabelText("도착지")).toBeDefined();
    expect(screen.getByText("네이버")).toBeDefined();
    expect(screen.getByText("TMAP")).toBeDefined();
    expect(screen.queryByText(/API 기준 경로/)).toBeNull();
  });
});
