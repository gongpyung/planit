import { setTimeout as delay } from "node:timers/promises";
import { ApiError } from "@google/genai";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage, Trip } from "@/lib/types";

vi.mock("node:timers/promises", { spy: true });

import { formatHistoryTurn, normalizeTurns, runAgentTurn } from "@/lib/ai/agent";
import { createDefaultProviders, type StreamClient } from "@/lib/ai/providers";

const sampleTrip: Trip = {
  id: "trip-sapporo",
  title: "삿포로",
  destination: "삿포로",
  eyebrow: "12월 17일 - 18일",
  startDate: "2026-12-17",
  endDate: "2026-12-18",
  heroImage: "",
  theme: "airbnb",
  visited: [],
  version: 1,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  hotel: { name: "Granbell", displayName: "그랑벨", query: "Granbell Sapporo" },
  days: [
    { id: "sp-d1", date: "2026-12-17", title: "1일차", summary: "", travelMode: "transit", stops: [] },
  ],
};

const history: ChatMessage[] = [
  {
    id: "msg-u1",
    role: "user",
    content: "맛집 찾아줘",
    createdAt: "2026-11-29T00:00:00.000Z",
  },
  {
    id: "msg-a1",
    role: "assistant",
    content: "어떤 메뉴가 좋으신가요?",
    clarification: {
      question: "어떤 메뉴가 좋으신가요?",
      context: "저녁 식사 기준으로 추천합니다.",
      options: ["스프카레", "라멘"],
      allowFreeText: true,
    },
    createdAt: "2026-11-29T00:00:01.000Z",
  },
];

function fakeStream(chunks: any[]) {
  return (async function* () {
    for (const c of chunks) yield c;
  })();
}

describe("Gemini agent loop", () => {
  const prevEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...prevEnv };
    vi.mocked(delay).mockReset();
    vi.unstubAllGlobals();
  });

  it.each([
    { override: undefined, model: "gemini-4-hydrogen" },
    { override: "gemini-3.5-flash-lite", model: "gemini-3.5-flash-lite" },
  ])("backs off twice on 503 and continues on $model", async ({ override, model }) => {
    const unavailable = new ApiError({ status: 503, message: "UNAVAILABLE" });
    vi.mocked(delay).mockResolvedValue(undefined);
    const generateContentStream = vi.fn<StreamClient["models"]["generateContentStream"]>()
      .mockRejectedValueOnce(unavailable)
      .mockImplementationOnce(async () => (async function* () {
        throw unavailable;
      })())
      .mockResolvedValueOnce(fakeStream([{ candidates: [{ content: { parts: [{ text: "일정 요약입니다." }] } }] }]));

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      history: [],
      userMessage: "일정 요약",
      emit: () => {},
      providers: createDefaultProviders({
        apiKey: "test-key",
        client: { models: { generateContentStream } },
        env: { GEMINI_MODEL: override },
      }),
    });

    expect(result.content).toBe("일정 요약입니다.");
    expect(generateContentStream.mock.calls.map(([req]) => req.model)).toEqual([model, model, model]);
    expect(vi.mocked(delay).mock.calls.map(([ms]) => ms)).toEqual([500, 1500]);
    const signal = generateContentStream.mock.calls[0][0].config.abortSignal;
    expect(vi.mocked(delay).mock.calls.every(([, , options]) => options?.signal === signal)).toBe(true);
  });

  it.each([
    { status: 400, chunk: "none", attempts: 1 },
    { status: 503, chunk: "text", attempts: 1 },
    { status: 503, chunk: "thought", attempts: 1 },
    { status: 503, chunk: "none", attempts: 3 },
  ])("limits Gemini status $status to $attempts attempt(s) after $chunk", async ({ status, chunk, attempts }) => {
    const error = new ApiError({ status, message: "Gemini request failed" });
    const text = "이미 보낸 답변";
    const deltas: string[] = [];
    vi.mocked(delay).mockResolvedValue(undefined);
    const generateContentStream = vi.fn(async (_req: { model: string }) => (async function* () {
      if (chunk !== "none") {
        yield { candidates: [{ content: { parts: [{ text, thought: chunk === "thought" }] } }] };
      }
      throw error;
    })());

    await expect(runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      history: [],
      userMessage: "일정 요약",
      emit: (event, data) => {
        if (event === "delta" && "text" in data) deltas.push(data.text);
      },
      providers: { streamClient: { models: { generateContentStream } } },
    })).rejects.toBe(error);

    expect(deltas).toEqual(chunk === "text" ? [text] : []);
    expect(generateContentStream.mock.calls.map(([req]) => req.model))
      .toEqual(Array.from({ length: attempts }, () => "gemini-4-hydrogen"));
    expect(delay).toHaveBeenCalledTimes(attempts - 1);
  });

  it.each(["abort", "timeout"])("stops the 503 backoff on %s", async (reason) => {
    const controller = new AbortController();
    const generateContentStream = vi.fn().mockRejectedValue(new ApiError({ status: 503, message: "UNAVAILABLE" }));
    const turn = runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      history: [],
      userMessage: "일정 요약",
      emit: () => {},
      signal: controller.signal,
      timeoutMs: reason === "timeout" ? 100 : undefined,
      providers: { streamClient: { models: { generateContentStream } } },
    });
    if (reason === "abort") {
      await vi.waitFor(() => expect(delay).toHaveBeenCalled(), { interval: 1 });
      controller.abort();
    }

    const result = await turn;
    expect(delay).toHaveBeenCalledTimes(1);
    expect(generateContentStream).toHaveBeenCalledTimes(1);
    if (reason === "timeout") expect(result.warnings).toHaveLength(1);
  });

  it("formats stored clarification context and options for the model", () => {
    expect(formatHistoryTurn(history[1])).toEqual({
      role: "assistant",
      content: "어떤 메뉴가 좋으신가요?\n저녁 식사 기준으로 추천합니다.\n[선택지: 스프카레 / 라멘]",
    });
  });

  it("creates adapters using the supplied credentials and fetch implementation", async () => {
    const client = { models: { generateContentStream: vi.fn() } };
    const fetchImpl = vi.fn().mockImplementation(async () => Response.json({}));
    const providers = createDefaultProviders({
      apiKey: "gemini",
      client,
      fetchImpl,
      env: { NAVER_CLIENT_ID: "id", NAVER_CLIENT_SECRET: "secret", GOOGLE_PLACES_API_KEY: "places" },
    });
    await providers.searchNaver!({ query: "저녁" });
    await providers.lookupPlace!({ query: "Sapporo" });
    expect(fetchImpl.mock.calls[0][1].headers).toMatchObject({
      "X-NCP-APIGW-API-KEY-ID": "id",
      "X-NCP-APIGW-API-KEY": "secret",
    });
    expect(fetchImpl.mock.calls[1][1].headers).toMatchObject({ "X-Goog-Api-Key": "places" });

    const missing = createDefaultProviders({ apiKey: "gemini", client, env: { NAVER_CLIENT_ID: "id" } });
    expect(missing.searchNaver).toBeUndefined();
    expect(missing.lookupPlace).toBeUndefined();
  });

  it("normalizes turns by dropping leading assistant messages and merging consecutive same-role turns", () => {
    expect(
      normalizeTurns([
        { role: "assistant", content: "안녕하세요" },
        { role: "user", content: "안녕" },
        { role: "user", content: "삿포로 맛집 알려줘" },
        { role: "assistant", content: "네" },
      ]),
    ).toEqual([
      { role: "user", content: "안녕\n삿포로 맛집 알려줘" },
      { role: "assistant", content: "네" },
    ]);
  });

  it("stops immediately on ask_user_clarification and emits HITL clarification event", async () => {
    const events: Array<{ event: string; data: any }> = [];
    const generateContentStream = vi.fn(async () =>
      fakeStream([
        {
          candidates: [
            {
              content: {
                parts: [
                  { text: "식사 스타일을 먼저 고르실래요?" },
                  {
                    functionCall: {
                      name: "ask_user_clarification",
                      args: {
                        question: "저녁 메뉴는 어떤 쪽이 좋으신가요?",
                        options: ["징기스칸", "스프카레", "해산물 이자카야"],
                        allowFreeText: true,
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      ]),
    );

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "저녁 추천해서 넣어줘" }],
      emit: (event, data) => events.push({ event, data }),
      client: { models: { generateContentStream } },
    });

    expect(generateContentStream).toHaveBeenCalledTimes(1);
    expect(result.clarification?.options).toHaveLength(3);
    expect(events.some((e) => e.event === "clarification")).toBe(true);
    expect(result.proposal).toBeUndefined();
  });

  it("asks for clarification before running searches or making a proposal in the same batch", async () => {
    const calls = [
      { name: "lookup_place", args: { query: "Sapporo" } },
      { name: "propose_itinerary_patch", args: { ops: [{ op: "add_tip", tip: { title: "Tip" } }] } },
      { name: "ask_user_clarification", args: { question: "어느 날인가요?", options: ["1일차", "2일차"] } },
      { name: "search_naver", args: { query: "맛집" } },
    ];
    const generateContentStream = vi.fn(async () => fakeStream([{
      candidates: [{ content: { parts: calls.map((functionCall) => ({ functionCall })) } }],
    }]));
    const searchNaver = vi.fn();
    const lookupPlace = vi.fn();
    const emit = vi.fn();
    const result = await runAgentTurn({
      apiKey: "test",
      trip: sampleTrip,
      turns: [{ role: "user", content: "찾아줘" }],
      emit,
      providers: { streamClient: { models: { generateContentStream } }, searchNaver, lookupPlace },
    });

    expect(result.clarification?.question).toBe("어느 날인가요?");
    expect(result.steps.map((s) => s.tool)).toEqual(["analyze"]);
    expect(emit.mock.calls.map(([event]) => event)).not.toContain("proposal");
    expect(result.proposal).toBeUndefined();
    expect(searchNaver).not.toHaveBeenCalled();
    expect(lookupPlace).not.toHaveBeenCalled();
    expect(generateContentStream).toHaveBeenCalledTimes(1);
  });

  it("validates propose_itinerary_patch via normalizeOps and emits proposal without mutating trip", async () => {
    const events: Array<{ event: string; data: any }> = [];
    const client = {
      models: {
        generateContentStream: async () =>
          fakeStream([
            {
              candidates: [
                {
                  groundingMetadata: {
                    groundingChunks: [{ web: { title: "Sapporo Guide", uri: "https://example.com" } }],
                  },
                  content: {
                    parts: [
                      { text: "후보 1곳을 1일차에 넣는 제안입니다." },
                      {
                        functionCall: {
                          name: "propose_itinerary_patch",
                          args: {
                            summary: "1일차 저녁 스스키노 추가",
                            ops: [
                              {
                                op: "add_stop",
                                dayId: "sp-d1",
                                stop: { time: "19:00", name: "다루마 본점", category: "식당", query: "다루마 본점 삿포로" },
                              },
                            ],
                          },
                        },
                      },
                    ],
                  },
                },
              ],
            },
          ]),
      },
    };

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "1일차에 다루마 본점 추가해줘" }],
      emit: (event, data) => events.push({ event, data }),
      client,
    });

    expect(result.proposal?.status).toBe("pending");
    expect(result.proposal?.ops).toHaveLength(1);
    expect(result.sources[0].url).toBe("https://example.com");
    expect(sampleTrip.days[0].stops).toHaveLength(0);
    expect(events.some((e) => e.event === "proposal")).toBe(true);
  });

  it("normalizes add_tip and add_checklist_item ops in propose_itinerary_patch with freshly minted IDs", async () => {
    const events: Array<{ event: string; data: any }> = [];
    const client = {
      models: {
        generateContentStream: async () =>
          fakeStream([
            {
              candidates: [
                {
                  content: {
                    parts: [
                      { text: "팁과 준비물을 제안 카드에 담았습니다." },
                      {
                        functionCall: {
                          name: "propose_itinerary_patch",
                          args: {
                            summary: "겨울 삿포로 팁 및 방한 준비물 추가",
                            ops: [
                              {
                                op: "add_tip",
                                tip: {
                                  id: "client-tip-1",
                                  category: "안전·주의",
                                  title: "눈길 미끄럼 주의",
                                  tone: "warning",
                                  bullets: ["아이젠 또는 미끄럼 방지 신발 착용"],
                                },
                              },
                              {
                                op: "add_checklist_item",
                                item: {
                                  id: "client-check-1",
                                  category: "의류·방한",
                                  text: "미끄럼 방지 방한부츠",
                                  essential: true,
                                },
                              },
                            ],
                          },
                        },
                      },
                    ],
                  },
                },
              ],
            },
          ]),
      },
    };

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "눈길 주의 팁이랑 방한부츠 체크리스트 추가해줘" }],
      emit: (event, data) => events.push({ event, data }),
      client,
    });

    expect(result.proposal?.status).toBe("pending");
    expect(result.proposal?.ops).toHaveLength(2);

    const [tipOp, checkOp] = result.proposal!.ops;
    expect(tipOp).toMatchObject({
      op: "add_tip",
      tip: {
        category: "안전·주의",
        title: "눈길 미끄럼 주의",
        tone: "warning",
        bullets: ["아이젠 또는 미끄럼 방지 신발 착용"],
      },
    });
    expect(tipOp.op === "add_tip" && tipOp.tip.id).toMatch(/^tip-/);
    expect(tipOp.op === "add_tip" && tipOp.tip.id).not.toBe("client-tip-1");

    expect(checkOp).toMatchObject({
      op: "add_checklist_item",
      item: {
        category: "의류·방한",
        text: "미끄럼 방지 방한부츠",
        essential: true,
      },
    });
    expect(checkOp.op === "add_checklist_item" && checkOp.item.id).toMatch(/^check-/);
    expect(checkOp.op === "add_checklist_item" && checkOp.item.id).not.toBe("client-check-1");
    expect(events.some((e) => e.event === "proposal")).toBe(true);
  });

  it("runs a multi-step ReAct loop passing search_naver functionResponse to the next step", async () => {
    process.env.NAVER_CLIENT_ID = "naver-id";
    process.env.NAVER_CLIENT_SECRET = "naver-secret";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            items: [
              {
                title: "<b>스프카레 가라쿠</b> 웨이팅 후기",
                description: "오픈 30분 전 대기 추천",
                link: "https://blog.naver.com/garaku/1",
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    const capturedSnapshots: any[] = [];
    const generateContentStream = vi.fn(async (req: any) => {
      capturedSnapshots.push(JSON.parse(JSON.stringify(req.contents)));
      if (capturedSnapshots.length === 1) {
        return fakeStream([
          {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        name: "search_naver",
                        args: { query: "삿포로 스프카레 가라쿠", target: "blog", limit: 2 },
                      },
                    },
                  ],
                },
              },
            ],
          },
        ]);
      }
      return fakeStream([
        {
          candidates: [
            {
              content: {
                parts: [
                  { text: "후기를 확인해 1일차 점심에 넣었습니다." },
                  {
                    functionCall: {
                      name: "propose_itinerary_patch",
                      args: {
                        summary: "1일차 점심 가라쿠 추가",
                        ops: [
                          {
                            op: "add_stop",
                            dayId: "sp-d1",
                            stop: { time: "12:00", name: "스프카레 가라쿠", category: "식당", query: "가라쿠 삿포로" },
                          },
                        ],
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      ]);
    });

    const events: Array<{ event: string; data: any }> = [];
    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "스프카레 맛집 찾아서 1일차에 넣어줘" }],
      emit: (event, data) => events.push({ event, data }),
      client: { models: { generateContentStream } },
    });

    expect(generateContentStream).toHaveBeenCalledTimes(2);
    const secondCallContents = capturedSnapshots[1];
    const fnResponseTurn = secondCallContents[secondCallContents.length - 1];
    expect(fnResponseTurn.role).toBe("user");
    expect(fnResponseTurn.parts[0].functionResponse.name).toBe("search_naver");
    expect(fnResponseTurn.parts[0].functionResponse.response).toEqual({
      ok: true,
      items: [{
        title: "스프카레 가라쿠 웨이팅 후기",
        snippet: "오픈 30분 전 대기 추천",
        url: "https://blog.naver.com/garaku/1",
      }],
    });
    expect(result.steps.map((s) => s.tool)).toEqual(["analyze", "search_naver"]);
    expect(result.steps.every((s) => s.status === "done")).toBe(true);
    expect(result.steps[1].queries).toEqual(["삿포로 스프카레 가라쿠"]);
    expect(result.steps[1].detail).toBe("1건 확인");
    expect(result.sources[0].url).toBe("https://blog.naver.com/garaku/1");
    expect(result.proposal?.ops).toHaveLength(1);
    expect(events.some((e) => e.event === "step")).toBe(true);
    expect(events.some((e) => e.event === "proposal")).toBe(true);
  });

  it("forwards abort signal to generateContentStream and stops looping when aborted", async () => {
    const controller = new AbortController();
    let capturedSignal: AbortSignal | undefined;
    const generateContentStream = vi.fn(async (req: any) => {
      capturedSignal = req.config?.abortSignal;
      controller.abort();
      return fakeStream([
        {
          candidates: [
            {
              content: {
                parts: [
                  { text: "부분 응답" },
                  {
                    functionCall: {
                      name: "search_naver",
                      args: { query: "삿포로 맛집" },
                    },
                  },
                ],
              },
            },
          ],
        },
      ]);
    });

    await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "맛집 찾아줘" }],
      emit: () => {},
      client: { models: { generateContentStream } },
      signal: controller.signal,
    });

    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(true);
    expect(generateContentStream).toHaveBeenCalledTimes(1);
  });

  it("enables includeServerSideToolInvocations and ignores thought parts in delta/content", async () => {
    let capturedConfig: any;
    const events: Array<{ event: string; data: any }> = [];
    const generateContentStream = vi.fn(async (req: any) => {
      capturedConfig = req.config;
      return fakeStream([
        {
          candidates: [
            {
              content: {
                parts: [
                  { text: "내부 생각", thought: true },
                  { text: "오도리 공원을 추천합니다." },
                ],
              },
            },
          ],
        },
      ]);
    });

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "추천" }],
      emit: (event, data) => events.push({ event, data }),
      client: { models: { generateContentStream } },
    });

    expect(capturedConfig?.toolConfig).toEqual({ includeServerSideToolInvocations: true });
    expect(result.content).toBe("오도리 공원을 추천합니다.");
    expect(events.filter((e) => e.event === "delta").map((e) => e.data.text)).toEqual([
      "오도리 공원을 추천합니다.",
    ]);
  });

  it("emits live analyze, GOOGLE_SEARCH_WEB toolCall/toolResponse steps with queries, and grounding sources", async () => {
    const events: Array<{ event: string; data: any }> = [];
    const generateContentStream = vi.fn(async () =>
      fakeStream([
        {
          candidates: [
            {
              content: {
                parts: [
                  {
                    toolCall: {
                      id: "gs_1",
                      toolType: "GOOGLE_SEARCH_WEB",
                      args: { queries: ["부천 신중동 날씨", "부천 내일 기온"] },
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          candidates: [
            {
              content: {
                parts: [
                  {
                    toolResponse: {
                      id: "gs_1",
                      toolType: "GOOGLE_SEARCH_WEB",
                      response: {},
                    },
                  },
                ],
              },
              groundingMetadata: {
                webSearchQueries: ["부천 신중동 날씨", "부천 내일 기온"],
                groundingChunks: [
                  { web: { uri: "https://weather.example.com/bucheon", title: "부천 예보" } },
                ],
              },
            },
          ],
        },
        {
          candidates: [
            {
              content: {
                parts: [{ text: "### 11월 30일\n맑음" }],
              },
            },
          ],
        },
      ]),
    );

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "부천 날씨 알려줘" }],
      emit: (event, data) => events.push({ event, data }),
      client: { models: { generateContentStream } },
    });

    expect(result.steps.map((s) => [s.tool, s.status])).toEqual([
      ["analyze", "done"],
      ["google_search", "done"],
    ]);
    expect(result.steps[1].queries).toEqual(["부천 신중동 날씨", "부천 내일 기온"]);
    expect(result.steps[1].detail).toBe("출처 1건 확인");
    expect(result.sources).toEqual([
      {
        provider: "google",
        title: "부천 예보",
        url: "https://weather.example.com/bucheon",
      },
    ]);
    const stepEvents = events.filter((e) => e.event === "step").map((e) => [e.data.tool, e.data.status]);
    expect(stepEvents).toContainEqual(["analyze", "running"]);
    expect(stepEvents).toContainEqual(["google_search", "running"]);
    expect(stepEvents).toContainEqual(["google_search", "done"]);
    expect(events.some((e) => e.event === "sources")).toBe(true);
  });

  it("continues the loop with narrowed tools and executes parallel searches when propose_itinerary_patch has no text", async () => {
    const events: Array<{ event: string; data: any }> = [];
    const capturedRequests: any[] = [];
    const search = {
      functionCall: { id: "nv-wait", name: "search_naver", args: { query: "토리톤스시 마루야마점 목요일 웨이팅 예약" } },
    };
    const patch = {
      functionCall: {
        id: "fc-prop-1",
        name: "propose_itinerary_patch",
        args: {
          summary: "1일차 저녁 토리톤스시 마루야마점으로 변경",
          ops: [{
            op: "add_stop",
            dayId: "sp-d1",
            stop: {
              time: "19:00",
              name: "토리톤스시 마루야마점",
              category: "식당",
              query: "토리톤스시 마루야마점 삿포로",
            },
          }],
        },
      },
    };
    const generateContentStream = vi.fn(async (req: any) => {
      capturedRequests.push(JSON.parse(JSON.stringify(req)));
      if (capturedRequests.length === 1) {
        return fakeStream([{ candidates: [{ content: { parts: [search, patch] } }] }]);
      }
      return fakeStream([{
        candidates: [{
          content: {
            parts: [{
              text: "1일차 저녁을 **토리톤스시 마루야마점**으로 변경하는 제안을 준비했습니다(승인 후 반영). 사전 예약은 불가하며 목요일 저녁에도 30~50분 웨이팅이 있습니다.",
            }],
          },
        }],
      }]);
    });

    const searchNaver = vi.fn(async () => ({
      ok: true,
      items: [{ title: "마루야마점 후기", snippet: "예약 불가, 평일 저녁 40분 대기", url: "https://blog.naver.com/triton/1" }],
      sources: [{ provider: "naver" as const, title: "마루야마점 후기", url: "https://blog.naver.com/triton/1" }],
    }));

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "마루야점으로 일정을 넣어줘. 예약이 가능한지, 목요일 저녁 웨이팅도 알려줘" }],
      emit: (event, data) => events.push({ event, data }),
      providers: { streamClient: { models: { generateContentStream } }, searchNaver },
    });

    expect(generateContentStream).toHaveBeenCalledTimes(2);
    expect(searchNaver).toHaveBeenCalledTimes(1);
    expect(result.proposal?.ops).toHaveLength(1);
    expect(result.sources).toHaveLength(1);
    expect(result.content).toContain("사전 예약은 불가");
    expect(result.content).toContain("웨이팅");
    // Step 2 keeps research tools but strips propose_itinerary_patch and ask_user_clarification.
    const step2Decls = capturedRequests[1].config.tools[1].functionDeclarations.map((d: any) => d.name);
    expect(step2Decls).toEqual(["search_naver"]);
    const responseTurn = capturedRequests[1].contents[capturedRequests[1].contents.length - 1];
    expect(responseTurn.parts[0].functionResponse).toMatchObject({
      id: "nv-wait",
      name: "search_naver",
      response: { ok: true },
    });
    expect(responseTurn.parts[1].functionResponse).toMatchObject({
      id: "fc-prop-1",
      name: "propose_itinerary_patch",
      response: { ok: true, opsCount: 1 },
    });
  });

  it("bounds post-proposal follow-up research to 1 step and rejects duplicate proposals or clarifications", async () => {
    const events: Array<{ event: string; data: any }> = [];
    const capturedRequests: any[] = [];
    const firstPatch = {
      functionCall: {
        id: "fc-prop-1",
        name: "propose_itinerary_patch",
        args: {
          summary: "1일차 저녁 토리톤스시 추가",
          ops: [{
            op: "add_stop",
            dayId: "sp-d1",
            stop: { time: "19:00", name: "토리톤스시 마루야마점", category: "식당", query: "토리톤스시 마루야마점" },
          }],
        },
      },
    };
    const duplicatePatch = {
      functionCall: {
        id: "fc-prop-2",
        name: "propose_itinerary_patch",
        args: {
          summary: "중복 제안",
          ops: [{ op: "set_theme", theme: "ocean" }],
        },
      },
    };
    const lateClarify = {
      functionCall: {
        id: "fc-clarify-late",
        name: "ask_user_clarification",
        args: { question: "어느 지점인가요?", options: ["마루야마점"] },
      },
    };
    const followUpSearch = {
      functionCall: {
        id: "nv-follow",
        name: "search_naver",
        args: { query: "토리톤스시 마루야마점 목요일 웨이팅" },
      },
    };

    const generateContentStream = vi.fn(async (req: any) => {
      capturedRequests.push(JSON.parse(JSON.stringify(req)));
      if (capturedRequests.length === 1) {
        return fakeStream([{ candidates: [{ content: { parts: [firstPatch, duplicatePatch] } }] }]);
      }
      if (capturedRequests.length === 2) {
        return fakeStream([{ candidates: [{ content: { parts: [followUpSearch, duplicatePatch, lateClarify] } }] }]);
      }
      return fakeStream([{
        candidates: [{
          content: {
            parts: [{ text: "예약은 불가하며 목요일 저녁 대기 시간은 약 40분입니다. 위 제안 카드에서 적용해 주세요." }],
          },
        }],
      }]);
    });

    const searchNaver = vi.fn(async () => ({
      ok: true,
      items: [{ title: "웨이팅 후기", snippet: "목요일 18시 기준 40분 대기", url: "https://blog.naver.com/wait/1" }],
      sources: [{ provider: "naver" as const, title: "웨이팅 후기", url: "https://blog.naver.com/wait/1" }],
    }));

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "마루야점 넣고 웨이팅 알려줘" }],
      emit: (event, data) => events.push({ event, data }),
      providers: { streamClient: { models: { generateContentStream } }, searchNaver },
    });

    // Call 1: proposal (+ rejected duplicate); Call 2: 1 post-proposal research step (+ rejected dup/clarify); Call 3: tool-free synthesis.
    expect(generateContentStream).toHaveBeenCalledTimes(3);
    expect(capturedRequests[2].config.tools).toBeUndefined();
    expect(searchNaver).toHaveBeenCalledTimes(1);
    expect(result.proposal?.summary).toBe("1일차 저녁 토리톤스시 추가");
    expect(result.clarification).toBeUndefined();
    expect(events.filter((e) => e.event === "proposal")).toHaveLength(1);
    expect(events.some((e) => e.event === "clarification")).toBe(false);
    expect(result.content).toContain("목요일 저녁 대기 시간은 약 40분");

    const step1Responses = capturedRequests[1].contents[capturedRequests[1].contents.length - 1].parts;
    expect(step1Responses[0].functionResponse.response.ok).toBe(true);
    expect(step1Responses[1].functionResponse.response.ok).toBe(false);

    const step2Responses = capturedRequests[2].contents[capturedRequests[2].contents.length - 1].parts;
    expect(step2Responses[0].functionResponse.response.ok).toBe(true);
    expect(step2Responses[1].functionResponse.response.ok).toBe(false);
    expect(step2Responses[2].functionResponse.response.ok).toBe(false);
  });

  it("synthesizes after a proposal on the final step and falls back to the approval notice only when synthesis cannot produce text", async () => {
    const events: Array<{ event: string; data: any }> = [];
    const patch = {
      functionCall: {
        id: "fc-prop-last",
        name: "propose_itinerary_patch",
        args: {
          summary: "1일차 저녁 다루마 본점 추가",
          ops: [{
            op: "add_stop",
            dayId: "sp-d1",
            stop: { time: "19:00", name: "다루마 본점", category: "식당", query: "다루마 본점 삿포로" },
          }],
        },
      },
    };
    const generateContentStream = vi.fn()
      .mockResolvedValueOnce(fakeStream([{ candidates: [{ content: { parts: [patch] } }] }]))
      .mockRejectedValue(new DOMException("Synthesis timed out", "AbortError"));

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "다루마 본점 넣어주고 웨이팅 알려줘" }],
      emit: (event, data) => events.push({ event, data }),
      providers: { streamClient: { models: { generateContentStream } } },
      timeoutMs: 10_000,
      researchBudgetMs: 100,
    });

    // Step 0 creates proposal with no text; Step 1 hits timeout -> synthesis attempted (or skipped) -> falls back to static notice + emits warning.
    const pendingReply = "일정 변경을 제안했습니다. 아래 카드에서 내용을 확인한 뒤 적용할 수 있어요.";
    expect(result.proposal?.ops).toHaveLength(1);
    expect(result.content).toBe(pendingReply);
    expect(events.filter((e) => e.event === "delta")).toEqual([
      { event: "delta", data: { text: pendingReply } },
    ]);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(events.some((e) => e.event === "warnings")).toBe(true);
  });

  it("continues after preamble text from an earlier step when the proposal step emits no text of its own", async () => {
    const capturedRequests: any[] = [];
    const searchNaver = vi.fn(async () => ({
      ok: true,
      items: [{ title: "후기", snippet: "예약 불가", url: "https://blog.naver.com/pre/1" }],
      sources: [{ provider: "naver" as const, title: "후기", url: "https://blog.naver.com/pre/1" }],
    }));
    const generateContentStream = vi.fn(async (req: any) => {
      capturedRequests.push(JSON.parse(JSON.stringify(req)));
      if (capturedRequests.length === 1) {
        return fakeStream([{
          candidates: [{
            content: {
              parts: [
                { text: "확인해 볼게요." },
                { functionCall: { id: "nv-1", name: "search_naver", args: { query: "마루야마점 예약" } } },
              ],
            },
          }],
        }]);
      }
      if (capturedRequests.length === 2) {
        return fakeStream([{
          candidates: [{
            content: {
              parts: [{
                functionCall: {
                  id: "fc-prop-1",
                  name: "propose_itinerary_patch",
                  args: {
                    summary: "1일차 저녁 변경",
                    ops: [{
                      op: "add_stop",
                      dayId: "sp-d1",
                      stop: { time: "19:00", name: "토리톤스시 마루야마점", category: "식당", query: "토리톤스시 마루야마점" },
                    }],
                  },
                },
              }],
            },
          }],
        }]);
      }
      return fakeStream([{
        candidates: [{
          content: {
            parts: [{ text: "예약은 불가하며 현장 대기만 가능합니다." }],
          },
        }],
      }]);
    });

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "마루야점 넣고 예약 가능한지 알려줘" }],
      emit: () => {},
      providers: { streamClient: { models: { generateContentStream } }, searchNaver },
    });

    expect(generateContentStream).toHaveBeenCalledTimes(3);
    expect(result.proposal?.ops).toHaveLength(1);
    expect(result.content).toContain("예약은 불가하며 현장 대기만 가능합니다.");
  });

  it("recovers from internal research timeout via synthesis turn and warning instead of throwing", async () => {
    process.env.NAVER_CLIENT_ID = "naver-id";
    process.env.NAVER_CLIENT_SECRET = "naver-secret";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            items: [{ title: "후기", description: "내용", link: "https://blog.naver.com/a/1" }],
          }),
          { status: 200 },
        ),
      ),
    );

    const capturedRequests: any[] = [];
    const generateContentStream = vi.fn(async (req: any) => {
      capturedRequests.push(req);
      if (capturedRequests.length === 1) {
        return fakeStream([
          {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        id: "fc-nv-1",
                        name: "search_naver",
                        args: { query: "삿포로 맛집" },
                      },
                    },
                  ],
                },
              },
            ],
          },
        ]);
      }
      if (capturedRequests.length === 2) {
        throw new DOMException("Research step timed out", "AbortError");
      }
      return fakeStream([
        {
          candidates: [
            {
              content: {
                parts: [{ text: "수집된 후기를 바탕으로 정리한 추천 결과입니다." }],
              },
            },
          ],
        },
      ]);
    });

    const events: Array<{ event: string; data: any }> = [];
    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "맛집 찾아줘" }],
      emit: (event, data) => events.push({ event, data }),
      client: { models: { generateContentStream } },
      timeoutMs: 15_000,
      researchBudgetMs: 5_000,
    });

    expect(generateContentStream).toHaveBeenCalledTimes(3);
    expect(capturedRequests[2].config.tools).toBeUndefined();
    expect(result.content).toBe("수집된 후기를 바탕으로 정리한 추천 결과입니다.");
    expect(result.warnings).toContain("조사 시간이 길어 현재까지 수집한 정보로 답변을 정리했습니다.");
    expect(events.some((e) => e.event === "warnings")).toBe(true);
    expect(
      events.filter((e) => e.event === "step" && e.data.tool === "analyze" && e.data.status === "done")
        .length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("runs a tool-free final synthesis turn when MAX_STEPS is exhausted without text", async () => {
    process.env.NAVER_CLIENT_ID = "naver-id";
    process.env.NAVER_CLIENT_SECRET = "naver-secret";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            items: [{ title: "후기", description: "내용", link: "https://blog.naver.com/b/1" }],
          }),
          { status: 200 },
        ),
      ),
    );

    let calls = 0;
    const capturedRequests: any[] = [];
    const generateContentStream = vi.fn(async (req: any) => {
      calls += 1;
      capturedRequests.push(req);
      if (calls <= 5) {
        return fakeStream([
          {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        id: `fc-step-${calls}`,
                        name: "search_naver",
                        args: { query: `삿포로 맛집 ${calls}` },
                      },
                    },
                  ],
                },
              },
            ],
          },
        ]);
      }
      return fakeStream([
        {
          candidates: [
            {
              content: {
                parts: [{ text: "5단계 조사를 요약한 최종 추천입니다." }],
              },
            },
          ],
        },
      ]);
    });

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      turns: [{ role: "user", content: "맛집 찾아줘" }],
      emit: () => {},
      client: { models: { generateContentStream } },
    });

    expect(generateContentStream).toHaveBeenCalledTimes(6);
    expect(capturedRequests[5].config.tools).toBeUndefined();
    expect(result.content).toBe("5단계 조사를 요약한 최종 추천입니다.");
    expect(result.steps.filter((s) => s.tool === "search_naver")).toHaveLength(4);
  });

  it("runs tool calls in parallel, preserves call ids, caps lookups, and deduplicates places", async () => {
    const searchNaver = vi.fn(async () => ({
      ok: true,
      items: [{ title: "블로그", snippet: "요약", url: "https://blog.naver.com/p/1" }],
      sources: [{ provider: "naver" as const, title: "블로그", url: "https://blog.naver.com/p/1" }],
    }));
    let lookupIndex = 0;
    const lookupPlace = vi.fn(async () => {
      lookupIndex += 1;
      const id = lookupIndex <= 2 ? 1 : lookupIndex;
      return {
        ok: true,
        place: { placeId: `plc-${id}`, name: `식당 ${id}` },
        sources: [{ provider: "places" as const, title: `식당 ${id}`, url: `https://maps.google.com/?cid=${id}` }],
      };
    });

    const capturedRequests: any[] = [];
    const generateContentStream = vi.fn(async (req: any) => {
      capturedRequests.push(JSON.parse(JSON.stringify(req)));
      if (capturedRequests.length === 1) {
        return fakeStream([
          {
            candidates: [
              {
                content: {
                  parts: [
                    { functionCall: { id: "nv-1", name: "search_naver", args: { query: "q1" } } },
                    { functionCall: { id: "pl-1", name: "lookup_place", args: { query: "place 1" } } },
                    { functionCall: { id: "pl-2", name: "lookup_place", args: { query: "place 1 dup" } } },
                    { functionCall: { id: "pl-3", name: "lookup_place", args: { query: "place 3" } } },
                    { functionCall: { id: "pl-4", name: "lookup_place", args: { query: "place 4" } } },
                    { functionCall: { id: "pl-5", name: "lookup_place", args: { query: "place 5" } } },
                    { functionCall: { id: "pl-6", name: "lookup_place", args: { query: "place 6 over cap" } } },
                  ],
                },
              },
            ],
          },
        ]);
      }
      return fakeStream([
        {
          candidates: [
            {
              content: {
                parts: [{ text: "병렬 검증을 마쳤습니다." }],
              },
            },
          ],
        },
      ]);
    });

    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      history,
      userMessage: "여러 곳 검증해줘",
      emit: () => {},
      providers: { streamClient: { models: { generateContentStream } }, searchNaver, lookupPlace },
    });

    expect(capturedRequests[0].contents).toEqual([
      { role: "user", parts: [{ text: "맛집 찾아줘" }] },
      { role: "model", parts: [{ text: "어떤 메뉴가 좋으신가요?\n저녁 식사 기준으로 추천합니다.\n[선택지: 스프카레 / 라멘]" }] },
      { role: "user", parts: [{ text: "여러 곳 검증해줘" }] },
    ]);
    expect(capturedRequests[0].config.tools[1].functionDeclarations.map((d: any) => d.name))
      .toEqual(expect.arrayContaining(["search_naver", "lookup_place"]));
    const responseTurn = capturedRequests[1].contents[capturedRequests[1].contents.length - 1];
    expect(responseTurn.parts).toHaveLength(7);
    expect(responseTurn.parts.map((p: any) => p.functionResponse.id)).toEqual([
      "nv-1",
      "pl-1",
      "pl-2",
      "pl-3",
      "pl-4",
      "pl-5",
      "pl-6",
    ]);
    expect(responseTurn.parts[6].functionResponse.response.ok).toBe(false);
    expect(responseTurn.parts[1].functionResponse.response).toEqual({
      ok: true, place: { placeId: "plc-1", name: "식당 1" },
    });
    // 1 Naver + 5 Places (6th was capped without network call).
    expect(searchNaver).toHaveBeenCalledTimes(1);
    expect(lookupPlace).toHaveBeenCalledTimes(5);
    // Duplicate plc-1 collapsed to 1, total 4 unique places.
    expect(result.places).toHaveLength(4);
    // Lookup place with res.place does not duplicate its Maps URI into sources.
    expect(result.sources.map((s) => s.provider)).toEqual(["naver"]);
    expect(result.content).toBe("병렬 검증을 마쳤습니다.");
  });

  it("blocks propose_itinerary_patch and strips proposal tool when readOnly is true", async () => {
    const capturedRequests: any[] = [];
    let callCount = 0;
    const generateContentStream = vi.fn(async (req: any) => {
      capturedRequests.push(req);
      callCount += 1;
      if (callCount === 1) {
        return fakeStream([
          {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        id: "prop-ro",
                        name: "propose_itinerary_patch",
                        args: {
                          summary: "테마 변경",
                          ops: [{ op: "set_theme", theme: "ocean" }],
                        },
                      },
                    },
                  ],
                },
              },
            ],
          },
        ]);
      }
      return fakeStream([
        {
          candidates: [
            {
              content: {
                parts: [{ text: "지난 여행은 편집할 수 없어 복제 후 수정하도록 안내했습니다." }],
              },
            },
          ],
        },
      ]);
    });

    const emitted: Array<{ event: string; data: unknown }> = [];
    const result = await runAgentTurn({
      apiKey: "test-key",
      trip: sampleTrip,
      readOnly: true,
      turns: [{ role: "user", content: "일정 수정해줘" }],
      emit: (event, data) => emitted.push({ event, data }),
      client: { models: { generateContentStream } },
    });

    const toolDecls = capturedRequests[0].config.tools[1].functionDeclarations;
    expect(toolDecls.some((d: any) => d.name === "propose_itinerary_patch")).toBe(false);
    expect(result.proposal).toBeUndefined();
    expect(emitted.some((e) => e.event === "proposal")).toBe(false);
    expect(result.content).toContain("지난 여행은 편집할 수 없어");
  });
});
