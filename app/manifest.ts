import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/shared/brand";

/**
 * 홈 화면에 설치한 웹앱 정보 (2026-12-19 사용자: 크롬으로 설치해 열면 위에 주소 줄이 보여 없애 달라고 함).
 * display "standalone" 이라야 주소 줄 없이 앱처럼 열린다. 설치 조건(크롬)인 192·512 아이콘을 함께 준다.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.name,
    description: BRAND.description,
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
