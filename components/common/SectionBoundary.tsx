"use client";
/**
 * 화면 한 부분(평균가 줄, 주유소 목록 등)에서 난 오류가 페이지 전체를 깨뜨리지 않게 막는다.
 * 오류가 나면 그 부분만 짧은 안내로 바꾸거나(fallback) 숨긴다.
 */
import { Component, type ReactNode } from "react";

interface Props {
  /** 바뀌면 오류 상태를 풀고 다시 그려 본다 */
  resetKey?: string;
  fallback?: ReactNode;
  children: ReactNode;
}
interface State {
  failed: boolean;
  key?: string;
}

export default class SectionBoundary extends Component<Props, State> {
  state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.key) return { failed: false, key: props.resetKey };
    return null;
  }

  componentDidCatch(error: unknown) {
    console.error("[SectionBoundary]", error);
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
