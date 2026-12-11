import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { generateRecommendations } from "@/services/recommender";
import type { ChannelAnalysis, RecommendationResult } from "@/types";
import { POST } from "./route";

vi.mock("@/services/recommender");

const KEY = "test-anthropic-key-123";

const analysis: ChannelAnalysis = {
  channel: {
    id: "UCmine",
    title: "내 채널",
    description: "",
    thumbnailUrl: "",
    subscriberCount: 0,
    videoCount: 0,
    uploadsPlaylistId: "UUmine",
  },
  medianViews: 0,
  videos: [],
  topVideos: [],
  keywords: ["코딩"],
  viral: [],
  market: "KR",
};

const result: RecommendationResult = {
  channelSummary: { oneLiner: "코딩 채널", strengths: ["a", "b"] },
  recommendations: [
    { title: "t", hook: "h", format: "long", whyNow: "w", fitWithMyChannel: "f", referenceVideoIds: [] },
  ],
};

function req(body: string, query = "") {
  return new Request(`http://localhost/api/recommend${query}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", KEY);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  const text = await res.text();
  expect(text).not.toContain(KEY);
  expect(JSON.parse(text).error.code).toBe(code);
}

describe("POST /api/recommend", () => {
  it.each([
    ["JSON이 아님", "not json"],
    ["null", "null"],
    ["channel 없음", JSON.stringify({ ...analysis, channel: undefined })],
    ["videos가 배열 아님", JSON.stringify({ ...analysis, videos: "x" })],
    ["viral 없음", JSON.stringify({ ...analysis, viral: undefined })],
    ["keywords가 배열 아님", JSON.stringify({ ...analysis, keywords: "코딩" })],
  ])("잘못된 body(%s) → 400 BAD_REQUEST", async (_, body) => {
    const res = await POST(req(body));
    await expectError(res, 400, "BAD_REQUEST");
    expect(generateRecommendations).not.toHaveBeenCalled();
  });

  it("서비스가 UPSTREAM_ERROR를 던지면 502", async () => {
    vi.mocked(generateRecommendations).mockRejectedValue(new AppError("UPSTREAM_ERROR", "추천 실패"));
    const res = await POST(req(JSON.stringify(analysis)));
    await expectError(res, 502, "UPSTREAM_ERROR");
  });

  it("알 수 없는 에러는 원본 메시지 없이 502", async () => {
    vi.mocked(generateRecommendations).mockRejectedValue(new Error(`boom ${KEY}`));
    const res = await POST(req(JSON.stringify(analysis)));
    await expectError(res, 502, "UPSTREAM_ERROR");
  });

  it("정상 → 200 + RecommendationResult", async () => {
    vi.mocked(generateRecommendations).mockResolvedValue(result);
    const res = await POST(req(JSON.stringify(analysis)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(result);
    expect(generateRecommendations).toHaveBeenCalledWith(analysis, undefined, "ko");
  });

  it("lang=ja → generateRecommendations(body, undefined, \"ja\")", async () => {
    vi.mocked(generateRecommendations).mockResolvedValue(result);
    const res = await POST(req(JSON.stringify(analysis), "?lang=ja"));
    expect(res.status).toBe(200);
    expect(generateRecommendations).toHaveBeenCalledWith(analysis, undefined, "ja");
  });

  it("lang이 빈 문자열이면 ko", async () => {
    vi.mocked(generateRecommendations).mockResolvedValue(result);
    const res = await POST(req(JSON.stringify(analysis), "?lang="));
    expect(res.status).toBe(200);
    expect(generateRecommendations).toHaveBeenCalledWith(analysis, undefined, "ko");
  });

  it.each(["fr", "KO", "toString"])("lang=%s → 400 BAD_REQUEST, 서비스 호출 안 함", async (lang) => {
    const res = await POST(req(JSON.stringify(analysis), `?lang=${lang}`));
    await expectError(res, 400, "BAD_REQUEST");
    expect(generateRecommendations).not.toHaveBeenCalled();
  });
});
