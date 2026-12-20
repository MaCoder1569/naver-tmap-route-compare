// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RouteForm from "@/components/route/RouteForm";
import { SAVED_PLACES } from "@/lib/place/savedPlaces";
import type { Place } from "@/lib/shared/types";

afterEach(cleanup);

const seoul: Place = { id: "s", name: "서울역", address: "서울 중구", lng: 126.9707, lat: 37.5547 };
const gangnam: Place = { id: "g", name: "강남역", address: "서울 강남구", lng: 127.028, lat: 37.498 };

const fetcher = () => vi.fn(async (q: string) => [seoul, gangnam].filter((p) => p.name.startsWith(q.slice(0, 2))));
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

function store(recent: Place[], favorites: (Place & { alias?: string })[] = []) {
  localStorage.setItem(SAVED_PLACES.recentKey, JSON.stringify(recent));
  localStorage.setItem(SAVED_PLACES.favoriteKey, JSON.stringify(favorites));
}

describe("최근 검색·즐겨찾기", () => {
  it("저장된 게 없으면 원래 첫 화면 안내가 보인다", () => {
    render(<RouteForm fetcher={fetcher()} />);
    expect(screen.getByText(/두 앱의 자동차 경로를 비교해요/)).toBeDefined();
    expect(screen.queryByRole("region", { name: "최근 검색" })).toBeNull();
  });

  it("장소를 고르기만 하면 쌓지 않고, 검색을 눌렀을 때 출발·도착을 쌓는다 (도착지가 맨 위)", async () => {
    const onCompare = vi.fn();
    const { unmount } = render(<RouteForm fetcher={fetcher()} onCompare={onCompare} />);
    fireEvent.change(input("출발지"), { target: { value: "서울역" } });
    fireEvent.click(await screen.findByRole("button", { name: /^서울역/ }));
    fireEvent.change(input("도착지"), { target: { value: "강남역" } });
    fireEvent.click(await screen.findByRole("button", { name: /^강남역/ }));
    expect(localStorage.getItem(SAVED_PLACES.recentKey)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(SAVED_PLACES.recentKey)!).map((p: Place) => p.id)).toEqual(["g", "s"]);
    unmount();
    render(<RouteForm fetcher={fetcher()} />);
    const recent = screen.getByRole("region", { name: "최근 검색" });
    expect(within(recent).getByText("강남역")).toBeDefined();
  });

  it("최근 검색을 누르면 빈 칸(출발 먼저)에 들어가고, 누르고 있던 칸이 있으면 그 칸에", () => {
    store([seoul, gangnam]);
    render(<RouteForm fetcher={fetcher()} />);
    const recent = () => screen.getByRole("region", { name: "최근 검색" });
    fireEvent.click(within(recent()).getByRole("button", { name: /서울역/ }));
    expect(input("출발지").value).toBe("서울역");
    fireEvent.focus(input("도착지"));
    fireEvent.click(within(recent()).getByRole("button", { name: /강남역/ }));
    expect(input("도착지").value).toBe("강남역");
    // 고르기만 해서는 순서가 바뀌지 않는다
    expect(JSON.parse(localStorage.getItem(SAVED_PLACES.recentKey)!).map((p: Place) => p.id)).toEqual(["s", "g"]);
  });

  it("별로 즐겨찾기에 넣으면 칩이 생기고, 칩을 누르면 장소 이름으로 칸에 들어간다", async () => {
    store([gangnam]);
    render(<RouteForm fetcher={fetcher()} />);
    const recent = screen.getByRole("region", { name: "최근 검색" });
    fireEvent.click(within(recent).getByRole("button", { name: "즐겨찾기에 넣기" }));
    expect(screen.getByRole("status").textContent).toMatch(/즐겨찾기에 넣었어요/);
    const favs = screen.getByRole("region", { name: "즐겨찾기" });
    fireEvent.click(within(favs).getByRole("button", { name: /강남역/ }));
    expect(input("출발지").value).toBe("강남역");
  });

  it("검색 결과 줄의 별로도 즐겨찾기에 넣는다", async () => {
    render(<RouteForm fetcher={fetcher()} />);
    fireEvent.change(input("도착지"), { target: { value: "강남역" } });
    await screen.findByText("검색 결과");
    const stars = screen.getAllByRole("button", { name: "즐겨찾기에 넣기" });
    fireEvent.click(stars[0]);
    expect(JSON.parse(localStorage.getItem(SAVED_PLACES.favoriteKey)!)[0].id).toBe("g");
    expect(screen.getAllByRole("button", { name: "즐겨찾기에서 빼기" })).toHaveLength(1);
  });

  it("즐겨찾기에 이름을 붙이면 칩이 그 이름으로 보인다", () => {
    store([], [seoul]);
    render(<RouteForm fetcher={fetcher()} />);
    fireEvent.click(screen.getByRole("button", { name: "편집" }));
    fireEvent.click(screen.getByRole("button", { name: "서울역 이름 붙이기" }));
    fireEvent.change(screen.getByLabelText("서울역 이름"), { target: { value: "회사" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    fireEvent.click(screen.getByRole("button", { name: "완료" }));
    const favs = screen.getByRole("region", { name: "즐겨찾기" });
    expect(within(favs).getByRole("button", { name: /회사/ })).toBeDefined();
    fireEvent.click(within(favs).getByRole("button", { name: /회사/ }));
    // 칸에는 별명이 아니라 장소 이름
    expect(input("출발지").value).toBe("서울역");
  });

  it("결과가 떠 있을 때도 즐겨찾기 이름 붙이기가 된다 (이름 버튼이 사라져도 목록이 닫히지 않음)", () => {
    store([], [seoul]);
    render(<RouteForm fetcher={fetcher()} result={<p>결과 화면</p>} />);
    fireEvent.focus(input("출발지"));
    fireEvent.click(screen.getByRole("button", { name: "편집" }));
    fireEvent.click(screen.getByRole("button", { name: "서울역 이름 붙이기" }));
    fireEvent.change(screen.getByLabelText("서울역 이름"), { target: { value: "집" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(JSON.parse(localStorage.getItem(SAVED_PLACES.favoriteKey)!)[0].alias).toBe("집");
    expect(screen.getByRole("region", { name: "즐겨찾기" })).toBeDefined();
  });

  it("편집에서 순서를 바꾸고 지운다", () => {
    store([], [seoul, gangnam]);
    render(<RouteForm fetcher={fetcher()} />);
    fireEvent.click(screen.getByRole("button", { name: "편집" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "강남역 순서 바꾸기" }), { key: "ArrowUp" });
    expect(JSON.parse(localStorage.getItem(SAVED_PLACES.favoriteKey)!).map((p: Place) => p.id)).toEqual(["g", "s"]);
    fireEvent.click(screen.getByRole("button", { name: "강남역 즐겨찾기에서 지우기" }));
    fireEvent.click(screen.getByRole("button", { name: "서울역 즐겨찾기에서 지우기" }));
    expect(screen.queryByRole("region", { name: "즐겨찾기" })).toBeNull();
  });

  it("최근 검색 하나 지우기, 전체 삭제는 두 번 눌러야", () => {
    store([seoul, gangnam]);
    render(<RouteForm fetcher={fetcher()} />);
    const recent = () => screen.getByRole("region", { name: "최근 검색" });
    fireEvent.click(within(recent()).getAllByRole("button", { name: "최근 검색에서 지우기" })[0]);
    expect(within(recent()).queryByText("서울역")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "전체 삭제" }));
    expect(within(recent()).getByText("강남역")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /한 번 더 누르면/ }));
    expect(screen.queryByRole("region", { name: "최근 검색" })).toBeNull();
  });

  it("결과가 있을 때는 결과만 보이고, 빈 칸을 누르면 그때만 목록이 결과 위에 끼어든다 (결과는 남음)", () => {
    store([seoul]);
    render(<RouteForm fetcher={fetcher()} result={<p>결과 화면</p>} />);
    expect(screen.getByText("결과 화면")).toBeDefined();
    expect(screen.queryByRole("region", { name: "최근 검색" })).toBeNull();
    fireEvent.focus(input("출발지"));
    expect(screen.getByRole("region", { name: "최근 검색" })).toBeDefined();
    expect(screen.getByText("결과 화면")).toBeDefined();
  });

  it("결과가 뜬 뒤 채워진 칸을 한 번 누르면 목록이 뜨고, 고르면 그 칸이 바뀌고, 바깥을 누르면 닫힌다", async () => {
    store([seoul, gangnam]);
    const onCompare = vi.fn();
    render(<RouteForm fetcher={fetcher()} onCompare={onCompare} result={<p>결과 화면</p>} />);
    const recent = () => screen.getByRole("region", { name: "최근 검색" });
    // 칸 채우기 (출발 서울역, 도착 강남역)
    fireEvent.focus(input("출발지"));
    fireEvent.click(within(recent()).getByRole("button", { name: /서울역/ }));
    fireEvent.focus(input("도착지"));
    fireEvent.click(within(recent()).getByRole("button", { name: /강남역/ }));
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect(screen.queryByRole("region", { name: "최근 검색" })).toBeNull();
    // 채워진 도착지 칸을 누르기만 해도 뜬다
    fireEvent.focus(input("도착지"));
    expect(recent()).toBeDefined();
    expect(screen.getByText("결과 화면")).toBeDefined();
    fireEvent.click(within(recent()).getByRole("button", { name: /서울역/ }));
    expect(input("도착지").value).toBe("서울역");
    expect(input("출발지").value).toBe("서울역");
    // 다시 열고 바깥을 누르면 닫힌다
    fireEvent.focus(input("출발지"));
    expect(recent()).toBeDefined();
    fireEvent.click(screen.getByText("결과 화면"));
    expect(screen.queryByRole("region", { name: "최근 검색" })).toBeNull();
    // 목록 안을 누르는 건 닫지 않는다 (별 버튼)
    fireEvent.focus(input("출발지"));
    fireEvent.click(within(recent()).getAllByRole("button", { name: "즐겨찾기에 넣기" })[0]);
    expect(recent()).toBeDefined();
  });

  it("목록이 떠 있을 때 결과의 버튼을 누르면 그 버튼이 먼저 눌리고 목록이 닫힌다", () => {
    store([seoul]);
    const onOption = vi.fn();
    render(
      <RouteForm
        fetcher={fetcher()}
        result={
          <button type="button" onClick={onOption}>
            무료
          </button>
        }
      />,
    );
    fireEvent.focus(input("출발지"));
    expect(screen.getByRole("region", { name: "최근 검색" })).toBeDefined();
    const option = screen.getByRole("button", { name: "무료" });
    fireEvent.pointerDown(option);
    // 누르는 순간에는 아직 닫지 않는다 (버튼이 밀려 올라가지 않게)
    expect(screen.getByRole("region", { name: "최근 검색" })).toBeDefined();
    fireEvent.click(option);
    expect(onOption).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("region", { name: "최근 검색" })).toBeNull();
  });

  it("목록을 끼우고 빼도 결과(지도)를 다시 만들지 않는다", () => {
    store([seoul]);
    const mounts = vi.fn();
    function Result() {
      useEffect(() => mounts(), []);
      return <p>결과 화면</p>;
    }
    render(<RouteForm fetcher={fetcher()} result={<Result />} />);
    fireEvent.focus(input("출발지"));
    expect(screen.getByRole("region", { name: "최근 검색" })).toBeDefined();
    fireEvent.click(within(screen.getByRole("region", { name: "최근 검색" })).getByRole("button", { name: /서울역/ }));
    expect(screen.queryByRole("region", { name: "최근 검색" })).toBeNull();
    expect(mounts).toHaveBeenCalledTimes(1);
  });

  it("글자를 입력하는 동안은 숨긴다", async () => {
    store([seoul]);
    render(<RouteForm fetcher={fetcher()} />);
    fireEvent.change(input("도착지"), { target: { value: "강남" } });
    expect(screen.queryByRole("region", { name: "최근 검색" })).toBeNull();
    await screen.findByText("검색 결과");
  });

  it("현재 위치는 최근 검색에 넣지 않는다", async () => {
    render(
      <RouteForm
        fetcher={fetcher()}
        locate={async () => ({ lng: 127, lat: 37 })}
        reverse={async () => ({ name: "헬리오시티", address: "" })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await waitFor(() => expect(input("출발지").value).toBe("헬리오시티"));
    fireEvent.change(input("도착지"), { target: { value: "강남역" } });
    fireEvent.click(await screen.findByRole("button", { name: /^강남역/ }));
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect(JSON.parse(localStorage.getItem(SAVED_PLACES.recentKey)!).map((p: Place) => p.id)).toEqual(["g"]);
  });

  it("저장소가 막혀 있어도 오류 없이 이번 화면 동안은 동작한다", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    try {
      render(<RouteForm fetcher={fetcher()} />);
      fireEvent.change(input("출발지"), { target: { value: "서울역" } });
      fireEvent.click(await screen.findByRole("button", { name: /^서울역/ }));
      fireEvent.change(input("도착지"), { target: { value: "강남역" } });
      fireEvent.click(await screen.findByRole("button", { name: /^강남역/ }));
      expect(input("도착지").value).toBe("강남역");
      fireEvent.click(screen.getByRole("button", { name: "검색" }));
      expect(within(screen.getByRole("region", { name: "최근 검색" })).getByText("강남역")).toBeDefined();
    } finally {
      set.mockRestore();
    }
  });
});
