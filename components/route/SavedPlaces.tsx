"use client";
/**
 * 첫 화면·빈 입력 칸 아래: 즐겨찾기 칩 + 최근 검색 목록 (2026-12-20 사용자, 시안 mockups/favorites).
 * 누르면 그 칸에 바로 들어간다. 즐겨찾기 편집에서 순서 바꾸기·이름 붙이기(집·회사)·지우기.
 */
import { useRef, useState, type PointerEvent } from "react";
import type { Place } from "@/lib/shared/types";
import { SAVED_PLACES, favoriteLabel, isFavorite, type FavoritePlace } from "@/lib/place/savedPlaces";
import type { SavedPlaces as SavedPlacesApi } from "@/lib/place/useSavedPlaces";

/** "전체 삭제"를 한 번 누른 뒤 다시 누를 수 있는 시간 */
const CLEAR_CONFIRM_MS = 3000;

export interface SavedPlacesProps {
  saved: SavedPlacesApi;
  onPick: (p: Place) => void;
  /** 즐겨찾기를 넣고 뺄 때 (안내 띄우기) */
  onToggleFavorite: (p: Place) => void;
}

export default function SavedPlaces({ saved, onPick, onToggleFavorite }: SavedPlacesProps) {
  const [editingOn, setEditing] = useState(false);
  const { recent, favorites } = saved;
  // 편집 중에 즐겨찾기를 다 지우면 편집도 끝난 것으로
  const editing = editingOn && favorites.length > 0;
  if (recent.length === 0 && favorites.length === 0) return null;
  return (
    <div className="flex flex-col gap-4">
      {favorites.length > 0 && (
        <section aria-label="즐겨찾기">
          <div className="flex items-center justify-between px-1 pb-2">
            <h2 className="text-sm font-semibold text-[#4b5563]">{editing ? "즐겨찾기 편집" : "즐겨찾기"}</h2>
            <button
              type="button"
              className={`text-[13px] ${editing ? "font-semibold text-[#111827]" : "text-[#6b7280]"}`}
              onClick={() => setEditing((v) => !v)}
            >
              {editing ? "완료" : "편집"}
            </button>
          </div>
          {editing ? (
            <FavoriteEditor saved={saved} />
          ) : (
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
              {favorites.map((f) => (
                <li key={f.id} className="shrink-0">
                  <button
                    type="button"
                    title={f.alias ? `${f.alias} · ${f.name}` : f.name}
                    className="flex max-w-[11rem] items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-3 py-2 text-sm hover:bg-[#f9fafb]"
                    onClick={() => onPick(f)}
                  >
                    <span aria-hidden className="text-[#f59e0b]">★</span>
                    <span className="truncate">{favoriteLabel(f)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {!editing && recent.length > 0 && (
        <RecentList
          recent={recent}
          favorites={favorites}
          onPick={onPick}
          onToggleFavorite={onToggleFavorite}
          onForget={saved.forgetRecent}
          onClear={saved.clearRecent}
        />
      )}

      <p className="px-1 text-xs text-[#9ca3af]">
        이 기기의 이 브라우저에만 저장돼요 · 최근 검색은 {SAVED_PLACES.recentMax}곳까지
      </p>
    </div>
  );
}

function RecentList({
  recent,
  favorites,
  onPick,
  onToggleFavorite,
  onForget,
  onClear,
}: {
  recent: Place[];
  favorites: FavoritePlace[];
  onPick: (p: Place) => void;
  onToggleFavorite: (p: Place) => void;
  onForget: (p: Place) => void;
  onClear: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clear() {
    if (!confirming) {
      setConfirming(true);
      timer.current = setTimeout(() => setConfirming(false), CLEAR_CONFIRM_MS);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    setConfirming(false);
    onClear();
  }

  return (
    <section aria-label="최근 검색">
      <div className="flex items-center justify-between px-1 pb-2">
        <h2 className="text-sm font-semibold text-[#4b5563]">최근 검색</h2>
        <button
          type="button"
          className={`text-[13px] ${confirming ? "font-semibold text-red-600" : "text-[#6b7280]"}`}
          onClick={clear}
        >
          {confirming ? "한 번 더 누르면 모두 지워요" : "전체 삭제"}
        </button>
      </div>
      <ul className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white">
        {recent.map((p) => (
          <li key={p.id} className="flex items-center border-b border-[#f3f4f6] last:border-b-0">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 text-left hover:bg-[#f9fafb]"
              onClick={() => onPick(p)}
            >
              <svg aria-hidden viewBox="0 0 20 20" className="mt-1 h-4 w-4 shrink-0 text-[#9ca3af]" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="10" cy="10" r="7" />
                <path d="M10 6v4l3 2" />
              </svg>
              <span className="min-w-0">
                <span className="block truncate font-medium">{p.name}</span>
                {p.address && <span className="block truncate text-sm text-[#4b5563]">{p.address}</span>}
              </span>
            </button>
            <StarButton on={isFavorite(favorites, p)} onClick={() => onToggleFavorite(p)} />
            <button
              type="button"
              aria-label="최근 검색에서 지우기"
              className="mr-1 flex h-10 w-9 shrink-0 items-center justify-center text-[#9ca3af] hover:text-[#4b5563]"
              onClick={() => onForget(p)}
            >
              <XIcon />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 별 버튼. 이름에 장소 이름을 넣지 않는다(장소 줄 버튼과 헷갈리지 않게, 줄 안에서 뜻이 통함) */
export function StarButton({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={on ? "즐겨찾기에서 빼기" : "즐겨찾기에 넣기"}
      aria-pressed={on}
      className={`flex h-10 w-10 shrink-0 items-center justify-center text-xl leading-none ${
        on ? "text-[#f59e0b]" : "text-[#9ca3af] hover:text-[#6b7280]"
      }`}
      onClick={onClick}
    >
      <span aria-hidden>{on ? "★" : "☆"}</span>
    </button>
  );
}

function XIcon() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

/** 즐겨찾기 편집: 손잡이로 순서 바꾸기(키보드 ↑↓), 이름 붙이기, 지우기 */
function FavoriteEditor({ saved }: { saved: SavedPlacesApi }) {
  const { favorites } = saved;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [drag, setDrag] = useState<{ id: string; from: number; to: number; dy: number; rowH: number } | null>(null);
  const start = useRef<{ id: string; y: number; from: number; to: number; rowH: number } | null>(null);
  const count = favorites.length;

  function beginRename(f: FavoritePlace) {
    setRenaming(f.id);
    setDraft(f.alias ?? "");
  }

  function commitRename(f: FavoritePlace) {
    saved.renameFavorite(f, draft);
    setRenaming(null);
  }

  function onDown(e: PointerEvent<HTMLButtonElement>, id: string, i: number) {
    const row = (e.currentTarget as HTMLElement).closest("li");
    const rowH = row?.offsetHeight || 56;
    start.current = { id, y: e.clientY, from: i, to: i, rowH };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ id, from: i, to: i, dy: 0, rowH });
  }

  function onMove(e: PointerEvent<HTMLButtonElement>) {
    const d = start.current;
    if (!d) return;
    const dy = Math.max(-d.from * d.rowH, Math.min((count - 1 - d.from) * d.rowH, e.clientY - d.y));
    const to = Math.max(0, Math.min(count - 1, d.from + Math.round(dy / d.rowH)));
    if (d.to !== to) navigator.vibrate?.(8);
    d.to = to;
    setDrag({ id: d.id, from: d.from, to, dy, rowH: d.rowH });
  }

  function onUp() {
    const d = start.current;
    start.current = null;
    setDrag(null);
    if (d) saved.reorderFavorite(d.from, d.to);
  }

  return (
    <ul className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white">
      {favorites.map((f, i) => {
        const dragging = drag?.id === f.id;
        let shift = 0;
        if (drag && !dragging) {
          if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -1;
          else if (drag.to < drag.from && i >= drag.to && i < drag.from) shift = 1;
        }
        const label = favoriteLabel(f);
        return (
          <li
            key={f.id}
            className={`flex items-center gap-1 border-b border-[#f3f4f6] bg-white py-2 pr-1 pl-1 last:border-b-0 ${
              dragging ? "relative z-10 shadow-md" : drag ? "transition-transform duration-200 ease-out" : ""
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
              className="flex h-10 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-[#9ca3af] active:cursor-grabbing"
              onPointerDown={(e) => onDown(e, f.id, i)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={() => {
                start.current = null;
                setDrag(null);
              }}
              onLostPointerCapture={() => {
                if (start.current) onUp();
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  saved.reorderFavorite(i, i - 1);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  saved.reorderFavorite(i, i + 1);
                }
              }}
            >
              <svg aria-hidden viewBox="0 0 12 16" className="h-4 w-3" fill="currentColor">
                <path d="M6 1l4 5H2zM6 15l-4-5h8z" />
              </svg>
            </button>
            {renaming === f.id ? (
              <form
                className="flex min-w-0 flex-1 items-center gap-2 pr-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  commitRename(f);
                }}
              >
                <input
                  autoFocus
                  aria-label={`${f.name} 이름`}
                  placeholder={f.name}
                  maxLength={SAVED_PLACES.aliasMax}
                  className="min-w-0 flex-1 rounded-lg border border-[#d1d5db] px-2 py-1.5 text-base outline-none focus:border-[#111827]"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => commitRename(f)}
                />
                <button type="submit" className="shrink-0 rounded-lg bg-[#111827] px-3 py-1.5 text-[13px] font-semibold text-white">
                  저장
                </button>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1 pl-1">
                  <span className="block truncate font-medium">{label}</span>
                  <span className="block truncate text-sm text-[#4b5563]">
                    {f.alias ? (f.address ? `${f.name} · ${f.address}` : f.name) : f.address}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`${label} 이름 붙이기`}
                  className="shrink-0 rounded-lg border border-[#d1d5db] px-2 py-1 text-[13px] text-[#374151]"
                  onClick={() => beginRename(f)}
                >
                  이름
                </button>
                <button
                  type="button"
                  aria-label={`${label} 즐겨찾기에서 지우기`}
                  className="flex h-10 w-9 shrink-0 items-center justify-center text-[#9ca3af] hover:text-[#4b5563]"
                  onClick={() => saved.removeFavorite(f)}
                >
                  <XIcon />
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
