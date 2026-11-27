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
  /** 경유지 (순서대로, 최대 WAYPOINTS.max) */
  waypoints?: LngLat[];
  /** 생략하면 첫 요청: 추천 (+ 네이버는 추천·시간·무료 묶음) */
  options?: RouteOptionId[];
  /**
   * 이 공급사만 부른다 (생략하면 둘 다). 화면은 공급사마다 따로 요청해 먼저 온 쪽부터 그린다
   * (2026-11-27 속도 개선: 느린 쪽을 기다리지 않게)
   */
  providers?: Provider[];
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
  naver: (origin: LngLat, destination: LngLat, optionCodes: string[], signal: AbortSignal, waypoints: LngLat[]) => Promise<unknown>;
  tmap: (origin: LngLat, destination: LngLat, searchOption: string, signal: AbortSignal, waypoints: LngLat[]) => Promise<unknown>;
}

export interface RouteServiceOptions {
  timeoutMs?: number;
  cache?: TtlCache<RouteResult>;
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
      // 먼저 reject 해야 race 에서 abort 로 생긴 공급사 에러보다 TimeoutError 가 이긴다
      reject(new TimeoutError(ms));
      controller.abort();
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
  load: (signal: AbortSignal) => Promise<RouteResult[]>;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function coordKeyOf(req: RouteRequest): string {
  const stops = [req.origin, ...(req.waypoints ?? []), req.destination];
  return stops.map((p) => roundCoord(p, 5).join(",")).join(">");
}

/** 캐시는 공급사·옵션·좌표 단위로 둔다. 묶음 호출로 받은 옵션도 하나씩 재사용된다. */
export function cacheKey(provider: Provider, option: RouteOptionId, req: RouteRequest): string {
  return `${provider}:${option}:${coordKeyOf(req)}`;
}

export interface Plan {
  /** 이 요청에서 돌려줄 (공급사, 옵션) 목록 */
  wanted: { provider: Provider; option: RouteOptionId }[];
  /** 캐시에 없어 실제로 부를 호출 */
  tasks: Task[];
}

/** 요청 옵션 → 공급사별 호출 계획. 캐시에 있는 옵션은 부르지 않는다. */
export function planTasks(
  req: RouteRequest,
  providers: RouteProviders,
  isCached: (provider: Provider, option: RouteOptionId) => boolean = () => false,
): Plan {
  const isFirst = !req.options || req.options.length === 0;
  const requested = isFirst ? [DEFAULT_OPTION] : [...new Set(req.options)];

  const allow = (p: Provider) => !req.providers?.length || req.providers.includes(p);
  const naverOptions = allow("naver") ? (isFirst ? [...NAVER_PREFETCH_OPTIONS] : requested).filter((id) => getRouteOption(id).naver) : [];
  const tmapOptions = allow("tmap") ? requested.filter((id) => getRouteOption(id).tmap) : [];

  const wanted = [
    ...naverOptions.map((option) => ({ provider: "naver" as const, option })),
    ...tmapOptions.map((option) => ({ provider: "tmap" as const, option })),
  ];

  const tasks: Task[] = [];
  const naverMissing = naverOptions.filter((id) => !isCached("naver", id));
  for (const group of chunk(naverMissing, NAVER_MAX_OPTIONS_PER_REQUEST)) {
    const codes = group.map((id) => getRouteOption(id).naver!);
    tasks.push({
      provider: "naver",
      options: group,
      load: async (signal) => normalizeNaver(await providers.naver(req.origin, req.destination, codes, signal, req.waypoints ?? [])),
    });
  }
  for (const id of tmapOptions.filter((o) => !isCached("tmap", o))) {
    const searchOption = getRouteOption(id).tmap!;
    tasks.push({
      provider: "tmap",
      options: [id],
      load: async (signal) => [
        normalizeTmap(await providers.tmap(req.origin, req.destination, searchOption, signal, req.waypoints ?? []), id),
      ],
    });
  }
  return { wanted, tasks };
}

export function createRouteService(providers: RouteProviders, opts: RouteServiceOptions = {}) {
  const timeoutMs = opts.timeoutMs ?? PROVIDER_TIMEOUT_MS;
  const cache = opts.cache ?? new TtlCache<RouteResult>(CACHE_TTL_MS.routes);

  // 같은 (공급사, 옵션, 좌표)를 부르는 중이면 새로 부르지 않고 그 호출을 기다린다
  const inflight = new Map<string, Promise<RouteResult[]>>();

  return async function getRoutes(req: RouteRequest): Promise<RoutesResponse> {
    const waiting = new Set<Promise<RouteResult[]>>();
    const { wanted, tasks } = planTasks(req, providers, (p, o) => {
      const key = cacheKey(p, o, req);
      if (cache.get(key) !== undefined) return true;
      const running = inflight.get(key);
      if (running) waiting.add(running);
      return running !== undefined;
    });
    const runs = tasks.map((t) => {
      const run = withTimeout(t.load, timeoutMs);
      const keys = t.options.map((o) => cacheKey(t.provider, o, req));
      for (const k of keys) inflight.set(k, run);
      const done = () => {
        for (const k of keys) if (inflight.get(k) === run) inflight.delete(k);
      };
      run.then(done, done);
      return run;
    });
    const [settled] = await Promise.all([Promise.allSettled(runs), Promise.allSettled([...waiting])]);

    const errors: RouteError[] = [];
    settled.forEach((s, i) => {
      const task = tasks[i];
      if (s.status === "fulfilled") {
        // 성공한 결과만 옵션별로 캐시 (실패는 캐시하지 않음)
        for (const r of s.value) cache.set(cacheKey(r.provider, r.option, req), r);
        const missing = task.options.filter((o) => !s.value.some((r) => r.option === o));
        if (missing.length) {
          errors.push({ provider: task.provider, options: missing, message: "응답에 해당 옵션 경로가 없습니다." });
        }
      } else {
        const reason = s.reason instanceof Error ? s.reason.message : String(s.reason);
        errors.push({ provider: task.provider, options: task.options, message: reason });
      }
    });

    const results: RouteResult[] = [];
    for (const { provider, option } of wanted) {
      const r = cache.get(cacheKey(provider, option, req));
      if (r) results.push(r);
      // 다른 요청의 호출을 기다렸는데 실패한 경우
      else if (!errors.some((e) => e.provider === provider && e.options.includes(option))) {
        errors.push({ provider, options: [option], message: "경로를 불러오지 못했습니다." });
      }
    }
    return { results, errors };
  };
}
