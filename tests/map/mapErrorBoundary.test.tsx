// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MapErrorBoundary from "@/components/map/MapErrorBoundary";

afterEach(cleanup);

function Boom() {
  useEffect(() => {
    throw new Error("지도 SDK 오류");
  }, []);
  return null;
}

describe("MapErrorBoundary", () => {
  it("지도 쪽 효과에서 난 오류를 지도 자리 안내로 바꾸고 옆 화면은 살린다", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <div>
        <p>경로 카드</p>
        <MapErrorBoundary resetKey="a">
          <Boom />
        </MapErrorBoundary>
      </div>,
    );
    expect(screen.getByText("경로 카드")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("지도를 그리지 못했어요");
    expect(screen.getByRole("alert").textContent).toContain("지도 SDK 오류");
  });
});
