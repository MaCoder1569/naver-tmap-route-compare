/** 브라우저 → /api/reverse (현재 위치 좌표 → 장소 이름). 실패하면 null 이라 화면은 "현재 위치" 그대로. */
export interface PlaceName {
  name: string;
  address: string;
}

export type ReverseLookup = (lng: number, lat: number) => Promise<PlaceName | null>;

/** 같은 자리(소수 4자리, 약 10m)는 이번 화면에서 다시 묻지 않는다 (미리 찾아 둔 이름을 버튼에서 바로 쓰게) */
const memo = new Map<string, Promise<PlaceName | null>>();
const MEMO_MAX = 20;

export const fetchReverse: ReverseLookup = (lng, lat) => {
  const key = `${lng.toFixed(4)},${lat.toFixed(4)}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const p = requestReverse(lng, lat);
  if (memo.size >= MEMO_MAX) memo.delete(memo.keys().next().value!);
  memo.set(key, p);
  // 못 찾았으면(일시 오류일 수 있음) 다음에 다시 묻는다
  void p.then((v) => {
    if (v === null && memo.get(key) === p) memo.delete(key);
  });
  return p;
};

async function requestReverse(lng: number, lat: number): Promise<PlaceName | null> {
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
}
