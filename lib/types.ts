export const THEME_IDS = [
  "airbnb",
  "harbour",
  "sakura",
  "ocean",
  "forest",
  "sunset",
  "monochrome",
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export const TRAVEL_MODES = ["walking", "transit", "driving"] as const;

export type TravelMode = (typeof TRAVEL_MODES)[number];

export type Stop = {
  id: string;
  time: string;
  name: string;
  category: string;
  query: string;
  lat?: number;
  lng?: number;
  note: string;
  tags: string[];
  booked?: boolean;
  free?: boolean;
};

export type Day = {
  id: string;
  date: string;
  title: string;
  summary: string;
  travelMode: TravelMode;
  stops: Stop[];
};

export type Hotel = {
  name: string;
  displayName: string;
  query: string;
  lat?: number;
  lng?: number;
  address?: string;
  note?: string;
};

export const TRIP_TABS = ["summary", "itinerary", "tips", "checklist"] as const;
export type TripTab = (typeof TRIP_TABS)[number];

export type FlightLeg = {
  id: string;
  label: string;
  airline: string;
  flightNumber: string;
  date: string;
  from: string;
  to: string;
  departTime: string;
  arriveTime: string;
  duration?: string;
  terminal?: string;
  note?: string;
};

export type TransportInfo = {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  tags: string[];
  details: string[];
  linkUrl?: string;
  linkLabel?: string;
};

export const TIP_TONES = ["neutral", "positive", "warning", "accent"] as const;
export type TipTone = (typeof TIP_TONES)[number];

export type TripTip = {
  id: string;
  category: string;
  title: string;
  badge?: string;
  tone?: TipTone;
  bullets: string[];
  location?: string;
  linkUrl?: string;
  linkLabel?: string;
};

export type ChecklistItem = {
  id: string;
  category: string;
  text: string;
  note?: string;
  essential?: boolean;
};

export type TripData = {
  eyebrow: string;
  startDate?: string;
  endDate?: string;
  heroImage: string;
  hotel: Hotel;
  days: Day[];
  flights?: FlightLeg[];
  transports?: TransportInfo[];
  tips?: TripTip[];
  checklist?: ChecklistItem[];
  aiConstraints?: string[];
};

export type Trip = TripData & {
  id: string;
  title: string;
  destination: string;
  theme: ThemeId;
  visited: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type StopPatch = Partial<Omit<Stop, "id" | "lat" | "lng">> & {
  lat?: number | null;
  lng?: number | null;
};
export type DayPatch = Partial<Omit<Day, "id" | "stops">>;
export type HotelPatch = Partial<Hotel>;
export type TripMetaPatch = Partial<
  Pick<Trip, "title" | "destination" | "eyebrow" | "heroImage" | "startDate" | "endDate">
>;
export type FlightPatch = Partial<Omit<FlightLeg, "id">>;
export type TransportPatch = Partial<Omit<TransportInfo, "id">>;
export type TipPatch = Partial<Omit<TripTip, "id">>;
export type ChecklistItemPatch = Partial<Omit<ChecklistItem, "id">>;

export type Op =
  | { op: "add_stop"; dayId: string; stop: Stop; index?: number }
  | { op: "update_stop"; dayId: string; stopId: string; patch: StopPatch }
  | { op: "delete_stop"; dayId: string; stopId: string }
  | { op: "move_stop"; dayId: string; stopId: string; toIndex: number }
  | { op: "add_day"; day: Day; index?: number }
  | { op: "update_day"; dayId: string; patch: DayPatch }
  | { op: "delete_day"; dayId: string }
  | { op: "set_travel_mode"; dayId: string; travelMode: TravelMode }
  | { op: "set_theme"; theme: ThemeId }
  | { op: "set_hotel"; patch: HotelPatch }
  | { op: "set_trip"; patch: TripMetaPatch }
  | { op: "add_flight"; flight: FlightLeg; index?: number }
  | { op: "update_flight"; flightId: string; patch: FlightPatch }
  | { op: "delete_flight"; flightId: string }
  | { op: "add_transport"; transport: TransportInfo; index?: number }
  | { op: "update_transport"; transportId: string; patch: TransportPatch }
  | { op: "delete_transport"; transportId: string }
  | { op: "add_tip"; tip: TripTip; index?: number }
  | { op: "update_tip"; tipId: string; patch: TipPatch }
  | { op: "delete_tip"; tipId: string }
  | { op: "add_checklist_item"; item: ChecklistItem; index?: number }
  | { op: "update_checklist_item"; itemId: string; patch: ChecklistItemPatch }
  | { op: "delete_checklist_item"; itemId: string };

export type OpInput =
  | Exclude<
      Op,
      | { op: "add_stop" }
      | { op: "add_day" }
      | { op: "add_flight" }
      | { op: "add_transport" }
      | { op: "add_tip" }
      | { op: "add_checklist_item" }
    >
  | { op: "add_stop"; dayId: string; stop: Omit<Stop, "id"> & { id?: string }; index?: number }
  | { op: "add_day"; day: Omit<Day, "id"> & { id?: string }; index?: number }
  | { op: "add_flight"; flight: Omit<FlightLeg, "id"> & { id?: string }; index?: number }
  | { op: "add_transport"; transport: Omit<TransportInfo, "id"> & { id?: string }; index?: number }
  | { op: "add_tip"; tip: Omit<TripTip, "id"> & { id?: string }; index?: number }
  | { op: "add_checklist_item"; item: Omit<ChecklistItem, "id"> & { id?: string }; index?: number };

export type AgentStep = {
  id: string;
  tool: "analyze" | "google_search" | "search_naver" | "lookup_place";
  label: string;
  queries?: string[];
  detail?: string;
  status: "running" | "done" | "skipped";
};

export type SourceRef = {
  provider: "naver" | "google" | "places";
  title: string;
  url: string;
  snippet?: string;
};

export type PlaceCard = {
  placeId?: string;
  name: string;
  address?: string;
  rating?: number;
  userRatingCount?: number;
  hours?: string[];
  lat?: number;
  lng?: number;
  googleMapsUri?: string;
  naverMapUrl?: string;
  businessStatus?: string;
};

export type ClarificationRequest = {
  question: string;
  context?: string;
  options: string[];
  allowFreeText: boolean;
};

export type PatchProposal = {
  id: string;
  summary: string;
  ops: Op[];
  status: "pending" | "applied" | "dismissed";
};

export type ChatThread = {
  id: string;
  tripId: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  id: string;
  threadId?: string;
  role: ChatRole;
  content: string;
  steps?: AgentStep[];
  sources?: SourceRef[];
  places?: PlaceCard[];
  clarification?: ClarificationRequest;
  proposal?: PatchProposal;
  warnings?: string[];
  createdAt: string;
};
