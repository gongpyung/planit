import { describe, expect, it } from "vitest";
import {
  buildNaverMapQuery,
  isDomesticKoreaPlace,
  isKoreanAddress,
  isKoreanDestination,
  naverMapSearchUrl,
  normalizeMarkdownMapLinks,
  resolvePlaceMapLink,
} from "@/lib/maps";

describe("maps helpers", () => {
  it("builds URL-encoded Naver Map search URLs and escapes parentheses", () => {
    expect(naverMapSearchUrl("  카페 (본점)  ")).toBe(
      "https://map.naver.com/p/search/%EC%B9%B4%ED%8E%98%20%28%EB%B3%B8%EC%A0%90%29",
    );
    expect(naverMapSearchUrl("   ")).toBe(
      "https://map.naver.com/p/search/%EB%84%A4%EC%9D%B4%EB%B2%84%20%EC%A7%80%EB%8F%84",
    );
  });

  it("extracts concise Korean admin tokens in buildNaverMapQuery without duplicating name tokens", () => {
    expect(
      buildNaverMapQuery("런던베이글뮤지엄 안국", "대한민국 서울특별시 종로구 북촌로4길 20"),
    ).toBe("런던베이글뮤지엄 안국 서울특별시 종로구");
    expect(
      buildNaverMapQuery("서울특별시 종로구 카페", "03057 대한민국 서울특별시 종로구 계동길 5"),
    ).toBe("서울특별시 종로구 카페");
    expect(buildNaverMapQuery("오설록 티뮤지엄")).toBe("오설록 티뮤지엄");
    expect(buildNaverMapQuery("Cafe Onion", "Seoul, South Korea")).toBe("Cafe Onion");
    expect(buildNaverMapQuery("cafeRain", "北海道札幌市中央区南4条西20丁目1-17")).toBe("cafeRain");
  });

  it("detects Korean addresses accurately while rejecting foreign and North Korean addresses", () => {
    expect(isKoreanAddress("대한민국 서울특별시 종로구 사직로 161")).toBe(true);
    expect(isKoreanAddress("제주특별자치도 서귀포시 중문관광로 72")).toBe(true);
    expect(isKoreanAddress("Gyeongbokgung, Jongno-gu, Seoul, South Korea")).toBe(true);
    expect(isKoreanAddress("123 Main St, Busan, Republic of Korea")).toBe(true);
    expect(isKoreanAddress("123 Main St, Seoul, Korea 03057")).toBe(true);

    expect(isKoreanAddress("北海道札幌市中央区南4条西20丁目1-17")).toBe(false);
    expect(isKoreanAddress("홋카이도 삿포로시 주오구")).toBe(false);
    expect(isKoreanAddress("도쿄도 시부야구")).toBe(false);
    expect(isKoreanAddress("Koreatown, Los Angeles, CA")).toBe(false);
    expect(isKoreanAddress("Korea Street, London")).toBe(false);
    expect(isKoreanAddress("Pyongyang, North Korea")).toBe(false);
    expect(isKoreanAddress("조선민주주의인민공화국 평양")).toBe(false);
  });

  it("detects Korean vs foreign destinations", () => {
    expect(isKoreanDestination("부산, 대한민국")).toBe(true);
    expect(isKoreanDestination("제주도")).toBe(true);
    expect(isKoreanDestination("강릉 속초")).toBe(true);
    expect(isKoreanDestination("Seoul, South Korea")).toBe(true);

    expect(isKoreanDestination("삿포로, 홋카이도")).toBe(false);
    expect(isKoreanDestination("시드니, 호주")).toBe(false);
    expect(isKoreanDestination("도쿄, 일본")).toBe(false);
    expect(isKoreanDestination("Tokyo, Japan")).toBe(false);
    expect(isKoreanDestination("")).toBe(false);
  });

  it("resolves domestic vs overseas map links by region, address, and destination priority", () => {
    // Explicit region takes priority over destination
    expect(
      isDomesticKoreaPlace(
        { address: "인천광역시 중구 공항로 272" },
        { region: "KR", destination: "삿포로, 홋카이도" },
      ),
    ).toBe(true);
    expect(
      isDomesticKoreaPlace(
        { address: "北海道札幌市" },
        { region: "JP", destination: "서울" },
      ),
    ).toBe(false);

    // Korean address overrides overseas destination (e.g. Incheon Airport on Sapporo trip)
    const incheon = resolvePlaceMapLink(
      {
        name: "인천국제공항 제1여객터미널",
        address: "대한민국 인천광역시 중구 공항로 272",
        googleMapsUri: "https://maps.google.com/?cid=999",
      },
      { destination: "삿포로, 홋카이도" },
    );
    expect(incheon.provider).toBe("naver");
    expect(incheon.label).toBe("네이버 지도");
    expect(incheon.url).toContain("https://map.naver.com/p/search/");

    // Provided naverMapUrl is preferred for domestic places
    const explicitNaver = resolvePlaceMapLink(
      {
        name: "해운대 암소갈비집",
        address: "부산광역시 해운대구 중동2로10번길 32-10",
        naverMapUrl: "https://map.naver.com/p/search/%ED%95%B4%EC%9A%B4%EB%8C%80",
      },
      { destination: "부산" },
    );
    expect(explicitNaver).toEqual({
      provider: "naver",
      label: "네이버 지도",
      url: "https://map.naver.com/p/search/%ED%95%B4%EC%9A%B4%EB%8C%80",
    });

    // Overseas places prefer googleMapsUri and fall back to googleSearchUrl
    const sapporoWithUri = resolvePlaceMapLink(
      {
        name: "cafeRain x bistroDim.",
        address: "北海道札幌市中央区南4条西20丁目1-17",
        googleMapsUri: "https://maps.google.com/?cid=123",
      },
      { destination: "삿포로, 홋카이도" },
    );
    expect(sapporoWithUri).toEqual({
      provider: "google",
      label: "Google Maps",
      url: "https://maps.google.com/?cid=123",
    });

    const sapporoFallback = resolvePlaceMapLink(
      {
        name: "브라세리 아다지오 (ブラッスリー)",
        address: "北海道札幌市中央区円山西町2丁目20-7",
      },
      { destination: "삿포로, 홋카이도" },
    );
    expect(sapporoFallback.provider).toBe("google");
    expect(sapporoFallback.label).toBe("Google Maps");
    expect(sapporoFallback.url).toMatch(/^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
  });

  it("normalizes unencoded spaces and balanced parentheses inside markdown map links only", () => {
    const raw = [
      "- [Google Maps](https://www.google.com/maps/search/?api=1&query=브라세리 아다지오 (ブラッスリー)) (평점 4.1)",
      "- [네이버 지도](https://map.naver.com/p/search/카페 (본점) 서울)",
      "- [참고 블로그](https://blog.naver.com/test/path (1))",
    ].join("\n");

    const normalized = normalizeMarkdownMapLinks(raw);
    expect(normalized).toContain(
      "[Google Maps](https://www.google.com/maps/search/?api=1&query=브라세리%20아다지오%20%28ブラッスリー%29) (평점 4.1)",
    );
    expect(normalized).toContain(
      "[네이버 지도](https://map.naver.com/p/search/카페%20%28본점%29%20서울)",
    );
    expect(normalized).toContain("[참고 블로그](https://blog.naver.com/test/path (1))");

    // Incomplete streaming markdown link should remain untouched
    const partial = "- [Google Maps](https://www.google.com/maps/search/?api=1&query=카페";
    expect(normalizeMarkdownMapLinks(partial)).toBe(partial);
  });
});
