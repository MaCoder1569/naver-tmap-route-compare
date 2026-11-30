/**
 * USE_FIXTURES=1 일 때 외부 API 대신 fixtures/ 의 실제 응답을 돌려준다.
 * 좌표와 상관없이 항상 서울역→강남역 응답이다 (키 없이 화면·API 개발용).
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

const FIXTURE_DIR = path.join(process.cwd(), "fixtures");

async function readFixture(rel: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(FIXTURE_DIR, rel), "utf8"));
}

const NAVER_FILES = ["naver/seoul-gangnam_default3.json", "naver/seoul-gangnam_comfort-avoidcaronly.json"];

/** 저장된 네이버 응답들에서 요청한 option 코드만 모아 같은 응답 형태로 만든다. */
export async function fixtureNaverDirections(optionCodes: string[]): Promise<unknown> {
  const route: Record<string, unknown> = {};
  for (const file of NAVER_FILES) {
    const data = (await readFixture(file)) as { route: Record<string, unknown> };
    for (const [code, value] of Object.entries(data.route)) {
      if (optionCodes.includes(code)) route[code] = value;
    }
  }
  const missing = optionCodes.filter((c) => !(c in route));
  if (missing.length) throw new Error(`픽스처에 없는 네이버 옵션: ${missing.join(", ")}`);
  return { code: 0, message: "fixture", route };
}

export async function fixtureTmapRoute(searchOption: string): Promise<unknown> {
  return readFixture(`tmap/route_seoul-gangnam_opt${searchOption}.json`);
}

/** 검색어와 상관없이 저장된 '강남역' 검색 결과 */
export async function fixtureTmapPois(): Promise<unknown> {
  return readFixture("tmap/pois_gangnam.json");
}

/** 오피넷: 서울역 반경 5km 휘발유 응답 (유종·좌표와 상관없이) */
export async function fixtureOpinetAround(): Promise<unknown> {
  return readFixture("opinet/around_seoul-station_B027_r10000.json");
}

/** 오피넷: 2026-11-26 전국 평균가 응답 */
export async function fixtureOpinetAvgAll(): Promise<unknown> {
  return readFixture("opinet/avgAllPrice.json");
}
