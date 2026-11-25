/**
 * 경로 비교 서비스: 네이버·TMAP을 병렬로 부르고, 한쪽이 실패해도 다른 쪽 결과를 돌려준다.
 * 공급사 호출 함수는 주입받아 테스트에서 바꿀 수 있다.
 */
import { CACHE_TTL_MS, PROVIDER_TIMEOUT_MS } from "@/lib/config";
import { TtlCache } from "@/lib/cache";
import { roundCoord } from "@/lib/geo";
import { normalizeNaver, normalizeTmap } from "@/lib/normalize";
import {
  DEFAULT_OPTION,
  NAVER_MAX_OPTIONS_PER_REQUEST,
  NAVER_PREFETCH_OPTIONS,
  getRouteOption,
  type RouteOptionId,
} from "@/lib/routeOptions";
import type { LngLat, Provider, RouteResult } from "@/lib/types";

export interface RouteRequest {
  origin: LngLat;
  destination: LngLat;
  /** 생략하면 첫 요청: 추천 (+ 네이버는 추천·시간·무료 묶음) */
  options?: RouteOptionId[];
}

export interface RouteError {
  provider: Provider;
  options: RouteOptionId[];
  message: string;
}

export interface RoutesResponse {
  results: RouteResult[];
  errors: RouteError[];
}

export interface RouteProviders {
  naver: (origin: LngLat, destination: LngLat, optionCodes: string[], signal: AbortSignal) => Promise<unknown>;
  tmap: (origin: LngLat, destination: LngLat, searchOption: string, signal: AbortSignal) => Promise<unknown>;
}

export interface RouteServiceOptions {
  timeoutMs?: number;
  cache?: TtlCache<RouteResult[]>;
}

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`${ms / 1000}초 안에 응답이 없습니다.`);
    this.name = "TimeoutError";
  }
}

/** 시간 안에 끝나지 않으면 abort 하고 TimeoutError */
export async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TimeoutError(ms));
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

interface Task {
  provider: Provider;
  options: RouteOptionId[];
  key: string;
  load: (signal: AbortSignal) => Promise<RouteResult[]>;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** 요청 옵션 → 공급사별 호출 계획 */
export function planTasks(req: RouteRequest, providers: RouteProviders): Task[] {
  const isFirst = !req.options || req.options.length === 0;
  const requested = isFirst ? [DEFAULT_OPTION] : [...new Set(req.options)];
  const coordKey = `${roundCoord(req.origin, 5).join(",")}>${roundCoord(req.destination, 5).join(",")}`;

  const naverOptions = (isFirst ? [...NAVER_PREFETCH_OPTIONS] : requested).filter((id) => getRouteOption(id).naver);
  const tmapOptions = requested.filter((id) => getRouteOption(id).tmap);

  const tasks: Task[] = [];
  for (const group of chunk(naverOptions, NAVER_MAX_OPTIONS_PER_REQUEST)) {
    const codes = group.map((id) => getRouteOption(id).naver!);
    tasks.push({
      provider: "naver",
      options: group,
      key: `naver:${codes.join(":")}:${coordKey}`,
      load: async (signal) => normalizeNaver(await providers.naver(req.origin, req.destination, codes, signal)),
    });
  }
  for (const id of tmapOptions) {
    const searchOption = getRouteOption(id).tmap!;
    tasks.push({
      provider: "tmap",
      options: [id],
      key: `tmap:${searchOption}:${coordKey}`,
      load: async (signal) => [normalizeTmap(await providers.tmap(req.origin, req.destination, searchOption, signal), id)],
    });
  }
  return tasks;
}

export function createRouteService(providers: RouteProviders, opts: RouteServiceOptions = {}) {
  const timeoutMs = opts.timeoutMs ?? PROVIDER_TIMEOUT_MS;
  const cache = opts.cache ?? new TtlCache<RouteResult[]>(CACHE_TTL_MS.routes);

  return async function getRoutes(req: RouteRequest): Promise<RoutesResponse> {
    const tasks = planTasks(req, providers);
    const settled = await Promise.allSettled(
      tasks.map((t) => cache.getOrLoad(t.key, () => withTimeout(t.load, timeoutMs))),
    );

    const results: RouteResult[] = [];
    const errors: RouteError[] = [];
    settled.forEach((s, i) => {
      if (s.status === "fulfilled") results.push(...s.value);
      else {
        const reason = s.reason instanceof Error ? s.reason.message : String(s.reason);
        errors.push({ provider: tasks[i].provider, options: tasks[i].options, message: reason });
      }
    });
    return { results, errors };
  };
}
