import type { Metadata, Viewport } from "next";
import { BRAND } from "@/lib/shared/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.description,
  applicationName: BRAND.name,
  // 아이폰 홈 화면에서도 주소 줄 없이 앱처럼 (안드로이드 크롬은 app/manifest.ts)
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: "default" },
  openGraph: { title: BRAND.name, description: BRAND.description, type: "website", locale: "ko_KR" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
