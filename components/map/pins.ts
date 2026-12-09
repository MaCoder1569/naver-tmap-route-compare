/**
 * 출발·도착·경유지 핀 (2026-12-09 사용자: "네이버처럼").
 * 물방울 모양 핀 안에 "출발"(초록)·"도착"(빨강)·경유지 번호를 넣고, 아래 뾰족한 끝이 좌표를 가리킨다.
 * 직접 그린 SVG이며 네이버 이미지 자원은 쓰지 않는다.
 * 지도 어댑터(네이버·SVG 공통)에는 anchor [0, 0] 으로 넘기고, 끝점 맞춤은 바깥 div 의 transform 으로 한다.
 */

export const PIN_COLORS = {
  origin: "#16a34a",
  destination: "#ef4444",
  waypoint: "#374151",
} as const;

/** 물방울 핀: 지름 w 원 + 아래 끝. viewBox 높이는 w*1.3 */
function teardrop(w: number, color: string, label: string, fontPx: number): string {
  const r = w / 2 - 1.5; // 테두리 두께 여유
  const cx = w / 2;
  const h = Math.round(w * 1.3);
  const tipY = h - 1;
  const path =
    `M${cx} ${tipY}` +
    ` C${cx - r * 0.3} ${cx + r * 1.35} ${cx - r} ${cx + r * 0.75} ${cx - r} ${cx}` +
    ` A${r} ${r} 0 1 1 ${cx + r} ${cx}` +
    ` C${cx + r} ${cx + r * 0.75} ${cx + r * 0.3} ${cx + r * 1.35} ${cx} ${tipY}Z`;
  return (
    `<div style="transform:translate(-50%,-100%);width:${w}px;height:${h}px;line-height:0;` +
    `filter:drop-shadow(0 1px 2px rgba(0,0,0,.35));pointer-events:none">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<path d="${path}" fill="${color}" stroke="#fff" stroke-width="2"/>` +
    `<text x="${cx}" y="${cx}" dy="0.36em" text-anchor="middle" fill="#fff" ` +
    `font-family="system-ui,-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif" ` +
    `font-size="${fontPx}" font-weight="700" letter-spacing="-0.3">${label}</text>` +
    `</svg></div>`
  );
}

export const endpointPinHtml = (kind: "origin" | "destination") =>
  teardrop(32, PIN_COLORS[kind], kind === "origin" ? "출발" : "도착", 10.5);

export const waypointPinHtml = (n: number) => teardrop(24, PIN_COLORS.waypoint, String(n), 11);

export const MY_LOCATION_COLOR = "#2563eb";

/**
 * 내 위치: 흰 테두리 파란 점 + 옅은 원. 방향을 알면 그쪽으로 펼쳐진 부채꼴(네이버 앱처럼).
 * 가운데가 좌표 (바깥 div 를 -50%,-50% 로 옮긴다).
 */
export function myLocationHtml(heading: number | null): string {
  const s = 80;
  const c = s / 2;
  const cone =
    heading === null
      ? ""
      : `<defs><radialGradient id="me-cone" cx="${c}" cy="${c}" r="${c}" gradientUnits="userSpaceOnUse">` +
        `<stop offset="0" stop-color="${MY_LOCATION_COLOR}" stop-opacity=".55"/>` +
        `<stop offset="1" stop-color="${MY_LOCATION_COLOR}" stop-opacity="0"/></radialGradient></defs>` +
        `<path d="M${c} ${c}L${c - 20} ${c - 30}A36 36 0 0 1 ${c + 20} ${c - 30}Z" fill="url(#me-cone)" ` +
        `transform="rotate(${Math.round(heading)} ${c} ${c})"/>`;
  return (
    `<div style="transform:translate(-50%,-50%);width:${s}px;height:${s}px;line-height:0;pointer-events:none">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">` +
    cone +
    `<circle cx="${c}" cy="${c}" r="15" fill="${MY_LOCATION_COLOR}" fill-opacity=".15"/>` +
    `<circle cx="${c}" cy="${c}" r="8" fill="${MY_LOCATION_COLOR}" stroke="#fff" stroke-width="3"/>` +
    `</svg></div>`
  );
}
