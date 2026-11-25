/**
 * TTL 메모리 캐시. 같은 키의 동시 요청은 하나의 Promise를 공유한다.
 * 서버리스 환경에서는 인스턴스별 캐시라는 한계가 있다 (M10에서 점검).
 */

export type Clock = () => number;

interface Entry<V> {
  value: V;
  expiresAt: number;
}

export class TtlCache<V> {
  private readonly store = new Map<string, Entry<V>>();
  private readonly pending = new Map<string, Promise<V>>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: Clock = Date.now,
    private readonly maxEntries = 500,
  ) {
    if (ttlMs <= 0) throw new Error("ttlMs는 0보다 커야 합니다.");
  }

  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: V): void {
    this.store.delete(key);
    if (this.store.size >= this.maxEntries) {
      // 가장 오래 넣은 항목부터 제거 (Map은 삽입 순서 유지)
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  /** 캐시에 있으면 반환, 없으면 load() 결과를 저장 후 반환. 실패한 결과는 저장하지 않는다. */
  async getOrLoad(key: string, load: () => Promise<V>): Promise<V> {
    const cached = this.get(key);
    if (cached !== undefined) return cached;

    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;

    const promise = load()
      .then((value) => {
        this.set(key, value);
        return value;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }

  /** 같은 키를 불러오는 중인지 (곧 캐시에 들어올 값) */
  isPending(key: string): boolean {
    return this.pending.has(key);
  }

  get size(): number {
    return this.store.size;
  }
}
