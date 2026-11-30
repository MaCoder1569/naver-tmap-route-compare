/**
 * 서버 전용 환경 변수 읽기.
 * API 키는 Route Handler / lib/server/providers 에서만 사용하고 클라이언트로 내보내지 않는다.
 */
import "server-only";

export const SERVER_ENV_KEYS = [
  "NAVER_MAPS_KEY_ID",
  "NAVER_MAPS_KEY",
  "TMAP_APP_KEY",
  "OPINET_KEY",
] as const;

export type ServerEnvKey = (typeof SERVER_ENV_KEYS)[number];

type EnvSource = Record<string, string | undefined>;

export class MissingEnvError extends Error {
  constructor(public readonly key: string) {
    super(`환경 변수 ${key} 가 설정되지 않았습니다. .env.example 을 참고해 .env.local 에 넣어주세요.`);
    this.name = "MissingEnvError";
  }
}

/** 필수 서버 키 하나를 읽는다. 비어 있으면 MissingEnvError. */
export function getServerEnv(key: ServerEnvKey, source: EnvSource = process.env): string {
  const value = source[key]?.trim();
  if (!value) throw new MissingEnvError(key);
  return value;
}

/** 설정되지 않은 서버 키 목록 (헬스체크·개발 안내용) */
export function missingServerEnv(source: EnvSource = process.env): ServerEnvKey[] {
  return SERVER_ENV_KEYS.filter((key) => !source[key]?.trim());
}

/** 키 대신 저장된 픽스처를 쓰는 모드 (M3에서 사용) */
export function isFixtureMode(source: EnvSource = process.env): boolean {
  return source.USE_FIXTURES === "1";
}
