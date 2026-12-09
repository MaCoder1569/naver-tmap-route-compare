import { describe, expect, it } from "vitest";
import { endpointPinHtml, PIN_COLORS, waypointPinHtml } from "@/components/map/pins";

describe("출발·도착·경유지 핀", () => {
  it("출발은 초록, 도착은 빨강 물방울 핀에 글자", () => {
    const o = endpointPinHtml("origin");
    const d = endpointPinHtml("destination");
    expect(o).toContain(">출발<");
    expect(o).toContain(PIN_COLORS.origin);
    expect(d).toContain(">도착<");
    expect(d).toContain(PIN_COLORS.destination);
  });

  it("뾰족한 끝이 좌표를 가리키도록 아래 가운데 기준으로 옮긴다", () => {
    expect(endpointPinHtml("origin")).toContain("translate(-50%,-100%)");
    expect(waypointPinHtml(3)).toContain("translate(-50%,-100%)");
  });

  it("경유지는 번호 핀", () => {
    expect(waypointPinHtml(2)).toContain(">2<");
    expect(waypointPinHtml(2)).toContain(PIN_COLORS.waypoint);
  });
});
