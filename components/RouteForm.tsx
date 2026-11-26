"use client";
/**
 * M4 장소 입력 화면: 출발·도착 입력(자동완성), 현재 위치, 스왑, 비교 버튼.
 * 비교 결과(카드·지도)는 M5에서 이 자리에 붙인다.
 */
import { useRef, useState, type ReactNode } from "react";
import { PROVIDER_COLORS } from "@/lib/config";
import BrandTitle from "./BrandTitle";
import { fetchReverse, type ReverseLookup } from "@/lib/reverseGeocodeClient";
import { fetchPlaces, usePlaceSearch, type PlaceFetcher } from "@/lib/usePlaceSearch";
import type { Place } from "@/lib/types";

type Field = "origin" | "destination";

const LABEL: Record<Field, string> = { origin: "출발", destination: "도착" };

export const CURRENT_LOCATION_ID = "current";
export const CURRENT_LOCATION_NAME = "현재 위치";

export type Locate = () => Promise<{ lng: number; lat: number }>;

export const browserLocate: Locate = () =>
  new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("이 브라우저는 위치를 지원하지 않아요."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lng: pos.coords.longitude, lat: pos.coords.latitude }),
      () => reject(new Error("위치 권한이 필요해요.")),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });

export interface RouteFormProps {
  fetcher?: PlaceFetcher;
  locate?: Locate;
  /** 현재 위치 좌표 → 장소 이름 (예: "헬리오시티"). 못 찾으면 "현재 위치" 그대로 */
  reverse?: ReverseLookup;
  onCompare?: (origin: Place, destination: Place) => void;
  /** 출발·도착 선택이 바뀔 때 (비교 결과를 지우는 용도) */
  onPlacesChange?: () => void;
  /** 비교 결과 영역 (있으면 안내 문구 대신 보여준다) */
  result?: ReactNode;
}

export default function RouteForm({
  fetcher = fetchPlaces,
  locate = browserLocate,
  reverse = fetchReverse,
  onCompare,
  onPlacesChange,
  result,
}: RouteFormProps) {
  const [places, setPlaces] = useState<Record<Field, Place | null>>({ origin: null, destination: null });
  const [texts, setTexts] = useState<Record<Field, string>>({ origin: "", destination: "" });
  const [active, setActive] = useState<Field | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  // 현재 위치를 다시 누르면 앞서 보낸 이름 찾기 응답은 버린다
  const locateSeq = useRef(0);

  // 선택된 장소 이름과 다른 글자를 입력 중일 때만 검색
  const activeQuery = active && texts[active] !== places[active]?.name ? texts[active] : null;
  const search = usePlaceSearch(activeQuery, fetcher);

  const ready = places.origin !== null && places.destination !== null;

  function edit(field: Field, value: string) {
    // 장소를 직접 넣기 시작하면 현재 위치 오류 문구는 지운다 (2026-11-26 사용자 제보)
    setLocateError(null);
    setTexts((t) => ({ ...t, [field]: value }));
    if (places[field]) onPlacesChange?.();
    setPlaces((p) => ({ ...p, [field]: null }));
    setActive(field);
  }

  function select(field: Field, place: Place) {
    setLocateError(null);
    onPlacesChange?.();
    setPlaces((p) => ({ ...p, [field]: place }));
    setTexts((t) => ({ ...t, [field]: place.name }));
    setActive(null);
  }

  function clear(field: Field) {
    edit(field, "");
  }

  function swap() {
    setLocateError(null);
    onPlacesChange?.();
    setPlaces((p) => ({ origin: p.destination, destination: p.origin }));
    setTexts((t) => ({ origin: t.destination, destination: t.origin }));
    setActive(null);
  }

  async function useCurrentLocation() {
    const seq = ++locateSeq.current;
    setLocating(true);
    setLocateError(null);
    try {
      const { lng, lat } = await locate();
      const here: Place = { id: CURRENT_LOCATION_ID, name: CURRENT_LOCATION_NAME, address: "", lng, lat };
      select("origin", here);
      setLocating(false);
      // 바로 "현재 위치"로 채우고, 이름을 찾으면 바꿔 단다 (2026-11-26 사용자 요청). 그 사이 출발지를 바꿨으면 두고,
      // 못 찾으면 "현재 위치" 그대로 (장애 격리)
      const found = await reverse(lng, lat);
      if (!found || seq !== locateSeq.current) return;
      const named: Place = { ...here, name: found.name, address: found.address };
      setPlaces((p) => (p.origin === here ? { ...p, origin: named } : p));
      setTexts((t) => (t.origin === CURRENT_LOCATION_NAME ? { ...t, origin: found.name } : t));
    } catch (e) {
      setLocateError(e instanceof Error ? e.message : String(e));
    } finally {
      setLocating(false);
    }
  }

  function compare() {
    if (!places.origin || !places.destination) return;
    setLocateError(null);
    setActive(null);
    onCompare?.(places.origin, places.destination);
  }

  const showResults = active !== null && activeQuery !== null && search.searched;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 md:max-w-2xl flex-col bg-white text-[#111827]">
      <header className="px-5 pt-4 pb-3">
        <BrandTitle />
      </header>

      <section className="px-4">
        <div className="flex items-center gap-2 rounded-2xl bg-[#f3f4f6] p-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {(["origin", "destination"] as const).map((field) => (
              <div
                key={field}
                className={`flex items-center gap-2 rounded-xl bg-white px-3 py-2 ${
                  active === field ? "outline-2 outline-[#111827]" : ""
                }`}
              >
                <span
                  aria-hidden
                  className={`h-2.5 w-2.5 shrink-0 rounded-full border-2 border-[#111827] ${
                    field === "destination" ? "bg-[#111827]" : ""
                  }`}
                />
                <input
                  aria-label={`${LABEL[field]}지`}
                  placeholder={`${LABEL[field]}지를 입력하세요`}
                  className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#9ca3af]"
                  value={texts[field]}
                  onChange={(e) => edit(field, e.target.value)}
                  onFocus={() => setActive(field)}
                />
                {texts[field] && (
                  <button
                    type="button"
                    aria-label={`${LABEL[field]}지 지우기`}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[#4b5563] hover:bg-[#f3f4f6]"
                    onClick={() => clear(field)}
                  >
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M4 4l8 8M12 4l-8 8" />
                    </svg>
                  </button>
                )}
                {field === "origin" && !texts.origin && (
                  <button
                    type="button"
                    className="shrink-0 rounded-full border border-[#d1d5db] px-2.5 py-1 text-xs text-[#4b5563] disabled:opacity-50"
                    onClick={useCurrentLocation}
                    disabled={locating}
                  >
                    {locating ? "찾는 중…" : "현재 위치"}
                  </button>
                )}
              </div>
            ))}
          </div>
          <button
            type="button"
            aria-label="출발지와 도착지 바꾸기"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#4b5563] hover:bg-white"
            onClick={swap}
          >
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M7 3v14M7 3L4 6M7 3l3 3M13 17V3M13 17l-3-3M13 17l3-3" />
            </svg>
          </button>
        </div>
        {locateError && (
          <p role="alert" className="mt-2 px-1 text-sm text-red-600">
            {locateError}
          </p>
        )}
        <button
          type="button"
          className="mt-3 w-full rounded-xl bg-[#111827] py-3 text-base font-semibold text-white disabled:bg-[#e5e7eb] disabled:text-[#9ca3af]"
          disabled={!ready}
          onClick={compare}
        >
          검색
        </button>
      </section>

      <section className="flex-1 px-4 py-4">
        {showResults ? (
          <SearchResults
            results={search.results}
            error={search.error}
            onSelect={(p) => select(active, p)}
          />
        ) : result ? (
          result
        ) : places.origin && places.destination ? (
          <ReadyHint origin={places.origin} destination={places.destination} />
        ) : (
          <EmptyState loading={search.loading} />
        )}
      </section>
    </main>
  );
}

function SearchResults({
  results,
  error,
  onSelect,
}: {
  results: Place[];
  error: string | null;
  onSelect: (p: Place) => void;
}) {
  if (error) return <p role="alert" className="px-1 text-sm text-red-600">{error}</p>;
  if (results.length === 0) return <p className="px-1 py-6 text-center text-sm text-[#4b5563]">검색 결과가 없어요</p>;
  return (
    <div>
      <h2 className="px-1 pb-2 text-sm font-semibold text-[#4b5563]">검색 결과</h2>
      <ul className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white">
        {results.map((p) => (
          <li key={p.id} className="border-b border-[#f3f4f6] last:border-b-0">
            <button
              type="button"
              className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[#f9fafb] focus:bg-[#f3f4f6] focus:outline-none"
              onClick={() => onSelect(p)}
            >
              <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-[#9ca3af]" fill="currentColor">
                <path d="M10 2a6 6 0 00-6 6c0 4.5 6 10 6 10s6-5.5 6-10a6 6 0 00-6-6zm0 8.2a2.2 2.2 0 110-4.4 2.2 2.2 0 010 4.4z" />
              </svg>
              <span className="min-w-0">
                <span className="block truncate font-medium">{p.name}</span>
                {p.address && <span className="block truncate text-sm text-[#4b5563]">{p.address}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="px-1 pt-2 text-xs text-[#9ca3af]">TMAP 장소 검색 결과예요</p>
    </div>
  );
}

function EmptyState({ loading }: { loading: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 pt-1 text-center">
      <p className="text-sm break-keep text-[#4b5563]">
        {loading ? "검색 중…" : "출발지와 도착지를 입력하면 두 앱의 자동차 경로를 비교해요"}
      </p>
      <Legend />
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex gap-4 text-sm">
      <li className="flex items-center gap-2">
        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: PROVIDER_COLORS.naver }} />
        네이버
      </li>
      <li className="flex items-center gap-2">
        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: PROVIDER_COLORS.tmap }} />
        TMAP
      </li>
    </ul>
  );
}

function ReadyHint({ origin, destination }: { origin: Place; destination: Place }) {
  return (
    <div className="flex flex-col items-center gap-3 pt-1 text-center">
      <p className="text-base font-semibold">
        {origin.name} → {destination.name}
      </p>
      <p className="text-sm text-[#4b5563]">검색을 누르면 두 앱의 경로를 지도에 겹쳐 보여드려요</p>
      <Legend />
    </div>
  );
}
