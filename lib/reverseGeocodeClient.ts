/** 브라우저 → /api/reverse (현재 위치 좌표 → 장소 이름). 실패하면 null 이라 화면은 "현재 위치" 그대로. */
export interface PlaceName {
  name: string;
  address: string;
}

export type ReverseLookup = (lng: number, lat: number) => Promise<PlaceName | null>;

export const fetchReverse: ReverseLookup = async (lng, lat) => {
  try {
    const res = await fetch(`/api/reverse?lng=${lng}&lat=${lat}`);
    if (!res.ok) return null;
    const body = (await res.json()) as { place?: { name?: unknown; address?: unknown } | null };
    const p = body.place;
    if (!p || typeof p.name !== "string" || !p.name) return null;
    return { name: p.name, address: typeof p.address === "string" ? p.address : "" };
  } catch {
    return null;
  }
};
