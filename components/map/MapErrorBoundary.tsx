"use client";
/**
 * 지도 쪽 오류가 페이지 전체를 오류 화면으로 바꾸지 않게 막는다.
 * 경로 카드·옵션 버튼은 그대로 두고 지도 자리에만 안내와 오류 내용을 보여 준다.
 */
import { Component, type ReactNode } from "react";

interface Props {
  className?: string;
  /** 바뀌면 오류 상태를 풀고 다시 그려 본다 (새 검색 등) */
  resetKey?: string;
  children: ReactNode;
}
interface State {
  error: Error | null;
  key?: string;
}

export default class MapErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.key) return { error: null, key: props.resetKey };
    return null;
  }

  componentDidCatch(error: unknown) {
    console.error("[MapErrorBoundary]", error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className={`flex flex-col items-center justify-center gap-1 rounded-2xl bg-[#eef2f5] p-4 text-center ${this.props.className ?? ""}`}>
        <p className="text-sm font-semibold text-[#111827]">지도를 그리지 못했어요.</p>
        <p className="text-xs text-[#4b5563]">경로 정보는 위 카드에서 볼 수 있어요.</p>
        <p className="mt-1 max-w-full break-all text-[11px] text-[#9ca3af]">{error.message}</p>
      </div>
    );
  }
}
