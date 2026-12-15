import { setTimeout as delay } from "node:timers/promises";
import { ApiError } from "@google/genai";
import { newId } from "../ids";
import { normalizeOps } from "../ops";
import type {
  AgentStep,
  ChatMessage,
  ClarificationRequest,
  PatchProposal,
  PlaceCard,
  SourceRef,
  Trip,
} from "../types";
import { buildSystemPrompt } from "./prompt";
import { resolveAssistantFallbackContent, type AgentEmitter } from "./protocol";
import {
  createDefaultProviders,
  unavailableNaverSearch,
  unavailablePlaceLookup,
  type AgentProviders,
  type NaverSearchArgs,
  type StreamClient,
} from "./providers";
import { buildGeminiTools } from "./tools";

export type AgentTurnResult = {
  messageId: string;
  content: string;
  steps: AgentStep[];
  sources: SourceRef[];
  places: PlaceCard[];
  clarification?: ClarificationRequest;
  proposal?: PatchProposal;
  warnings: string[];
};

type Turn = Pick<ChatMessage, "role" | "content">;
type TurnInput = { turns: Turn[] } | { history: ChatMessage[]; userMessage: string };

const MAX_STEPS = 5;
const MAX_POST_PROPOSAL_RESEARCH_STEPS = 1;
const DEFAULT_MODEL = "gemini-4-hydrogen";
const OVERLOAD_RETRY_DELAYS_MS = [500, 1500];
const DEFAULT_TIMEOUT_MS = 52_000;
const DEFAULT_RESEARCH_BUDGET_MS = 35_000;
const MIN_SYNTHESIS_MS = 10_000;
const MAX_NAVER_CALLS = 4;
const MAX_PLACE_LOOKUPS = 5;
const MAX_PLACES = 5;
const MAX_SOURCES = 12;

export function formatHistoryTurn(m: ChatMessage): Turn {
  if (m.role !== "assistant" || !m.clarification) {
    return { role: m.role, content: m.content };
  }
  const parts = [m.content];
  if (m.clarification.context && !m.content.includes(m.clarification.context)) {
    parts.push(m.clarification.context);
  }
  if (m.clarification.options.length > 0) {
    parts.push(`[선택지: ${m.clarification.options.join(" / ")}]`);
  }
  return { role: m.role, content: parts.filter(Boolean).join("\n") };
}

export function normalizeTurns(turns: Turn[]) {
  const firstUser = turns.findIndex((t) => t.role === "user");
  if (firstUser < 0) return [];
  const merged: Turn[] = [];
  for (const turn of turns.slice(firstUser)) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === turn.role) {
      prev.content = `${prev.content}\n${turn.content}`;
    } else {
      merged.push({ role: turn.role, content: turn.content });
    }
  }
  return merged;
}

function appendUniqueSources(
  target: SourceRef[],
  incoming: SourceRef[],
  max = MAX_SOURCES,
): number {
  let added = 0;
  for (const src of incoming) {
    if (target.length >= max) break;
    if (!target.some((existing) => existing.url === src.url)) {
      target.push(src);
      added += 1;
    }
  }
  return added;
}

function appendUniquePlace(target: PlaceCard[], place: PlaceCard, max = MAX_PLACES): boolean {
  if (target.length >= max) return false;
  const normalizedName = place.name.trim().toLowerCase();
  const duplicate = target.some((existing) =>
    place.placeId && existing.placeId
      ? existing.placeId === place.placeId
      : existing.name.trim().toLowerCase() === normalizedName,
  );
  if (duplicate) return false;
  target.push(place);
  return true;
}

function isTimeoutOrAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  return name === "AbortError" || name === "TimeoutError";
}

function makeFunctionResponse(
  call: { id?: string; name: string },
  response: Record<string, unknown>,
) {
  return {
    functionResponse: {
      ...(call.id ? { id: call.id } : {}),
      name: call.name,
      response,
    },
  };
}

function extractSearchQueries(args: Record<string, unknown> | undefined): string[] {
  if (!args) return [];
  const raw = Array.isArray(args.queries)
    ? args.queries
    : typeof args.query === "string"
      ? [args.query]
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 4) break;
  }
  return out;
}

function createStepSignal(
  timeoutMs: number,
  external?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const timeoutSignal = AbortSignal.timeout(Math.max(1, timeoutMs));
  if (!external) {
    return { signal: timeoutSignal, cleanup: () => {} };
  }
  if (typeof AbortSignal.any === "function") {
    return { signal: AbortSignal.any([timeoutSignal, external]), cleanup: () => {} };
  }
  const controller = new AbortController();
  const onTimeout = () => controller.abort(timeoutSignal.reason);
  const onExternal = () => controller.abort(external.reason);
  if (external.aborted) {
    controller.abort(external.reason);
  } else if (timeoutSignal.aborted) {
    controller.abort(timeoutSignal.reason);
  } else {
    timeoutSignal.addEventListener("abort", onTimeout, { once: true });
    external.addEventListener("abort", onExternal, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      timeoutSignal.removeEventListener("abort", onTimeout);
      external.removeEventListener("abort", onExternal);
    },
  };
}

export async function runAgentTurn(params: TurnInput & {
  apiKey: string;
  model?: string;
  trip: Trip;
  readOnly?: boolean;
  providers?: AgentProviders;
  emit: AgentEmitter;
  client?: StreamClient;
  signal?: AbortSignal;
  timeoutMs?: number;
  researchBudgetMs?: number;
}): Promise<AgentTurnResult> {
  const providers = params.providers ?? createDefaultProviders({ apiKey: params.apiKey, client: params.client });
  const model = params.model?.trim() || providers.model || DEFAULT_MODEL;
  const readOnly = Boolean(params.readOnly);
  const hasNaver = Boolean(providers.searchNaver);
  const hasPlaces = Boolean(providers.lookupPlace);
  const systemInstruction = buildSystemPrompt(params.trip, {
    naver: hasNaver,
    places: hasPlaces,
    readOnly,
  });

  const messageId = newId("msg");
  const steps: AgentStep[] = [];
  const sources: SourceRef[] = [];
  const places: PlaceCard[] = [];
  const warnings: string[] = [];
  let clarification: ClarificationRequest | undefined;
  let proposal: PatchProposal | undefined;
  let fullText = "";

  const pushUniqueWarning = (msg: string) => {
    if (!warnings.includes(msg)) {
      warnings.push(msg);
    }
  };

  const turns = "turns" in params
    ? params.turns
    : [...params.history.map(formatHistoryTurn), { role: "user" as const, content: params.userMessage }];
  const contents: any[] = normalizeTurns(turns).map((t) => ({
    role: t.role === "assistant" ? "model" : "user",
    parts: [{ text: t.content }],
  }));

  const totalTimeoutMs = Math.max(1, params.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const resolvedResearchBudgetMs =
    params.researchBudgetMs !== undefined
      ? Math.min(Math.max(1, params.researchBudgetMs), totalTimeoutMs)
      : params.timeoutMs !== undefined
        ? Math.max(1, Math.min(DEFAULT_RESEARCH_BUDGET_MS, Math.floor(totalTimeoutMs * 0.68)))
        : Math.min(DEFAULT_RESEARCH_BUDGET_MS, Math.max(1, totalTimeoutMs - MIN_SYNTHESIS_MS));

  const now = Date.now();
  const totalDeadline = now + totalTimeoutMs;
  const researchDeadline = now + resolvedResearchBudgetMs;

  let analyzeStep: AgentStep | null = null;
  const googleStepsById = new Map<string, AgentStep>();
  let naverCallsUsed = 0;
  let placeLookupsUsed = 0;
  let postProposalResearchSteps = 0;
  let needsSynthesis = false;
  let answeredAfterLastTool = false;
  let emittedWarningCount = 0;

  const finishStep = (step: AgentStep | null, nextLabel?: string) => {
    if (!step || step.status !== "running") return;
    step.status = "done";
    if (nextLabel) step.label = nextLabel;
    params.emit("step", { ...step });
  };

  async function* streamModel(withTools: boolean, signal: AbortSignal) {
    const config = {
      systemInstruction,
      ...(withTools && {
        tools: buildGeminiTools({
          readOnly,
          naver: hasNaver,
          places: hasPlaces,
          allowProposal: !proposal,
          allowClarification: !proposal,
        }),
        toolConfig: { includeServerSideToolInvocations: true },
      }),
      temperature: 0.4,
      maxOutputTokens: withTools ? 8192 : 4096,
      abortSignal: signal,
    };
    for (let retries = 0; ; retries += 1) {
      signal.throwIfAborted();
      let receivedChunk = false;
      try {
        const stream = await providers.streamClient.models.generateContentStream({ model, contents, config });
        for await (const chunk of stream) {
          receivedChunk = true;
          yield chunk;
        }
        return;
      } catch (error) {
        const delayMs = OVERLOAD_RETRY_DELAYS_MS[retries];
        if (
          delayMs === undefined || receivedChunk || signal.aborted ||
          !(error instanceof ApiError) || error.status !== 503
        ) {
          throw error;
        }
        await delay(delayMs, undefined, { signal });
      }
    }
  }

  async function consumeModelStream(withTools: boolean, timeoutMs: number) {
    const modelParts: any[] = [];
    const functionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];
    const stepSignal = createStepSignal(timeoutMs, params.signal);
    let lastStepGoogle: AgentStep | null = null;
    let emittedSourcesInStep = false;
    let stepText = "";

    try {
      for await (const chunk of streamModel(withTools, stepSignal.signal)) {
        if (params.signal?.aborted) break;
        const candidate = chunk?.candidates?.[0];
        const gMeta = withTools ? candidate?.groundingMetadata : undefined;
        const gChunks = gMeta?.groundingChunks;
        let groundingUriCount = 0;

        if (Array.isArray(gChunks)) {
          const groundingSources: SourceRef[] = [];
          for (const gc of gChunks) {
            if (gc?.web?.uri) {
              groundingUriCount += 1;
              groundingSources.push({
                provider: "google",
                title: gc.web.title || gc.web.uri,
                url: gc.web.uri,
              });
            }
          }
          if (appendUniqueSources(sources, groundingSources) > 0) {
            emittedSourcesInStep = true;
            params.emit("sources", { sources: [...sources] });
          }
        }

        const parts = candidate?.content?.parts ?? [];
        for (const part of parts) {
          if (withTools) modelParts.push(part);

          const toolCall = withTools && part?.toolCall;
          if (toolCall && (!toolCall.toolType || toolCall.toolType === "GOOGLE_SEARCH_WEB")) {
            finishStep(analyzeStep, "질문 분석 완료");
            const queries = extractSearchQueries(toolCall.args as Record<string, unknown> | undefined);
            const tcId =
              typeof toolCall.id === "string" && toolCall.id ? toolCall.id : newId("step");
            const gStep: AgentStep = {
              id: tcId,
              tool: "google_search",
              label: queries.length > 0 ? "Google 웹 검색" : "Google에서 최신 정보를 찾는 중",
              queries: queries.length > 0 ? queries : undefined,
              status: "running",
            };
            steps.push(gStep);
            googleStepsById.set(tcId, gStep);
            lastStepGoogle = gStep;
            params.emit("step", { ...gStep });
          }

          const toolResponse = withTools && part?.toolResponse;
          if (toolResponse) {
            const trId = typeof toolResponse.id === "string" ? toolResponse.id : "";
            const gStep = (trId ? googleStepsById.get(trId) : undefined) ?? lastStepGoogle;
            finishStep(gStep ?? null);
          }

          if (!part?.thought && typeof part?.text === "string" && part.text) {
            if (withTools) {
              finishStep(analyzeStep, "질문 분석 완료");
              finishStep(lastStepGoogle);
            }
            stepText += part.text;
            fullText += part.text;
            params.emit("delta", { text: part.text });
          }
          if (withTools && part?.functionCall?.name) {
            functionCalls.push({
              id:
                typeof part.functionCall.id === "string" && part.functionCall.id
                  ? part.functionCall.id
                  : undefined,
              name: part.functionCall.name,
              args: (part.functionCall.args ?? {}) as Record<string, unknown>,
            });
          }
        }

        if (!withTools) continue;
        const metaQueries = extractSearchQueries(
          Array.isArray(gMeta?.webSearchQueries)
            ? { queries: gMeta.webSearchQueries }
            : undefined,
        );
        const detailText = groundingUriCount > 0 ? `출처 ${groundingUriCount}건 확인` : undefined;
        if (metaQueries.length > 0 && !lastStepGoogle) {
          finishStep(analyzeStep, "질문 분석 완료");
          const gStep: AgentStep = {
            id: newId("step"),
            tool: "google_search",
            label: "Google 웹 검색",
            queries: metaQueries,
            detail: detailText,
            status: "done",
          };
          steps.push(gStep);
          lastStepGoogle = gStep;
          params.emit("step", { ...gStep });
        } else if (lastStepGoogle) {
          let changed = false;
          if (metaQueries.length > 0 && (!lastStepGoogle.queries || lastStepGoogle.queries.length === 0)) {
            lastStepGoogle.queries = metaQueries;
            lastStepGoogle.label = "Google 웹 검색";
            changed = true;
          }
          if (detailText && !lastStepGoogle.detail) {
            lastStepGoogle.detail = detailText;
            lastStepGoogle.status = "done";
            changed = true;
          }
          if (changed) {
            params.emit("step", { ...lastStepGoogle });
          }
        }
      }
    } finally {
      stepSignal.cleanup();
    }
    if (withTools && !params.signal?.aborted) {
      finishStep(analyzeStep, "질문 분석 완료");
      finishStep(lastStepGoogle);
      if (sources.length > 0 && !emittedSourcesInStep) {
        params.emit("sources", { sources: [...sources] });
      }
    }
    return { modelParts, functionCalls, stepText };
  }

  for (let stepIdx = 0; stepIdx < MAX_STEPS; stepIdx += 1) {
    if (params.signal?.aborted) break;
    const remainingResearchMs = researchDeadline - Date.now();
    if (stepIdx > 0 && remainingResearchMs <= 0) {
      pushUniqueWarning("조사 시간이 길어 현재까지 수집한 정보로 답변을 정리했습니다.");
      if (!answeredAfterLastTool) {
        needsSynthesis = true;
      }
      break;
    }

    if (stepIdx === 0) {
      analyzeStep = {
        id: newId("step"),
        tool: "analyze",
        label: "질문과 현재 일정을 확인하고 있어요",
        status: "running",
      };
      steps.push(analyzeStep);
      params.emit("step", { ...analyzeStep });
    }

    let response;
    try {
      response = await consumeModelStream(true, remainingResearchMs);
    } catch (err) {
      if (params.signal?.aborted) break;
      if (!isTimeoutOrAbortError(err)) throw err;
      pushUniqueWarning("조사 시간이 길어 현재까지 수집한 정보로 답변을 정리했습니다.");
      if (!answeredAfterLastTool) needsSynthesis = true;
      break;
    }
    if (params.signal?.aborted) break;
    const { modelParts, functionCalls, stepText } = response;
    if (functionCalls.length === 0) {
      if (stepText.trim()) answeredAfterLastTool = true;
      break;
    }

    const clarificationCall = !proposal
      ? functionCalls.find((call) => call.name === "ask_user_clarification")
      : undefined;
    if (clarificationCall) {
      const { args } = clarificationCall;
      const options = Array.isArray(args.options)
        ? args.options.map((o) => String(o)).filter(Boolean).slice(0, 4)
        : [];
      clarification = {
        question: String(args.question || "추가 조건을 알려 주세요."),
        context: typeof args.context === "string" ? args.context : undefined,
        options,
        allowFreeText: args.allowFreeText !== false,
      };
      params.emit("clarification", { messageId, clarification });
      break;
    }

    const hadProposalBeforeStep = Boolean(proposal);
    contents.push({ role: "model", parts: modelParts });
    const orderedResponses: Array<any | null> = new Array(functionCalls.length).fill(null);
    const asyncTasks: Array<{ idx: number; run: () => Promise<any> }> = [];

    for (let idx = 0; idx < functionCalls.length; idx += 1) {
      if (params.signal?.aborted) break;
      const call = functionCalls[idx];
      const stepId = newId("step");

      if (call.name === "search_naver") {
        if (naverCallsUsed >= MAX_NAVER_CALLS) {
          orderedResponses[idx] = makeFunctionResponse(call, {
            ok: false,
            note: "조사 횟수 상한에 도달해 수집된 정보로 답변을 정리합니다.",
          });
          continue;
        }
        naverCallsUsed += 1;
        const query = String(call.args.query ?? "");
        const step: AgentStep = {
          id: stepId,
          tool: "search_naver",
          label: "네이버 검색",
          queries: query.trim() ? [query.trim()] : undefined,
          status: "running",
        };
        steps.push(step);
        params.emit("step", { ...step });

        asyncTasks.push({
          idx,
          run: async () => {
            const res = await providers.searchNaver?.({
              query,
              target: call.args.target as NaverSearchArgs["target"],
              limit: typeof call.args.limit === "number" ? call.args.limit : undefined,
            }) ?? unavailableNaverSearch();
            if (!params.signal?.aborted) {
              step.status = res.ok ? "done" : "skipped";
              step.detail = res.ok ? `${res.items.length}건 확인` : res.note;
              params.emit("step", { ...step });
              if (appendUniqueSources(sources, res.sources) > 0) {
                params.emit("sources", { sources: [...sources] });
              }
            }
            return makeFunctionResponse(call, { ok: res.ok, note: res.note, items: res.items });
          },
        });
      } else if (call.name === "lookup_place") {
        if (placeLookupsUsed >= MAX_PLACE_LOOKUPS) {
          orderedResponses[idx] = makeFunctionResponse(call, {
            ok: false,
            note: "조사 횟수 상한에 도달해 수집된 정보로 답변을 정리합니다.",
          });
          continue;
        }
        placeLookupsUsed += 1;
        const query = String(call.args.query ?? "");
        const step: AgentStep = {
          id: stepId,
          tool: "lookup_place",
          label: "Google Places 검증",
          queries: query.trim() ? [query.trim()] : undefined,
          status: "running",
        };
        steps.push(step);
        params.emit("step", { ...step });

        asyncTasks.push({
          idx,
          run: async () => {
            const res = await providers.lookupPlace?.({
              query,
              region: typeof call.args.region === "string" ? call.args.region : undefined,
            }) ?? unavailablePlaceLookup();
            if (!params.signal?.aborted) {
              step.status = res.ok ? "done" : "skipped";
              step.detail = res.place ? res.place.name : res.note;
              params.emit("step", { ...step });
              if (res.place && appendUniquePlace(places, res.place)) {
                params.emit("places", { places: [...places] });
              }
            }
            return makeFunctionResponse(call, { ok: res.ok, note: res.note, place: res.place });
          },
        });
      } else if (call.name === "propose_itinerary_patch") {
        if (readOnly) {
          orderedResponses[idx] = makeFunctionResponse(call, {
            ok: false,
            error: "지난 여행은 읽기 전용이라 일정 변경 제안을 만들 수 없습니다.",
          });
          continue;
        }
        if (proposal) {
          orderedResponses[idx] = makeFunctionResponse(call, {
            ok: false,
            error: "이 턴에 이미 일정 변경 제안을 생성했습니다. 추가 제안 없이 사용자 질문에 답변해 주세요.",
            proposalId: proposal.id,
            summary: proposal.summary,
          });
          continue;
        }
        const { ops, dropped } = normalizeOps(call.args.ops, params.trip);
        warnings.push(...dropped);
        if (ops.length > 0) {
          proposal = {
            id: newId("prop"),
            summary: String(call.args.summary ?? "").trim() || "일정 변경 제안",
            ops,
            status: "pending",
          };
          emittedWarningCount = warnings.length;
          params.emit("proposal", { messageId, proposal, warnings: [...warnings] });
        } else if (dropped.length > 0) {
          warnings.push("적용 가능한 변경 항목이 없어 제안 카드를 만들지 않았습니다.");
        }
        orderedResponses[idx] = makeFunctionResponse(call, {
          ok: Boolean(proposal),
          proposalId: proposal?.id,
          summary: proposal?.summary,
          opsCount: proposal?.ops.length ?? 0,
          dropped,
          ...(proposal
            ? {
                note: "일정 변경 제안 카드가 생성되어 사용자 승인을 기다리고 있습니다. 남은 질문이 있으면 필요한 최소한의 조사만 마친 뒤 한국어 마크다운으로 최종 답변을 작성해 주세요. 이미 반영됐다고 말하지 마세요.",
              }
            : {}),
        });
      } else if (call.name === "ask_user_clarification") {
        orderedResponses[idx] = makeFunctionResponse(call, {
          ok: false,
          error: "이미 일정 변경 제안을 생성했으므로 추가 확인 질문 없이 답변을 마무리해 주세요.",
        });
      }
    }

    if (asyncTasks.length > 0 && !params.signal?.aborted) {
      await Promise.all(
        asyncTasks.map(async ({ idx, run }) => {
          orderedResponses[idx] = await run();
        }),
      );
    }

    const responseParts = orderedResponses.filter(Boolean);
    if (responseParts.length > 0) {
      contents.push({ role: "user", parts: responseParts });
    }

    if (responseParts.length === 0 || params.signal?.aborted) break;

    const proposalCreatedThisStep = !hadProposalBeforeStep && Boolean(proposal);
    const hasResearchCalls = functionCalls.some(
      (call) => call.name === "search_naver" || call.name === "lookup_place",
    );

    if (proposalCreatedThisStep && !hasResearchCalls && stepText.trim().length > 0) {
      answeredAfterLastTool = true;
      break;
    }

    answeredAfterLastTool = false;

    if (hadProposalBeforeStep) {
      postProposalResearchSteps += 1;
      if (postProposalResearchSteps >= MAX_POST_PROPOSAL_RESEARCH_STEPS) {
        needsSynthesis = true;
        break;
      }
    }

    if (stepIdx === MAX_STEPS - 1) {
      needsSynthesis = true;
    }
  }

  if (needsSynthesis && !params.signal?.aborted && !clarification && !answeredAfterLastTool) {
    const synthBudgetMs = Math.max(0, totalDeadline - Date.now());
    if (synthBudgetMs >= 2_000) {
      const synthPromptText = proposal
        ? "Write a concise, clear final response in Korean markdown based on the research results and the pending itinerary change proposal above. Answer every question in the user's request (such as reservations, wait times, or alternatives), summarize the key verified details for the proposal, and make clear the proposal awaits user approval (never say changes are already applied)."
        : "Write a concise, clear final response in Korean markdown based on the research results above.";
      const lastTurn = contents[contents.length - 1];
      if (lastTurn?.role === "user" && Array.isArray(lastTurn.parts)) {
        lastTurn.parts.push({ text: synthPromptText });
      } else {
        contents.push({ role: "user", parts: [{ text: synthPromptText }] });
      }

      if (fullText.trim() && !fullText.endsWith("\n")) {
        fullText += "\n\n";
        params.emit("delta", { text: "\n\n" });
      }

      try {
        await consumeModelStream(false, synthBudgetMs);
      } catch (err) {
        if (!params.signal?.aborted) {
          if (isTimeoutOrAbortError(err)) {
            pushUniqueWarning("답변 생성 시간이 부족해 요약 내용으로 마무리했습니다.");
          } else {
            throw err;
          }
        }
      }
    }
  }

  if (proposal && !params.signal?.aborted && !fullText.trim()) {
    fullText = "일정 변경을 제안했습니다. 아래 카드에서 내용을 확인한 뒤 적용할 수 있어요.";
    params.emit("delta", { text: fullText });
  }

  for (const s of steps) {
    if (s.status === "running") {
      s.status = params.signal?.aborted ? "skipped" : "done";
      if (s.tool === "analyze" && s.status === "done") {
        s.label = "질문 분석 완료";
      }
      if (!params.signal?.aborted) {
        params.emit("step", { ...s });
      }
    }
  }

  if (!params.signal?.aborted && warnings.length > emittedWarningCount) {
    params.emit("warnings", { warnings: warnings.slice(emittedWarningCount) });
  }

  const content = resolveAssistantFallbackContent({
    content: fullText,
    clarification,
    proposal,
  });

  return { messageId, content, steps, sources, places, clarification, proposal, warnings };
}
