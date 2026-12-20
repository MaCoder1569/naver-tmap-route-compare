import { describe, expect, it } from "vitest";
import {
  SAVED_PLACES,
  addRecent,
  favoriteLabel,
  moveFavorite,
  parseFavorites,
  parseRecent,
  renameFavorite,
  toggleFavorite,
} from "@/lib/place/savedPlaces";
import type { Place } from "@/lib/shared/types";

const place = (n: number): Place => ({ id: `p${n}`, name: `장소${n}`, address: `주소${n}`, lng: 127 + n / 100, lat: 37 });

describe("최근 검색", () => {
  it("맨 앞에 넣고 같은 장소는 앞으로 끌어올린다", () => {
    let list: Place[] = [];
    list = addRecent(list, place(1));
    list = addRecent(list, place(2));
    list = addRecent(list, place(1));
    expect(list.map((p) => p.id)).toEqual(["p1", "p2"]);
  });

  it("10곳을 넘으면 오래된 것부터 밀려난다", () => {
    let list: Place[] = [];
    for (let i = 1; i <= 12; i++) list = addRecent(list, place(i));
    expect(list).toHaveLength(SAVED_PLACES.recentMax);
    expect(list[0].id).toBe("p12");
    expect(list.at(-1)!.id).toBe("p3");
  });

  it("장소 필드만 저장한다", () => {
    const extra = { ...place(1), alias: "집", junk: 1 } as Place;
    expect(addRecent([], extra)[0]).toEqual(place(1));
  });
});

describe("즐겨찾기", () => {
  it("별을 누르면 넣고, 다시 누르면 뺀다", () => {
    const on = toggleFavorite([], place(1));
    expect(on.map((f) => f.id)).toEqual(["p1"]);
    expect(toggleFavorite(on, place(1))).toEqual([]);
  });

  it("이름을 붙이면 그 이름으로 보이고, 지우면 장소 이름으로 돌아간다", () => {
    let list = toggleFavorite([], place(1));
    list = renameFavorite(list, place(1), "  집 ");
    expect(favoriteLabel(list[0])).toBe("집");
    list = renameFavorite(list, place(1), "");
    expect(favoriteLabel(list[0])).toBe("장소1");
    expect(list[0].alias).toBeUndefined();
  });

  it("이름은 최대 글자 수까지만", () => {
    const list = renameFavorite(toggleFavorite([], place(1)), place(1), "가".repeat(40));
    expect(list[0].alias).toHaveLength(SAVED_PLACES.aliasMax);
  });

  it("순서를 바꾼다", () => {
    let list = [place(1), place(2), place(3)].reduce((l, p) => toggleFavorite(l, p), [] as Place[]);
    list = moveFavorite(list, 2, 0);
    expect(list.map((f) => f.id)).toEqual(["p3", "p1", "p2"]);
    expect(moveFavorite(list, 0, 5)).toBe(list);
  });
});

describe("저장된 글자 읽기", () => {
  it("깨진 글자는 빈 목록", () => {
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent("{")).toEqual([]);
    expect(parseRecent('{"a":1}')).toEqual([]);
  });

  it("모양이 다른 항목만 버린다", () => {
    const raw = JSON.stringify([place(1), { id: 3 }, { ...place(2), lng: "x" }]);
    expect(parseRecent(raw).map((p) => p.id)).toEqual(["p1"]);
  });

  it("즐겨찾기 이름을 살린다", () => {
    const raw = JSON.stringify([{ ...place(1), alias: "회사" }, { ...place(2), alias: 3 }]);
    const list = parseFavorites(raw);
    expect(list[0].alias).toBe("회사");
    expect(list[1].alias).toBeUndefined();
  });
});
