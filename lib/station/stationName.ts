/**
 * 오피넷 주유소 이름(OS_NM)을 지도 검색 결과처럼 짧게 다듬는다 (화면 표시용).
 * 예: "㈜비지에프휴먼넷 치악(부산방향)주유소/충전소" → "치악(부산방향) 주유소"
 *     "㈜버드에너지 광주제일" → "광주제일 주유소"
 *     "동서울주유소 ㈜그린에너지" → "동서울 주유소"
 *     고속도로 휴게소 주유소는 "만남의광장 휴게소"처럼 (2026-11-27 사용자 요청)
 * 원래 이름(station.name)은 그대로 두고, 화면에 보일 때만 이 함수를 거친다.
 */
import { HIGHWAY } from "@/lib/shared/config";

/** 고속도로 휴게소 주유소 (이름에 휴게소·"(…방향)", 또는 도로공사 알뜰 브랜드) */
export function isRestAreaStation(name: string, brand?: string): boolean {
  return HIGHWAY.stationName.test(name) || (brand !== undefined && HIGHWAY.stationBrands.includes(brand));
}

/** 회사 표시: ㈜, (주), 주식회사, (유) 등 */
const CORP_MARK = /㈜|\(\s*주\s*\)|（\s*주\s*）|주식회사|㈲|\(\s*유\s*\)/;
const CORP_MARK_ALL = new RegExp(CORP_MARK.source, "g");
/** 끝에 붙는 "/충전소", "/LPG충전소" */
const CHARGER_SUFFIX = /\s*\/\s*(?:LPG\s*)?충전소\s*$/i;
/** 회사 표시 없이 앞에 붙는 회사 이름 ("코리아상사 연세주유소", "한국도로공사 …") */
const COMPANY_WORD = /(?:상사|에너지|석유|오일|도로공사|에너비스|농협|산업|유통|물산)$/;
/** 주유소 이름 뒤에 따로 붙는 낱말 ("서하남고속주유소 지점") */
const TRAILING_WORD = /^(?:지점|직영)$/;

/** 회사 표시가 든 낱말에서 회사가 아닌 쪽("…주유소")만 남긴다. 없으면 null */
function stripCorpWord(word: string): string | null {
  const parts = word.split(CORP_MARK_ALL).map((p) => p.replace(/^직영/, "").trim());
  return parts.find((p) => /주유소/.test(p)) ?? null;
}

export function shortStationName(raw: string, brand?: string): string {
  const original = raw.trim();
  const cleaned = original.replace(CHARGER_SUFFIX, "").replace(/\s+/g, " ").trim();
  let words = cleaned.split(" ").filter(Boolean);

  if (words.some((w) => CORP_MARK.test(w))) {
    const kept = words.flatMap((w) => {
      if (!CORP_MARK.test(w)) return [w];
      const rest = stripCorpWord(w);
      return rest ? [rest] : [];
    });
    if (kept.length) {
      words = kept;
    } else {
      // "(주)옥수하이웨이스테이션"처럼 회사 표시를 빼면 남는 낱말이 없을 때: 표시만 지운다
      words = cleaned.replace(CORP_MARK_ALL, " ").replace(/직영/g, " ").split(" ").filter(Boolean);
      if (words.length > 1) words = words.slice(-1);
    }
  }

  // 앞의 회사 이름, 뒤의 "지점" 같은 군더더기
  if (words.length > 1 && COMPANY_WORD.test(words[0])) words = words.slice(1);
  if (words.length > 1 && TRAILING_WORD.test(words[words.length - 1])) words = words.slice(0, -1);

  let s = words.join(" ").replace(/(\S)주유소/g, "$1 주유소").trim();
  if (!s || s === "주유소") return original;
  if (isRestAreaStation(original, brand)) {
    // "치악(부산방향) 주유소" → "치악(부산방향) 휴게소", "덕평휴게소 주유소" → "덕평 휴게소"
    s = s.replace(/(\S)휴게소/g, "$1 휴게소").replace(/\s*(?:휴게소\s*)?주유소/, " 휴게소").trim();
    if (!/휴게소/.test(s)) s = `${s} 휴게소`;
    return s;
  }
  if (!/주유소/.test(s) && !/충전소$/.test(s)) s = `${s} 주유소`;
  return s;
}
