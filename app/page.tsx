import type { Metadata } from "next";
import { HomeClient } from "@/components/HomeClient";
import { isAuthConfigured, isEditorRequest } from "@/lib/auth";
import { defaultTripsRepo } from "@/lib/db/trips";
import type { Trip } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  openGraph: {
    title: "Planit · 여행 일정 플래너",
    description: "멀티 트립 관리와 Gemini AI 조사·일정 편집 플래너",
    type: "website",
    url: "https://planit.kimjunho.kr/",
    images: [
      {
        url: "https://planit.kimjunho.kr/planit-share.jpg",
        width: 1200,
        height: 630,
        alt: "지도 위 여행 동선과 Planit 여행 일정 플래너 로고",
      },
    ],
  },
};

export default async function HomePage() {
  const [tripsResult, isEditor] = await Promise.all([
    defaultTripsRepo()
      .listTrips()
      .then((trips) => ({ trips, error: "" }))
      .catch((err) => {
        console.error("[HomePage] Failed to load trips:", err);
        return { trips: [] as Trip[], error: "여행 목록을 불러오지 못했습니다." };
      }),
    isEditorRequest().catch(() => false),
  ]);

  return (
    <HomeClient
      initial={{
        trips: tripsResult.trips,
        isEditor,
        authConfigured: isAuthConfigured(),
        error: tripsResult.error || undefined,
      }}
    />
  );
}
