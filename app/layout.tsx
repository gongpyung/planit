import type { Metadata, Viewport } from "next";
import "./globals.css";
import { colorModeInitScript } from "@/lib/colorMode";

export const metadata: Metadata = {
  title: "Planit - 여행 계획을 해보자",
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
        <script dangerouslySetInnerHTML={{ __html: colorModeInitScript() }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
