import type { Metadata, Viewport } from "next";
import "./globals.css";
import { colorModeInitScript } from "@/lib/colorMode";

export const metadata: Metadata = {
  title: "Planit · 여행 일정 플래너",
  description: "멀티 트립 관리와 Gemini AI 조사·일정 편집 플래너",
  applicationName: "Planit",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ff385c",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" data-theme="airbnb" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <script dangerouslySetInnerHTML={{ __html: colorModeInitScript() }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
