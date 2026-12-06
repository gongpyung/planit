import { type FunctionDeclaration, type Tool, Type } from "@google/genai";
import { buildPatchToolDeclaration } from "../ops-catalog";
export { lookupPlace, searchNaver, stripHtml } from "./providers";

export const AGENT_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "search_naver",
    description:
      "Search Naver blogs, cafes, or web docs for recent Korean traveler reviews, wait times, and practical tips.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "Korean search query (e.g. '오타루 르타오 본점 웨이팅')" },
        target: { type: Type.STRING, description: "blog | cafe | web (default: blog)" },
        limit: { type: Type.NUMBER, description: "Result count from 1 to 5" },
      },
      required: ["query"],
    },
  },
  {
    name: "lookup_place",
    description:
      "Look up official address, opening hours, rating, coordinates (lat/lng), and Google Maps URI via Google Places API.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "Place name + city (e.g. 'LeTAO Main Store Otaru')" },
        region: { type: Type.STRING, description: "ISO country code (e.g. JP, AU, KR)" },
      },
      required: ["query"],
    },
  },
  {
    name: "ask_user_clarification",
    description:
      "Ask the user before proceeding when dates, preferences, budget, transit mode, or target day/stop are too ambiguous to guess.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING, description: "Short, clear question in Korean" },
        context: { type: Type.STRING, description: "One-line Korean explanation of why this choice is needed" },
        options: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "2-4 quick-reply chip labels in Korean",
        },
        allowFreeText: { type: Type.BOOLEAN, description: "Whether free-text input is allowed" },
      },
      required: ["question", "options"],
    },
  },
  buildPatchToolDeclaration(),
];

export function buildGeminiTools(options?: {
  readOnly?: boolean;
  naver?: boolean;
  places?: boolean;
}): Tool[] {
  const declarations = AGENT_FUNCTION_DECLARATIONS.filter((decl) => {
    if (options?.readOnly && decl.name === "propose_itinerary_patch") return false;
    if (options?.naver === false && decl.name === "search_naver") return false;
    if (options?.places === false && decl.name === "lookup_place") return false;
    return true;
  });
  return [{ googleSearch: {} }, { functionDeclarations: declarations }];
}
