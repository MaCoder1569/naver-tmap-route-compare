/**
 * 키(IP) 기준 고정 윈도 레이트리밋 (DESIGN 3.4: 분당 10회).
 * 서버리스 환경에서는 인스턴스별로 동작한다는 한계가 있다 (M10에서 점검).
 */
import { RATE_LIMIT } from "@/lib/shared/config";
import type { Clock } from "@/lib/server/cache";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** 윈도가 초기화되기까지 남은 시간 (ms) */
  retryAfterMs: number;
}

export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly maxRequests: number = RATE_LIMIT.maxRequests,
    private readonly windowMs: number = RATE_LIMIT.windowMs,
    private readonly now: Clock = Date.now,
  ) {}

  check(key: string): RateLimitResult {
    const now = this.now();
    let w = this.windows.get(key);
    if (!w || now - w.start >= this.windowMs) {
      w = { start: now, count: 0 };
      this.windows.set(key, w);
      this.prune(now);
    }
    const retryAfterMs = w.start + this.windowMs - now;
    if (w.count >= this.maxRequests) {
      return { allowed: false, remaining: 0, retryAfterMs };
    }
    w.count += 1;
    return { allowed: true, remaining: this.maxRequests - w.count, retryAfterMs };
  }

  private prune(now: number): void {
    for (const [key, w] of this.windows) {
      if (now - w.start >= this.windowMs) this.windows.delete(key);
    }
  }
}

/** 요청자 IP (프록시 헤더 우선) */
export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}
