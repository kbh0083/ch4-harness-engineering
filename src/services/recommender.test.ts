import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import type { ChannelAnalysis, MyVideo, RecommendationResult, ViralVideo } from "@/types";
import { buildPrompt, generateRecommendations } from "./recommender";

const myVideo = (id: string, title: string, viewCount: number, ratio: number): MyVideo => ({
  id,
  title,
  channelId: "UCme",
  channelTitle: "내 채널",
  publishedAt: "2026-11-01T00:00:00Z",
  thumbnailUrl: "",
  viewCount,
  tags: [],
  ratio,
});

const viralVideo = (id: string, title: string, viewsPerDay: number): ViralVideo => ({
  id,
  title,
  channelId: "UCother",
  channelTitle: "남의 채널",
  publishedAt: "2026-12-01T00:00:00Z",
  thumbnailUrl: "",
  viewCount: viewsPerDay * 10,
  tags: [],
  viewsPerDay,
});

function makeAnalysis(overrides: Partial<ChannelAnalysis> = {}): ChannelAnalysis {
  const videos = [myVideo("m1", "코딩 입문 강의", 3000, 2), myVideo("m2", "개발자 브이로그", 1500, 1)];
  return {
    channel: {
      id: "UCme",
      title: "내 채널",
      description: "코딩을 쉽게 알려주는 채널",
      thumbnailUrl: "",
      subscriberCount: 1000,
      videoCount: 2,
      uploadsPlaylistId: "UUme",
    },
    medianViews: 1500,
    videos,
    topVideos: [videos[0]],
    keywords: ["코딩", "개발자", "AI"],
    viral: [viralVideo("v1", "AI 코딩 도구 비교", 5000), viralVideo("v2", "개발자 연봉 현실", 3000)],
    market: "KR",
    ...overrides,
  };
}

const okResult: RecommendationResult = {
  channelSummary: { oneLiner: "코딩 입문 채널", strengths: ["입문 설명", "꾸준한 업로드"] },
  recommendations: [
    {
      title: "AI 코딩 도구 3종 직접 써봤습니다",
      hook: "입문자 관점 비교",
      format: "long",
      whyNow: "AI 코딩 도구 영상이 하루 5천 회",
      fitWithMyChannel: "입문 강의가 중앙값 2배",
      referenceVideoIds: ["v1", "fake-id"],
    },
    {
      title: "개발자 연봉 현실 1분 정리",
      hook: "숫자로 보는 연봉",
      format: "short",
      whyNow: "연봉 영상이 하루 3천 회",
      fitWithMyChannel: "브이로그 시청층과 겹침",
      referenceVideoIds: ["v2"],
    },
    {
      title: "코딩 첫 주에 하는 실수 5가지",
      hook: "실수 모음",
      format: "long",
      whyNow: "입문 수요",
      fitWithMyChannel: "입문 강의 강점",
      referenceVideoIds: [],
    },
  ],
};

function makeClient(response: { stop_reason?: string; parsed_output: RecommendationResult | null }) {
  const parse = vi.fn().mockResolvedValue({ stop_reason: "end_turn", ...response });
  const client = {
    beta: { messages: { parse } },
    messages: { parse },
  } as unknown as Anthropic;
  return { client, parse };
}

describe("generateRecommendations", () => {
  it("정상 응답이면 RecommendationResult를 반환하고 claude-opus-5-5로 호출한다", async () => {
    const { client, parse } = makeClient({ parsed_output: structuredClone(okResult) });

    const result = await generateRecommendations(makeAnalysis(), client);

    expect(result.channelSummary).toEqual(okResult.channelSummary);
    expect(result.recommendations).toHaveLength(3);
    expect(parse).toHaveBeenCalledTimes(1);
    const params = parse.mock.calls[0][0];
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.max_tokens).toBe(16000);
    expect(params.output_config.format).toBeDefined();
    expect(params).not.toHaveProperty("thinking");
    expect(params).not.toHaveProperty("temperature");
    expect(params).not.toHaveProperty("stream");
  });

  it("viral에 없는 referenceVideoId를 걸러낸다", async () => {
    const { client } = makeClient({ parsed_output: structuredClone(okResult) });

    const result = await generateRecommendations(makeAnalysis(), client);

    expect(result.recommendations[0].referenceVideoIds).toEqual(["v1"]);
    expect(result.recommendations[1].referenceVideoIds).toEqual(["v2"]);
  });

  it("stop_reason이 refusal이면 UPSTREAM_ERROR", async () => {
    const { client } = makeClient({ stop_reason: "refusal", parsed_output: structuredClone(okResult) });

    await expect(generateRecommendations(makeAnalysis(), client)).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
  });

  it("parsed_output이 null이면 UPSTREAM_ERROR", async () => {
    const { client } = makeClient({ parsed_output: null });

    const err = await generateRecommendations(makeAnalysis(), client).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("UPSTREAM_ERROR");
  });

  it("인증 오류는 MISSING_KEY, 그 외 API 오류는 UPSTREAM_ERROR", async () => {
    const authClient = {
      beta: { messages: { parse: vi.fn().mockRejectedValue(new Anthropic.AuthenticationError(401, {}, "no key", new Headers())) } },
      messages: { parse: vi.fn() },
    } as unknown as Anthropic;
    await expect(generateRecommendations(makeAnalysis(), authClient)).rejects.toMatchObject({ code: "MISSING_KEY" });

    const apiClient = {
      beta: { messages: { parse: vi.fn().mockRejectedValue(new Anthropic.InternalServerError(500, {}, "boom", new Headers())) } },
      messages: { parse: vi.fn() },
    } as unknown as Anthropic;
    await expect(generateRecommendations(makeAnalysis(), apiClient)).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });
});

describe("buildPrompt", () => {
  it("뜨는 영상 id와 내 영상 제목을 포함한다", () => {
    const prompt = buildPrompt(makeAnalysis());

    expect(prompt).toContain("v1");
    expect(prompt).toContain("v2");
    expect(prompt).toContain("코딩 입문 강의");
    expect(prompt).toContain("개발자 브이로그");
    expect(prompt).toContain("코딩, 개발자, AI");
  });

  it("내 영상이 0개면 새 채널이라고 명시한다", () => {
    const prompt = buildPrompt(makeAnalysis({ videos: [], topVideos: [], medianViews: 0 }));

    expect(prompt).toContain("새 채널");
  });

  it("채널 설명은 앞 300자만 쓴다", () => {
    const base = makeAnalysis();
    const prompt = buildPrompt({ ...base, channel: { ...base.channel, description: "가".repeat(300) + "나머지" } });

    expect(prompt).toContain("가".repeat(300));
    expect(prompt).not.toContain("나머지");
  });
});

describe("언어·지역", () => {
  it("language를 생략하면 프롬프트에 한국어가 들어간다", async () => {
    expect(buildPrompt(makeAnalysis())).toContain("한국어");

    const { client, parse } = makeClient({ parsed_output: structuredClone(okResult) });
    await generateRecommendations(makeAnalysis(), client);
    expect(parse.mock.calls[0][0].messages[0].content).toContain("한국어");
  });

  it("language가 en이면 English, ja이면 日本語가 메시지에 들어간다", async () => {
    const en = makeClient({ parsed_output: structuredClone(okResult) });
    await generateRecommendations(makeAnalysis(), en.client, "en");
    expect(en.parse.mock.calls[0][0].messages[0].content).toContain("English");

    const ja = makeClient({ parsed_output: structuredClone(okResult) });
    await generateRecommendations(makeAnalysis(), ja.client, "ja");
    expect(ja.parse.mock.calls[0][0].messages[0].content).toContain("日本語");
  });

  it("market이 US면 프롬프트에 미국이 들어간다", () => {
    expect(buildPrompt(makeAnalysis({ market: "US" }))).toContain("미국");
  });

  it("market이 이상한 값이면 예외 없이 한국으로 처리한다", () => {
    const prompt = buildPrompt(makeAnalysis({ market: "XX" as never }));
    expect(prompt).toContain("한국");
    expect(prompt).not.toContain("undefined");

    const noMarket: Partial<ChannelAnalysis> = makeAnalysis();
    delete noMarket.market;
    expect(buildPrompt(noMarket as ChannelAnalysis)).toContain("한국");
  });

  it("system에 '한국어로 답하는'이 없다", async () => {
    const { client, parse } = makeClient({ parsed_output: structuredClone(okResult) });
    await generateRecommendations(makeAnalysis(), client, "en");
    expect(parse.mock.calls[0][0].system).not.toContain("한국어로 답하는");
  });
});
