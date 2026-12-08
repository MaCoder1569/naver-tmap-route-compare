import { vi } from "vitest";
import type { MapAdapter } from "@/components/map/MapAdapter";
import type { CreateAdapter } from "@/components/map/MapView";

export function mockAdapter() {
  const adapter = {
    drawRoute: vi.fn(),
    removeRoute: vi.fn(),
    addMarker: vi.fn(),
    removeMarker: vi.fn(),
    fitBounds: vi.fn(),
    panTo: vi.fn(),
    openPopup: vi.fn(),
    closePopup: vi.fn(),
    getZoom: vi.fn(() => 14),
    onZoomChange: vi.fn(() => () => {}),
    destroy: vi.fn(),
  } satisfies MapAdapter;
  const create: CreateAdapter = async () => ({ adapter });
  return { adapter, create };
}
