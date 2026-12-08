/** CCTV 화면 쪽 표시 규칙 */
import type { Cctv } from "@/lib/shared/types";

export const CCTV_SOURCE = "국가교통정보센터";
export const CCTV_DELAY_NOTE = "실시간이 아니며 수 초~수십 초 늦을 수 있어요";
export const ROAD_TYPE_LABEL: Record<Cctv["roadType"], string> = { ex: "고속도로", its: "국도" };

export type CctvMedia = "hls" | "video" | "image";

/** 재생 방식: HLS(m3u8) / 동영상 파일 / 사진. ITS cctvformat 값은 실제 응답 확인 전이라 주소 확장자도 함께 본다 */
export function mediaOf(c: Pick<Cctv, "streamUrl" | "format">): CctvMedia {
  const f = c.format.toLowerCase();
  const path = c.streamUrl.split("?")[0].toLowerCase();
  if (f.includes("hls") || path.endsWith(".m3u8")) return "hls";
  if (/(jpe?g|png|gif|image|still)/.test(f) || /\.(jpe?g|png|gif)$/.test(path)) return "image";
  return "video";
}

/** http 주소는 https 페이지에서 막히므로(mixed content) 재생할 수 없다고 본다 */
export function isPlayableUrl(url: string): boolean {
  return /^https:\/\//i.test(url);
}
