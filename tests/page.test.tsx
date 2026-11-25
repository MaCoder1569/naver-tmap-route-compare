// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Home from "@/app/page";

afterEach(cleanup);

describe("홈 화면", () => {
  it("제목, 출발·도착 입력, 두 공급사 범례, API 기준 안내를 보여준다", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { name: "경로 비교" })).toBeDefined();
    expect(screen.getByLabelText("출발지")).toBeDefined();
    expect(screen.getByLabelText("도착지")).toBeDefined();
    expect(screen.getByText("네이버")).toBeDefined();
    expect(screen.getByText("TMAP")).toBeDefined();
    expect(screen.getByText(/API 기준 경로/)).toBeDefined();
  });
});
