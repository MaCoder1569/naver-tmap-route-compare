// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import NearbySheet from "@/components/station/NearbySheet";
import type { NearbyResponse } from "@/lib/station/nearbyService";

afterEach(cleanup);

const data: NearbyResponse = {
  center: [127, 37.5],
  fuel: "diesel",
  radiusM: 5000,
  stations: Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, name: `n${i}주유소`, brand: "S-OIL", lng: 127, lat: 37.5, price: 1700 + i, distM: 100 * i })),
  fetchedAt: "2026-11-27T10:00:00Z",
};

describe("주변 목록 펼치기", () => {
  it("처음 5곳만, 펼치면 전부, 접으면 다시 5곳", () => {
    render(<NearbySheet data={data} source="here" selectedId={null} onSelect={() => {}} />);
    const rows = () => within(screen.getByRole("list")).getAllByRole("button");
    expect(rows()).toHaveLength(5);
    const more = screen.getByRole("button", { name: /나머지 3곳 펼치기/ });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(rows()).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: /^접기/ }));
    expect(rows()).toHaveLength(5);
  });

  it("5곳 이하면 버튼이 없다", () => {
    render(<NearbySheet data={{ ...data, stations: data.stations.slice(0, 5) }} source="here" selectedId={null} onSelect={() => {}} />);
    expect(screen.queryByRole("button", { name: /펼치기/ })).toBeNull();
  });
});
