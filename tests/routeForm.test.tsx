// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RouteForm from "@/components/RouteForm";
import type { Place } from "@/lib/types";

afterEach(cleanup);

const seoul: Place = { id: "s", name: "서울역", address: "서울 중구", lng: 126.9707, lat: 37.5547 };
const gangnam: Place = { id: "g", name: "강남역", address: "서울 강남구", lng: 127.028, lat: 37.498 };

function fakeFetcher() {
  return vi.fn(async (q: string) => [seoul, gangnam].filter((p) => p.name.startsWith(q.slice(0, 2))));
}

const compareButton = () => screen.getByRole("button", { name: "검색" }) as HTMLButtonElement;

async function pick(label: string, query: string, name: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: query } });
  fireEvent.click(await screen.findByRole("button", { name: new RegExp(name) }));
}

describe("RouteForm", () => {
  it("처음에는 비교 버튼이 꺼져 있고 범례가 보인다", () => {
    render(<RouteForm fetcher={fakeFetcher()} />);
    expect(compareButton().disabled).toBe(true);
    expect(screen.getByText("네이버")).toBeDefined();
    expect(screen.queryByText(/API 기준 경로/)).toBeNull();
  });

  it("입력을 멈추면 한 번만 검색한다 (디바운스)", async () => {
    const fetcher = fakeFetcher();
    render(<RouteForm fetcher={fetcher} />);
    const input = screen.getByLabelText("도착지");
    fireEvent.change(input, { target: { value: "강" } });
    fireEvent.change(input, { target: { value: "강남" } });
    fireEvent.change(input, { target: { value: "강남역" } });
    await screen.findByText("검색 결과");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe("강남역");
  });

  it("마지막 검색 결과 하나만 들고 있는다: 같은 검색어로 입력칸을 다시 열면 그대로, 다른 검색어를 받으면 바뀐다", async () => {
    const fetcher = fakeFetcher();
    render(<RouteForm fetcher={fetcher} />);
    const input = screen.getByLabelText("도착지");
    fireEvent.change(input, { target: { value: "강남역" } });
    await screen.findByText("검색 결과");
    expect(fetcher).toHaveBeenCalledTimes(1);
    // 다른 칸으로 갔다가 돌아와도 같은 검색어면 다시 부르지 않는다
    fireEvent.focus(screen.getByLabelText("출발지"));
    fireEvent.focus(input);
    await screen.findByRole("button", { name: /강남역/ });
    await new Promise((r) => setTimeout(r, 400));
    expect(fetcher).toHaveBeenCalledTimes(1);
    // 다른 검색어를 받으면 이전 결과는 버리므로, 처음 검색어로 돌아오면 다시 부른다
    fireEvent.change(input, { target: { value: "서울역" } });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    fireEvent.change(input, { target: { value: "강남역" } });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  });

  it("다른 검색어가 실패한 뒤 처음 검색어로 돌아오면 다시 불러 결과를 보여 준다", async () => {
    const fetcher = vi.fn(async (q: string) => {
      if (q === "서울역") throw new Error("네트워크 오류");
      return [gangnam];
    });
    render(<RouteForm fetcher={fetcher} />);
    const input = screen.getByLabelText("도착지");
    fireEvent.change(input, { target: { value: "강남역" } });
    await screen.findByRole("button", { name: /강남역/ });
    fireEvent.change(input, { target: { value: "서울역" } });
    await screen.findByText(/네트워크 오류/);
    fireEvent.change(input, { target: { value: "강남역" } });
    await screen.findByRole("button", { name: /강남역/ });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("검색 결과가 없으면 안내한다", async () => {
    render(<RouteForm fetcher={vi.fn(async () => [])} />);
    fireEvent.change(screen.getByLabelText("출발지"), { target: { value: "없는곳" } });
    expect(await screen.findByText("검색 결과가 없어요")).toBeDefined();
  });

  it("출발·도착을 고르면 비교 버튼이 켜지고 고른 구간을 보여준다", async () => {
    render(<RouteForm fetcher={fakeFetcher()} />);
    await pick("출발지", "서울역", "서울역");
    expect(compareButton().disabled).toBe(true);
    await pick("도착지", "강남역", "강남역");
    expect(compareButton().disabled).toBe(false);
    expect(screen.getByText("서울역 → 강남역")).toBeDefined();
    expect(screen.queryByText(/126\.97/)).toBeNull();
  });

  it("스왑 버튼은 출발·도착을 바꾼다", async () => {
    render(<RouteForm fetcher={fakeFetcher()} />);
    await pick("출발지", "서울역", "서울역");
    await pick("도착지", "강남역", "강남역");
    fireEvent.click(screen.getByRole("button", { name: "출발지와 도착지 바꾸기" }));
    expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("강남역");
    expect((screen.getByLabelText("도착지") as HTMLInputElement).value).toBe("서울역");
    expect(screen.getByText("강남역 → 서울역")).toBeDefined();
  });

  it("글자를 고치면 선택이 풀려, 검색을 누르면 장소를 고르라고 알려 준다", async () => {
    const onCompare = vi.fn();
    render(<RouteForm fetcher={fakeFetcher()} onCompare={onCompare} />);
    await pick("출발지", "서울역", "서울역");
    await pick("도착지", "강남역", "강남역");
    fireEvent.change(screen.getByLabelText("도착지"), { target: { value: "강남" } });
    fireEvent.click(compareButton());
    expect(onCompare).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("도착지: 검색 결과에서 장소를 골라 주세요");
  });

  it("출발·도착 칸이 비어 있으면 검색 버튼이 꺼져 있다", async () => {
    render(<RouteForm fetcher={fakeFetcher()} />);
    await pick("출발지", "서울역", "서울역");
    expect(compareButton().disabled).toBe(true);
  });

  it("현재 위치를 출발지로 쓴다", async () => {
    render(<RouteForm fetcher={fakeFetcher()} locate={async () => ({ lng: 127, lat: 37.5 })} reverse={async () => null} />);
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await waitFor(() => expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("현재 위치"));
  });

  it("현재 위치 좌표로 찾은 이름(예: 헬리오시티)으로 바꿔 보여준다", async () => {
    const reverse = vi.fn(async () => ({ name: "헬리오시티", address: "서울 송파구 송파대로 345" }));
    const onCompare = vi.fn();
    render(<RouteForm fetcher={fakeFetcher()} locate={async () => ({ lng: 127.1, lat: 37.49 })} reverse={reverse} onCompare={onCompare} />);
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await waitFor(() => expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("헬리오시티"));
    expect(reverse).toHaveBeenCalledTimes(1);
    expect(reverse).toHaveBeenCalledWith(127.1, 37.49);
    await pick("도착지", "강남역", "강남역");
    fireEvent.click(compareButton());
    // 출발지는 여전히 현재 위치 (앱 연결 시 앱이 직접 위치를 잡게)
    expect(onCompare.mock.calls[0][0]).toMatchObject({ id: "current", name: "헬리오시티", lng: 127.1, lat: 37.49 });
  });

  it("이름을 못 찾으면 현재 위치 그대로", async () => {
    render(<RouteForm fetcher={fakeFetcher()} locate={async () => ({ lng: 127, lat: 37.5 })} reverse={async () => null} />);
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await waitFor(() => expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("현재 위치"));
    await act(async () => {});
    expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("현재 위치");
  });

  it("이름을 찾는 동안은 찾는 중으로 기다리고, 찾으면 바로 이름을 보여준다", async () => {
    let resolve!: (v: { name: string; address: string } | null) => void;
    const reverse = () => new Promise<{ name: string; address: string } | null>((r) => (resolve = r));
    render(<RouteForm fetcher={fakeFetcher()} locate={async () => ({ lng: 127, lat: 37.5 })} reverse={reverse} />);
    const input = () => (screen.getByLabelText("출발지") as HTMLInputElement).value;
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    const waiting = await screen.findByRole("button", { name: "찾는 중…" });
    expect((waiting as HTMLButtonElement).disabled).toBe(true);
    // "현재 위치"가 먼저 떴다가 바뀌지 않는다
    expect(input()).toBe("");
    await act(async () => resolve({ name: "만남의광장휴게소", address: "" }));
    expect(input()).toBe("만남의광장휴게소");
  });

  it("이름 찾기가 실패해도 현재 위치로 채운다", async () => {
    render(
      <RouteForm
        fetcher={fakeFetcher()}
        locate={async () => ({ lng: 127, lat: 37.5 })}
        reverse={async () => {
          throw new Error("network");
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await waitFor(() => expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("현재 위치"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("이름이 오기 전에 출발지에 직접 입력하면 덮어쓰지 않는다", async () => {
    let resolve!: (v: { name: string; address: string }) => void;
    const reverse = () => new Promise<{ name: string; address: string }>((r) => (resolve = r));
    render(<RouteForm fetcher={fakeFetcher()} locate={async () => ({ lng: 127, lat: 37.5 })} reverse={reverse} />);
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await screen.findByRole("button", { name: "찾는 중…" });
    await pick("출발지", "서울역", "서울역");
    await act(async () => resolve({ name: "헬리오시티", address: "" }));
    expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("서울역");
  });

  it("직접 입력으로 그만둔 뒤 다시 누르면 앞선 이름 응답은 버린다", async () => {
    const pending: ((v: { name: string; address: string }) => void)[] = [];
    const reverse = () => new Promise<{ name: string; address: string }>((r) => pending.push(r));
    render(<RouteForm fetcher={fakeFetcher()} locate={async () => ({ lng: 127, lat: 37.5 })} reverse={reverse} />);
    const input = () => (screen.getByLabelText("출발지") as HTMLInputElement).value;
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await waitFor(() => expect(pending).toHaveLength(1));
    fireEvent.change(screen.getByLabelText("출발지"), { target: { value: "서" } });
    fireEvent.change(screen.getByLabelText("출발지"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => pending[0]({ name: "예전 자리", address: "" }));
    expect(input()).toBe("");
    await act(async () => pending[1]({ name: "헬리오시티", address: "" }));
    expect(input()).toBe("헬리오시티");
  });

  it("위치 권한이 없으면 안내한다", async () => {
    render(
      <RouteForm
        fetcher={fakeFetcher()}
        locate={async () => {
          throw new Error("위치 권한이 필요해요.");
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    expect((await screen.findByRole("alert")).textContent).toBe("위치 권한이 필요해요.");
  });

  it("위치 권한 안내는 출발지를 직접 고르면 사라진다", async () => {
    render(
      <RouteForm
        fetcher={fakeFetcher()}
        locate={async () => {
          throw new Error("위치 권한이 필요해요.");
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await screen.findByRole("alert");
    await pick("출발지", "서울역", "서울역");
    await pick("도착지", "강남역", "강남역");
    expect(screen.queryByText("위치 권한이 필요해요.")).toBeNull();
  });

  it("비교 버튼은 고른 두 장소로 onCompare 를 부른다", async () => {
    const onCompare = vi.fn();
    render(<RouteForm fetcher={fakeFetcher()} onCompare={onCompare} />);
    await pick("출발지", "서울역", "서울역");
    await pick("도착지", "강남역", "강남역");
    fireEvent.click(compareButton());
    expect(onCompare).toHaveBeenCalledWith(seoul, gangnam, []);
  });
});

describe("자동완성 결과와 검색어", () => {
  it("검색어가 바뀌면 이전 검색어의 결과를 고를 수 없다", async () => {
    let release!: () => void;
    const fetcher = vi.fn(async (q: string) => {
      if (q === "강남역") {
        await new Promise<void>((r) => (release = r));
        return [gangnam];
      }
      return [seoul];
    });
    render(<RouteForm fetcher={fetcher} />);
    fireEvent.change(screen.getByLabelText("출발지"), { target: { value: "서울역" } });
    await screen.findByRole("button", { name: /서울역/ });
    // 출발지를 고른 뒤 도착지에 다른 검색어 입력: 응답 전에는 서울역 결과가 보이면 안 된다
    fireEvent.click(screen.getByRole("button", { name: /서울역/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "도착지" }), { target: { value: "강남역" } });
    expect(screen.queryByRole("button", { name: /서울역 서울/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "검색 결과" })).toBeNull();
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith("강남역", expect.anything()));
    release();
    expect(await screen.findByRole("button", { name: /강남역/ })).toBeDefined();
  });
});
