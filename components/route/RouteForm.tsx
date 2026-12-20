"use client";
/**
 * M4 장소 입력 화면: 출발·경유지·도착 입력(자동완성), 현재 위치, 스왑, 비교 버튼.
 * 경유지는 네이버지도 앱처럼 + 로 추가, − 로 빼기, 왼쪽 손잡이를 끌어 순서 바꾸기 (2026-11-26 사용자, 최대 WAYPOINTS.max).
 * 비교 결과(카드·지도)는 M5에서 이 자리에 붙인다.
 */
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { PROVIDER_COLORS, WAYPOINTS } from "@/lib/shared/config";
import BrandTitle from "@/components/common/BrandTitle";
import { browserLocate, warmUpLocation, type Locate } from "@/lib/place/location";
import { fetchReverse, type ReverseLookup } from "@/lib/place/reverseGeocodeClient";
import { fetchPlaces, usePlaceSearch, type PlaceFetcher } from "@/lib/place/usePlaceSearch";
import type { Place } from "@/lib/shared/types";
import { PIN_COLORS } from "@/components/map/pins";
import { isFavorite, type FavoritePlace } from "@/lib/place/savedPlaces";
import { useSavedPlaces } from "@/lib/place/useSavedPlaces";
import SavedPlaces, { StarButton } from "@/components/route/SavedPlaces";

export const CURRENT_LOCATION_ID = "current";
export const CURRENT_LOCATION_NAME = "현재 위치";

/** 즐겨찾기 넣기·빼기 안내를 보여 주는 시간 */
const TOAST_MS = 2000;

/** 현재 위치 이름 찾기를 기다리는 최대 시간. 넘으면 "현재 위치"로 */
const REVERSE_WAIT_MS = 3000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      () => { clearTimeout(t); resolve(null); },
    );
  });
}

export { browserLocate, type Locate };

/** 입력 칸 하나 (맨 앞 = 출발, 맨 뒤 = 도착, 사이 = 경유지) */
interface Stop {
  key: string;
  place: Place | null;
  text: string;
}

type Role = "origin" | "waypoint" | "destination";

const roleAt = (i: number, count: number): Role => (i === 0 ? "origin" : i === count - 1 ? "destination" : "waypoint");

/** 입력 칸 이름 (스크린리더·테스트용). 경유지는 1부터 */
const labelAt = (i: number, count: number) => {
  const role = roleAt(i, count);
  return role === "origin" ? "출발지" : role === "destination" ? "도착지" : `경유지 ${i}`;
};

const PLACEHOLDER: Record<Role, string> = {
  origin: "출발지를 입력하세요",
  waypoint: "경유지를 입력하세요",
  destination: "도착지를 입력하세요",
};

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

/** 끄는 중인 칸(from)을 dy만큼 옮겼을 때 놓일 자리. 한 칸 높이(rowH)의 절반을 넘으면 다음 칸으로 */
export function dropIndex(from: number, dy: number, rowH: number, count: number): number {
  return Math.max(0, Math.min(count - 1, from + Math.round(dy / rowH)));
}

/**
 * 끄는 동안 다른 칸이 비켜 줄 방향. from → to로 옮기면 그 사이 칸들이 한 칸씩 밀려난다.
 * 아래로 끌면 사이 칸들이 위로(-1), 위로 끌면 아래로(+1). 상관없는 칸은 0.
 */
export function dragShift(i: number, from: number, to: number): -1 | 0 | 1 {
  if (from < to && i > from && i <= to) return -1;
  if (to < from && i >= to && i < from) return 1;
  return 0;
}

export interface RouteFormProps {
  fetcher?: PlaceFetcher;
  locate?: Locate;
  /** 현재 위치 좌표 → 장소 이름 (예: "헬리오시티"). 못 찾으면 "현재 위치" 그대로 */
  reverse?: ReverseLookup;
  /** 경유지는 순서대로, 비어 있는 경유지 칸은 빼고 넘긴다 */
  onCompare?: (origin: Place, destination: Place, waypoints: Place[]) => void;
  /** 비교 결과 영역 (있으면 안내 문구 대신 보여준다) */
  result?: ReactNode;
}

export default function RouteForm({
  fetcher = fetchPlaces,
  locate = browserLocate,
  reverse = fetchReverse,
  onCompare,
  result,
}: RouteFormProps) {
  const nextKey = useRef(2);
  const [stops, setStops] = useState<Stop[]>([
    { key: "s0", place: null, text: "" },
    { key: "s1", place: null, text: "" },
  ]);
  const [active, setActive] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  // 현재 위치를 다시 누르면 앞서 보낸 이름 찾기 응답은 버린다
  const locateSeq = useRef(0);
  // 비동기 응답 뒤에 최신 입력 칸을 보기 위해
  const stopsRef = useRef(stops);
  // 위치 권한을 이미 허락했으면 화면을 열 때 위치와 이름을 미리 찾아 둔다 (현재 위치 버튼을 바로 채우게)
  useEffect(() => {
    if (locate !== browserLocate) return;
    void warmUpLocation((p) => void reverse(p.lng, p.lat));
    // 처음 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    stopsRef.current = stops;
  }, [stops]);
  // 새로 추가한 경유지 칸은 생기자마자 입력할 수 있게 포커스
  const focusKey = useRef<string | null>(null);
  const [drag, setDrag] = useState<{ key: string; dy: number; from: number; to: number; rowH: number } | null>(
    null,
  );
  const dragStart = useRef<{ key: string; y: number; index: number; rowH: number; to: number } | null>(null);

  const count = stops.length;
  const waypointCount = count - 2;
  const activeStop = stops.find((s) => s.key === active) ?? null;

  // 선택된 장소 이름과 다른 글자를 입력 중일 때만 검색
  const activeQuery = activeStop && activeStop.text !== activeStop.place?.name ? activeStop.text : null;
  const search = usePlaceSearch(activeQuery, fetcher);

  const origin = stops[0].place;
  const destination = stops[count - 1].place;
  // 경유지 칸은 비워 두면 빼고, 글자를 넣었으면 장소를 골라야 한다
  const middle = stops.slice(1, -1);
  const ready = origin !== null && destination !== null && middle.every((s) => s.place !== null || s.text === "");
  // 글자는 있는데 장소를 안 고른 칸이 있어도 검색 버튼은 눌리게 두고, 누르면 어느 칸인지 알려 준다 (2026-11-26 사용자 제보:
  // 경유지를 넣었더니 버튼이 왜 꺼졌는지 알 수 없었음)
  const unpicked = stops.findIndex((s, i) => s.place === null && (s.text !== "" || roleAt(i, count) !== "waypoint"));
  const canPress = stops[0].text !== "" && stops[count - 1].text !== "";
  const [pickError, setPickError] = useState<string | null>(null);
  const saved = useSavedPlaces();
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const update = (key: string, patch: Partial<Stop>) =>
    setStops((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  // 입력·추가·빼기·순서 바꾸기는 아래 비교 결과를 그대로 두고, 검색을 눌러야 새 결과로 바뀐다 (2026-11-27 사용자 요청).
  // 장소를 고르는 동안만 검색 목록이 결과 자리를 잠깐 차지한다.
  function edit(key: string, value: string) {
    // 장소를 직접 넣기 시작하면 현재 위치 오류 문구는 지운다 (2026-11-26 사용자 제보)
    setLocateError(null);
    setPickError(null);
    const stop = stops.find((s) => s.key === key);
    // 고른 장소 이름과 같은 글자가 다시 들어오면(모바일 한글 입력기가 고른 뒤에 입력을 한 번 더 보내는 경우) 고른 장소를 지우지 않는다
    if (stop?.place && value === stop.place.name) {
      update(key, { text: value });
      return;
    }
    setStops((list) =>
      list.map((s) => (s.key !== key ? s : s.place && value === s.place.name ? { ...s, text: value } : { ...s, text: value, place: null })),
    );
    setActive(key);
  }

  function select(key: string, place: Place) {
    setLocateError(null);
    setPickError(null);
    update(key, { place, text: place.name });
    setActive(null);
  }

  /**
   * 즐겨찾기·최근 검색에서 고르기: 누르고 있던 칸에 넣는다. 누른 칸이 없으면 빈 칸(출발 → 도착 → 경유지 순)에,
   * 다 차 있으면 도착지를 바꾼다.
   */
  function pickSaved(place: Place) {
    const target =
      activeStop ??
      [stops[0], stops[count - 1], ...stops.slice(1, -1)].find((s) => s.place === null) ??
      stops[count - 1];
    // 즐겨찾기에서 고르면 칸에는 장소 이름(별명 아님)
    const { id, name, address, lng, lat } = place;
    select(target.key, { id, name, address, lng, lat });
  }

  function toggleFavorite(place: Place) {
    const on = isFavorite(saved.favorites, place);
    saved.toggleFavorite(place);
    setToast(on ? `즐겨찾기에서 뺐어요 · ${place.name}` : `★ 즐겨찾기에 넣었어요 · ${place.name}`);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }

  function swap() {
    setLocateError(null);
    setStops((list) => [...list].reverse());
    setActive(null);
  }

  function addWaypoint() {
    if (waypointCount >= WAYPOINTS.max) return;
    const key = `s${nextKey.current++}`;
    // 도착지 바로 앞에 새 경유지 칸
    setStops((list) => [...list.slice(0, -1), { key, place: null, text: "" }, list[list.length - 1]]);
    setActive(key);
    focusKey.current = key;
  }

  function removeWaypoint(key: string) {
    setStops((list) => list.filter((s) => s.key !== key));
    if (active === key) setActive(null);
  }

  function move(from: number, to: number) {
    const next = moveItem(stops, from, to);
    if (next === stops) return;
    setLocateError(null);
    setStops(next);
  }

  function onHandleDown(e: PointerEvent<HTMLButtonElement>, key: string, index: number) {
    const row = (e.currentTarget as HTMLElement).closest("[data-stop-row]") as HTMLElement | null;
    const rowH = (row?.offsetHeight || 40) + 4;
    dragStart.current = { key, y: e.clientY, index, rowH, to: index };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ key, dy: 0, from: index, to: index, rowH });
  }

  function onHandleMove(e: PointerEvent<HTMLButtonElement>) {
    const d = dragStart.current;
    if (!d) return;
    // 목록 밖으로 끌려 나가지 않게 첫 칸~마지막 칸 사이에서만 움직인다
    const dy = Math.max(-d.index * d.rowH, Math.min((count - 1 - d.index) * d.rowH, e.clientY - d.y));
    const to = dropIndex(d.index, dy, d.rowH, count);
    // 놓일 자리가 바뀌는 순간 살짝 진동 (지원하는 폰만)
    if (d.to !== to) navigator.vibrate?.(8);
    d.to = to;
    setDrag({ key: d.key, dy, from: d.index, to, rowH: d.rowH });
  }

  function onHandleUp() {
    const d = dragStart.current;
    dragStart.current = null;
    setDrag(null);
    if (!d) return;
    move(d.index, d.to);
  }

  async function useCurrentLocation() {
    const seq = ++locateSeq.current;
    const key = stops[0].key;
    setLocating(true);
    setLocateError(null);
    try {
      const { lng, lat } = await locate();
      // 이름(주소)을 찾을 때까지 "찾는 중…"으로 기다렸다 한 번에 채운다. 못 찾으면 "현재 위치" (2026-11-27 사용자 요청)
      const found = await withTimeout(reverse(lng, lat), REVERSE_WAIT_MS);
      if (seq !== locateSeq.current) return;
      const here: Place = found
        ? { id: CURRENT_LOCATION_ID, name: found.name, address: found.address, lng, lat }
        : { id: CURRENT_LOCATION_ID, name: CURRENT_LOCATION_NAME, address: "", lng, lat };
      // 기다리는 사이 출발 칸에 직접 입력했으면 건드리지 않는다
      const now = stopsRef.current.find((s) => s.key === key);
      if (now && !now.text) select(key, here);
    } catch (e) {
      setLocateError(e instanceof Error ? e.message : String(e));
    } finally {
      setLocating(false);
    }
  }

  function compare() {
    if (!ready || !origin || !destination) {
      if (unpicked < 0) return;
      const stop = stops[unpicked];
      setPickError(`${labelAt(unpicked, count)}: 검색 결과에서 장소를 골라 주세요`);
      // 그 칸을 다시 검색해 목록을 보여 준다
      setActive(stop.key);
      return;
    }
    setPickError(null);
    setLocateError(null);
    setActive(null);
    const waypoints = middle.map((s) => s.place).filter((p): p is Place => p !== null);
    // 최근 검색은 장소를 고를 때가 아니라 검색을 눌렀을 때만 쌓는다 (2026-12-20 사용자).
    // 출발 → 경유지 → 도착 순으로 넣어 도착지가 맨 위. 현재 위치는 넣지 않는다.
    for (const p of [origin, ...waypoints, destination]) {
      if (p.id !== CURRENT_LOCATION_ID) saved.rememberRecent(p);
    }
    onCompare?.(origin, destination, waypoints);
  }

  const showResults = activeStop !== null && activeQuery !== null && search.searched;
  // 즐겨찾기·최근 검색은 첫 화면부터 보이고(2026-12-20 사용자), 결과가 있을 때는 빈 칸을 누르고 있을 때만 결과 위에 잠깐 끼운다
  // (폼을 바꿔도 결과는 남긴다는 2026-11-27 규칙 그대로).
  // 글자를 입력하는 동안은 검색 목록 차례라 숨긴다.
  const hasSaved = saved.recent.length > 0 || saved.favorites.length > 0;
  // 결과가 뜬 뒤에는 칸을 한 번 누르기만 해도(고치지 않아도) 목록이 뜬다 (2026-12-20 사용자). 바깥을 누르면 닫힌다.
  const showSaved = hasSaved && !activeQuery && (!result || activeStop !== null);
  const savedList = (
    <div data-place-picker>
      <SavedPlaces saved={saved} onPick={pickSaved} onToggleFavorite={toggleFavorite} />
    </div>
  );
  // 입력 칸·검색 목록·즐겨찾기 목록 바깥을 누르면 고르던 칸을 놓는다 (목록이 닫히고 결과가 그대로 보임).
  // pointerdown 이 아니라 click(버블, 버튼의 onClick 다음)에 닫아야, 목록이 빠지며 아래 버튼이 밀려 올라가도 누른 버튼이 그대로 눌린다.
  // 스크롤하려고 끈 것은 click 이 아니라 닫히지 않는다.
  // 안쪽인지는 click 이 시작될 때(캡처) 본다. 버블 때 보면 누른 버튼이 그 onClick 으로 이미 사라져 있을 수 있다
  // (예: 즐겨찾기 "이름" 버튼 → 입력 칸으로 바뀜. 2026-12-20 사용자 제보: 결과가 떠 있을 때 이름 붙이기가 안 됨).
  // 리스너는 한 번만 달아 둔다. 고르던 칸이 바뀔 때마다 새로 달면, 클릭 도중(경유지 추가 등) 새로 단 리스너가
  // 캡처를 못 본 채 바깥으로 판정해 버린다.
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    let inside = false;
    const onCapture = (e: MouseEvent) => {
      inside = !!(e.target as Element | null)?.closest?.("[data-place-picker]");
    };
    const onClick = () => {
      if (!inside && activeRef.current !== null) setActive(null);
    };
    document.addEventListener("click", onCapture, true);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onCapture, true);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 md:max-w-2xl flex-col bg-white text-[#111827]">
      <header className="px-5 pt-4 pb-3">
        <BrandTitle />
      </header>

      <section className="px-4" data-place-picker>
        <div className="flex items-center gap-1 rounded-2xl bg-[#f3f4f6] p-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {stops.map((stop, i) => {
              const dragging = drag?.key === stop.key;
              const shift = drag && !dragging ? dragShift(i, drag.from, drag.to) : 0;
              // 끄는 동안에는 놓였을 때의 순서로 이름·번호를 미리 보여 준다
              const at = !drag ? i : dragging ? drag.to : i + shift;
              const role = roleAt(at, count);
              const label = labelAt(at, count);
              return (
                <div
                  key={stop.key}
                  data-stop-row
                  data-shift={shift || undefined}
                  className={`flex items-center gap-1 ${
                    dragging ? "relative z-10" : drag ? "transition-transform duration-200 ease-out" : ""
                  }`}
                  style={
                    dragging
                      ? { transform: `translateY(${drag.dy}px)` }
                      : shift
                        ? { transform: `translateY(${shift * drag!.rowH}px)` }
                        : undefined
                  }
                >
                  <button
                    type="button"
                    aria-label={`${label} 순서 바꾸기`}
                    title="끌어서 순서 바꾸기"
                    className="flex h-9 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-[#9ca3af] active:cursor-grabbing"
                    onPointerDown={(e) => onHandleDown(e, stop.key, i)}
                    onPointerMove={onHandleMove}
                    onPointerUp={onHandleUp}
                    onPointerCancel={() => {
                      dragStart.current = null;
                      setDrag(null);
                    }}
                    onLostPointerCapture={() => {
                      // 캡처를 잃으면(브라우저가 스크롤로 가져가는 등) 놓은 것으로 본다
                      if (dragStart.current) onHandleUp();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp") {
                        e.preventDefault();
                        move(i, i - 1);
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault();
                        move(i, i + 1);
                      }
                    }}
                  >
                    <svg aria-hidden viewBox="0 0 12 16" className="h-4 w-3" fill="currentColor">
                      <path d="M6 1l4 5H2zM6 15l-4-5h8z" />
                    </svg>
                  </button>
                  <div
                    className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-white px-3 py-2 ${
                      active === stop.key ? "outline-2 outline-[#111827]" : ""
                    } ${dragging ? "shadow-md" : ""}`}
                  >
                    {role === "waypoint" ? (
                      <span
                        aria-hidden
                        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold leading-none text-white"
                        style={{ backgroundColor: PIN_COLORS.waypoint }}
                      >
                        {at}
                      </span>
                    ) : (
                      <span
                        aria-hidden
                        className="mx-[3px] h-2.5 w-2.5 shrink-0 rounded-full border-[3px] bg-white"
                        style={{ borderColor: PIN_COLORS[role] }}
                      />
                    )}
                    <input
                      ref={(el) => {
                        if (el && focusKey.current === stop.key) {
                          focusKey.current = null;
                          el.focus();
                        }
                      }}
                      aria-label={label}
                      placeholder={PLACEHOLDER[role]}
                      className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#9ca3af]"
                      value={stop.text}
                      onChange={(e) => edit(stop.key, e.target.value)}
                      onFocus={() => setActive(stop.key)}
                    />
                    {stop.text && (
                      <button
                        type="button"
                        aria-label={`${label} 지우기`}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#4b5563] hover:bg-[#f3f4f6]"
                        onClick={() => edit(stop.key, "")}
                      >
                        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M4 4l8 8M12 4l-8 8" />
                        </svg>
                      </button>
                    )}
                    {role === "origin" && !stop.text && (
                      <button
                        type="button"
                        className="shrink-0 rounded-full border border-[#d1d5db] px-2.5 py-1 text-xs text-[#4b5563] disabled:opacity-50"
                        onClick={useCurrentLocation}
                        disabled={locating}
                      >
                        {locating ? "찾는 중…" : "현재 위치"}
                      </button>
                    )}
                    {role === "waypoint" && (
                      <CircleButton label={`${label} 빼기`} onClick={() => removeWaypoint(stop.key)} icon="minus" />
                    )}
                    {role === "destination" && waypointCount < WAYPOINTS.max && (
                      <CircleButton label="경유지 추가" onClick={addWaypoint} icon="plus" />
                    )}
                  </div>
                </div>
              );
            })}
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
        {waypointCount >= WAYPOINTS.max && (
          <p className="mt-1.5 px-1 text-xs text-[#6b7280]">경유지는 {WAYPOINTS.max}개까지 넣을 수 있어요</p>
        )}
        {pickError && (
          <p role="alert" className="mt-2 px-1 text-sm text-red-600">
            {pickError}
          </p>
        )}
        {locateError && (
          <p role="alert" className="mt-2 px-1 text-sm text-red-600">
            {locateError}
          </p>
        )}
        <button
          type="button"
          className="mt-3 w-full rounded-xl bg-[#111827] py-3 text-base font-semibold text-white disabled:bg-[#e5e7eb] disabled:text-[#9ca3af]"
          disabled={!canPress}
          onClick={compare}
        >
          검색
        </button>
      </section>

      <section className="flex-1 px-4 py-4">
        {showResults && activeStop ? (
          <div data-place-picker>
            <SearchResults
              results={search.results}
              error={search.error}
              onSelect={(p) => select(activeStop.key, p)}
              favorites={saved.favorites}
              onToggleFavorite={toggleFavorite}
            />
          </div>
        ) : result ? (
          // 목록을 끼우고 빼도 결과(지도 포함)가 다시 만들어지지 않게 감싸는 틀과 결과 자리는 늘 그대로 둔다
          <div className="flex flex-col gap-5">
            {showSaved && savedList}
            {result}
          </div>
        ) : ready && origin && destination ? (
          <div className="flex flex-col gap-5">
            <ReadyHint />
            {showSaved && savedList}
          </div>
        ) : showSaved ? (
          savedList
        ) : (
          <EmptyState loading={search.loading} />
        )}
      </section>
      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-6 z-50 mx-auto w-fit max-w-[calc(100%-2rem)] truncate rounded-xl bg-[#111827] px-4 py-2.5 text-sm text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </main>
  );
}

function CircleButton({ label, onClick, icon }: { label: string; onClick: () => void; icon: "plus" | "minus" }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#d1d5db] text-[#4b5563] hover:bg-[#f3f4f6]"
      onClick={onClick}
    >
      <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d={icon === "plus" ? "M8 3v10M3 8h10" : "M3 8h10"} />
      </svg>
    </button>
  );
}

function SearchResults({
  results,
  error,
  onSelect,
  favorites,
  onToggleFavorite,
}: {
  results: Place[];
  error: string | null;
  onSelect: (p: Place) => void;
  favorites: FavoritePlace[];
  onToggleFavorite: (p: Place) => void;
}) {
  if (error) return <p role="alert" className="px-1 text-sm text-red-600">{error}</p>;
  if (results.length === 0) return <p className="px-1 py-6 text-center text-sm text-[#4b5563]">검색 결과가 없어요</p>;
  return (
    <div>
      <h2 className="px-1 pb-2 text-sm font-semibold text-[#4b5563]">검색 결과</h2>
      <ul className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white">
        {results.map((p) => (
          <li key={p.id} className="flex items-center border-b border-[#f3f4f6] last:border-b-0">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 text-left hover:bg-[#f9fafb] focus:bg-[#f3f4f6] focus:outline-none"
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
            <span className="mr-1">
              <StarButton on={isFavorite(favorites, p)} onClick={() => onToggleFavorite(p)} />
            </span>
          </li>
        ))}
      </ul>
      <p className="px-1 pt-2 text-xs text-[#9ca3af]">TMAP 장소 검색 결과예요 · ☆ 누르면 즐겨찾기</p>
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

/** 검색 전 안내. 위 입력칸과 겹치는 "출발 → 도착" 줄은 뺐다 (2026-11-27 사용자). */
function ReadyHint() {
  return (
    <div className="flex flex-col items-center gap-3 pt-1 text-center">
      <p className="text-sm text-[#4b5563]">검색을 누르면 두 앱의 경로를 지도에 겹쳐 보여드려요</p>
      <Legend />
    </div>
  );
}
