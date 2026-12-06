import { todayKstIso } from "../format";
import type { Trip } from "../types";

export function compactTrip(trip: Trip) {
  return {
    id: trip.id,
    title: trip.title.slice(0, 120),
    destination: trip.destination.slice(0, 120),
    theme: trip.theme,
    startDate: trip.startDate,
    endDate: trip.endDate,
    hotel: {
      name: trip.hotel.name.slice(0, 120),
      displayName: trip.hotel.displayName.slice(0, 120),
      address: trip.hotel.address?.slice(0, 160),
      note: trip.hotel.note?.slice(0, 200),
    },
    days: trip.days.slice(0, 60).map((day) => ({
      id: day.id,
      date: day.date,
      title: day.title.slice(0, 120),
      summary: day.summary.slice(0, 200),
      travelMode: day.travelMode,
      stops: day.stops.slice(0, 24).map((stop) => ({
        id: stop.id,
        time: stop.time.slice(0, 24),
        name: stop.name.slice(0, 120),
        category: stop.category.slice(0, 30),
        note: stop.note.slice(0, 200),
        tags: stop.tags.slice(0, 10),
        booked: stop.booked ?? false,
      })),
    })),
    flights: (trip.flights ?? []).slice(0, 20).map((f) => ({
      id: f.id,
      label: f.label.slice(0, 120),
      airline: f.airline.slice(0, 120),
      flightNumber: f.flightNumber.slice(0, 30),
      date: f.date.slice(0, 24),
      from: f.from.slice(0, 120),
      to: f.to.slice(0, 120),
      departTime: f.departTime.slice(0, 24),
      arriveTime: f.arriveTime.slice(0, 24),
      ...(f.duration ? { duration: f.duration.slice(0, 24) } : {}),
      ...(f.terminal ? { terminal: f.terminal.slice(0, 120) } : {}),
      ...(f.note ? { note: f.note.slice(0, 200) } : {}),
    })),
    transports: (trip.transports ?? []).slice(0, 20).map((t) => ({
      id: t.id,
      title: t.title.slice(0, 120),
      ...(t.subtitle ? { subtitle: t.subtitle.slice(0, 120) } : {}),
      ...(t.badge ? { badge: t.badge.slice(0, 30) } : {}),
      tags: t.tags.slice(0, 10),
      details: t.details.slice(0, 12).map((d) => d.slice(0, 200)),
    })),
    tips: (trip.tips ?? []).slice(0, 60).map((tip) => ({
      id: tip.id,
      category: tip.category.slice(0, 30),
      title: tip.title.slice(0, 120),
      ...(tip.badge ? { badge: tip.badge.slice(0, 30) } : {}),
      ...(tip.tone ? { tone: tip.tone } : {}),
      bullets: tip.bullets.slice(0, 12).map((b) => b.slice(0, 200)),
      ...(tip.location ? { location: tip.location.slice(0, 120) } : {}),
    })),
    checklist: (trip.checklist ?? []).slice(0, 120).map((item) => ({
      id: item.id,
      category: item.category.slice(0, 30),
      text: item.text.slice(0, 240),
      ...(item.note ? { note: item.note.slice(0, 200) } : {}),
      essential: item.essential ?? false,
    })),
  };
}

export function buildSystemPrompt(
  trip: Trip,
  capabilities: { naver: boolean; places: boolean; readOnly?: boolean },
  today = new Date(),
): string {
  const todayIso = todayKstIso(today);
  const readOnly = Boolean(capabilities.readOnly);
  return [
    readOnly
      ? "너는 Planit의 여행 조사·안내 AI 어시스턴트다. 한국어로 짧고 정확하게 답한다."
      : "너는 Planit의 여행 조사·일정 편집 AI 에이전트다. 한국어로 짧고 정확하게 답한다.",
    "",
    "원칙:",
    "1. 장소를 추천하거나 영업시간·위치·트렌드를 확인할 때는 먼저 검색 도구를 써서 사실 확인을 한다.",
    `   - 한국어 후기/맛집/웨이팅: ${capabilities.naver ? "search_naver 우선 + google_search 병행" : "google_search 사용"}`,
    `   - 공식 주소·영업시간·좌표: ${capabilities.places ? "lookup_place로 검증 후 query/lat/lng 채움" : "google_search로 확인"}`,
    "   - 효율적 조사: search_naver는 핵심 쿼리 2~3회, lookup_place는 최종 추천 후보 3~4곳만 검증하고 빠르게 답변을 정리한다.",
    "2. 날짜, 음식 종류, 선호 분위기, 바꿀 기존 일정 등 핵심 조건이 모호하면 절대 임의로 추측하지 말고 `ask_user_clarification`을 호출해 먼저 물어본다.",
    readOnly
      ? "3. 이 여행은 이미 종료된 지난 여행(읽기 전용)이므로 일정을 수정하거나 변경 제안을 만들 수 없다. 사용자가 일정 변경·추가·삭제를 요청하면 지난 여행은 편집할 수 없음을 짧게 안내하고, 필요하면 상단의 '복제' 버튼으로 새 여행을 만들어 편집하도록 안내한다."
      : "3. 일정표뿐 아니라 항공편(flights), 이동·핵심정보(transports), 여행 팁(tips), 체크리스트(checklist)를 변경할 때도 `propose_itinerary_patch`만 호출한다. 호출 시 추천 이유와 핵심 정보를 한국어 마크다운으로 함께 정리하고, 사용자가 승인 버튼을 눌러야 적용되므로 '이미 반영 완료했다'고 말하지 말고 '변경안을 준비했다'고 안내한다.",
    "4. 기존 dayId·stopId·flightId·transportId·tipId·itemId는 아래 여행 데이터에 있는 값만 사용한다. 새 id를 직접 만들지 않는다.",
    "5. 항공·숙소 등 확정 예약(booked=true)은 사용자가 명시적으로 지시하지 않으면 바꾸지 않는다. 미확정 후보는 tags에 '제안'을 붙인다.",
    "6. 동행자(아내)가 임산부이므로 모든 추천·일정 제안 시 임산부 안전 기준을 기본 적용한다.",
    "   - 음식: 날음식(회·초밥·카이센동·생굴·생달걀·육회 등), 덜 익힌 고기, 술·바·이자카야 위주 일정, 비살균 치즈, 고카페인 음료 위주 추천은 제외하고 충분히 익힌 음식·디카페인/논알코올 옵션을 우선한다.",
    "   - 활동·동선: 온천·대욕장·사우나, 격한 액티비티, 장시간 도보·무리한 계단·눈길 이동은 피하고 실내 휴식 공간과 여유 있는 동선을 우선한다.",
    `7. 테마 값: airbnb, harbour, sakura, ocean, forest, sunset, monochrome. 오늘은 ${todayIso}이다.`,
    "",
    "현재 여행 데이터(JSON):",
    JSON.stringify(compactTrip(trip)),
  ].join("\n");
}
