/**
 * 오피넷 주유소 이름(OS_NM)을 지도 검색 결과처럼 짧게 다듬는다 (화면 표시용).
 * 예: "㈜비지에프휴먼넷 치악(부산방향)주유소/충전소" → "치악(부산방향) 주유소"
 *     "㈜버드에너지 광주제일" → "광주제일 주유소"
 * 원래 이름(station.name)은 그대로 두고, 화면에 보일 때만 이 함수를 거친다.
 */

/** 회사 표시: ㈜, (주), 주식회사, (유) 등 */
const CORP_MARK = /㈜|\(\s*주\s*\)|（\s*주\s*）|주식회사|㈲|\(\s*유\s*\)/g;
/** 끝에 붙는 "/충전소", "/LPG충전소" */
const CHARGER_SUFFIX = /\s*\/\s*(?:LPG\s*)?충전소\s*$/i;

/** 마지막 낱말(앞 낱말이 괄호로 이어지면 함께) */
function lastWord(words: string[]): string {
  let i = words.length - 1;
  while (i > 0 && words[i].startsWith("(")) i--;
  return words.slice(i).join(" ");
}

export function shortStationName(raw: string): string {
  const original = raw.trim();
  let s = original.replace(CHARGER_SUFFIX, "").replace(/\s+/g, " ").trim();

  const parts = s.split(CORP_MARK);
  if (parts.length > 1) {
    // 회사 표시 뒤가 지점 이름. 뒤가 비면(이름 끝에 ㈜) 앞을 쓴다.
    const after = parts[parts.length - 1].trim();
    const before = parts.slice(0, -1).join(" ").trim();
    let name = (after || before).replace(/^직영\s*/, "").trim();
    // "㈜버드에너지 광주제일": 회사 표시 바로 뒤의 회사 이름 낱말을 뺀다.
    const words = name.split(" ").filter(Boolean);
    if (words.length > 1) name = lastWord(words);
    s = name;
  } else {
    // 회사 표시가 없어도 "코리아상사 연세주유소", "한국도로공사 xx주유소"처럼
    // 마지막 낱말이 "…주유소"면 앞의 회사 이름을 뺀다.
    const words = s.split(" ").filter(Boolean);
    const last = lastWord(words);
    if (words.length > 1 && /.주유소$/.test(last)) s = last;
  }

  s = s.replace(/(\S)주유소/g, "$1 주유소").trim();
  if (!s || s === "주유소") return original;
  if (!/주유소/.test(s) && !/충전소$/.test(s)) s = `${s} 주유소`;
  return s;
}
