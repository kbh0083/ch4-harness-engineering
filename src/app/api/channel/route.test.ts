import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { getChannel, getRecentVideos, searchRecentVideos } from "@/services/youtube";
import type { ChannelInfo, Video } from "@/types";
import { GET } from "./route";

vi.mock("@/services/youtube");

const KEY = "test-yt-key-123";

const channel: ChannelInfo = {
  id: "UCmine",
  title: "내 채널",
  description: "",
  thumbnailUrl: "",
  subscriberCount: 100,
  videoCount: 3,
  uploadsPlaylistId: "UUmine",
};

const now = Date.now();
const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000).toISOString();

function video(id: string, overrides: Partial<Video> = {}): Video {
  return {
    id,
    title: `영상 ${id}`,
    channelId: "UCother",
    channelTitle: "다른 채널",
    publishedAt: daysAgo(10),
    thumbnailUrl: "",
    viewCount: 1000,
    tags: [],
    ...overrides,
  };
}

const myVideos: Video[] = [
  video("m1", { channelId: "UCmine", viewCount: 100, tags: ["코딩", "파이썬"] }),
  video("m2", { channelId: "UCmine", viewCount: 300, tags: ["코딩", "자동화"] }),
  video("m3", { channelId: "UCmine", viewCount: 100, tags: ["코딩"] }),
];

function req(query = "") {
  return new Request(`http://localhost/api/channel${query}`);
}

beforeEach(() => {
  vi.stubEnv("YOUTUBE_API_KEY", KEY);
  vi.stubEnv("YOUTUBE_CHANNEL_ID", "");
  vi.mocked(getChannel).mockResolvedValue(channel);
  vi.mocked(getRecentVideos).mockResolvedValue(myVideos);
  vi.mocked(searchRecentVideos).mockResolvedValue([]);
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

describe("GET /api/channel", () => {
  it("YOUTUBE_API_KEY가 없으면 500 MISSING_KEY", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    const res = await GET(req("?channel=@me"));
    await expectError(res, 500, "MISSING_KEY");
    expect(getChannel).not.toHaveBeenCalled();
  });

  it("쿼리와 env 모두 채널이 없으면 400 BAD_REQUEST", async () => {
    const res = await GET(req("?channel=%20%20"));
    await expectError(res, 400, "BAD_REQUEST");
    expect(getChannel).not.toHaveBeenCalled();
  });

  it("쿼리가 없으면 env의 YOUTUBE_CHANNEL_ID를 쓴다", async () => {
    vi.stubEnv("YOUTUBE_CHANNEL_ID", "UCenv");
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(getChannel).toHaveBeenCalledWith("UCenv", expect.objectContaining({ apiKey: KEY }));
    expect(getRecentVideos).toHaveBeenCalledWith("UUmine", expect.objectContaining({ apiKey: KEY }), 30);
  });

  it("keywords 쿼리가 있으면 추출 대신 그 값으로 검색한다(trim, 빈 값 제거, 최대 3개)", async () => {
    const res = await GET(req("?channel=@me&keywords=" + encodeURIComponent(" 요리 , ,캠핑,여행,등산")));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.keywords).toEqual(["요리", "캠핑", "여행"]);
    expect(searchRecentVideos).toHaveBeenCalledWith(
      ["요리", "캠핑", "여행"],
      expect.objectContaining({ apiKey: KEY }),
      expect.objectContaining({ now: expect.any(Date) }),
    );
  });

  it("영상 0개 + keywords 없음 → 200, keywords·viral 빈 배열", async () => {
    vi.mocked(getRecentVideos).mockResolvedValue([]);
    const res = await GET(req("?channel=@new"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.keywords).toEqual([]);
    expect(body.viral).toEqual([]);
    expect(body.videos).toEqual([]);
    expect(body.topVideos).toEqual([]);
    for (const call of vi.mocked(searchRecentVideos).mock.calls) expect(call[0]).toEqual([]);
  });

  it("서비스가 QUOTA_EXCEEDED를 던지면 429", async () => {
    vi.mocked(getChannel).mockRejectedValue(new AppError("QUOTA_EXCEEDED", "쿼터 초과"));
    const res = await GET(req("?channel=@me"));
    await expectError(res, 429, "QUOTA_EXCEEDED");
  });

  it("알 수 없는 에러는 원본 메시지 없이 502", async () => {
    vi.mocked(getChannel).mockRejectedValue(new Error(`boom key=${KEY}`));
    const res = await GET(req("?channel=@me"));
    await expectError(res, 502, "UPSTREAM_ERROR");
  });

  it("market 쿼리가 없으면 KR로 검색하고 응답 market은 KR", async () => {
    const res = await GET(req("?channel=@me"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.market).toBe("KR");
    expect(searchRecentVideos).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ apiKey: KEY }),
      expect.objectContaining({ market: "KR" }),
    );
  });

  it("market=US → US로 검색하고 응답 market은 US", async () => {
    const res = await GET(req("?channel=@me&market=US"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.market).toBe("US");
    expect(searchRecentVideos).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ apiKey: KEY }),
      expect.objectContaining({ market: "US" }),
    );
  });

  it.each(["XX", "us", "toString"])("market=%s → 400 BAD_REQUEST, YouTube 호출 안 함", async (market) => {
    const res = await GET(req(`?channel=@me&market=${market}`));
    await expectError(res, 400, "BAD_REQUEST");
    expect(getChannel).not.toHaveBeenCalled();
    expect(searchRecentVideos).not.toHaveBeenCalled();
  });

  it("정상 → 200, 진단 결과 + viral은 조회수/일 내림차순, 내 채널 영상 제외", async () => {
    vi.mocked(searchRecentVideos).mockResolvedValue([
      video("slow", { viewCount: 1000, publishedAt: daysAgo(10) }), // 100/일
      video("mine", { channelId: "UCmine", viewCount: 999999, publishedAt: daysAgo(1) }),
      video("fast", { viewCount: 5000, publishedAt: daysAgo(5) }), // 1000/일
      video("slow", { viewCount: 1000, publishedAt: daysAgo(10) }), // 중복
    ]);
    const res = await GET(req("?channel=@me"));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.channel).toEqual(channel);
    expect(body.medianViews).toBe(100);
    expect(body.videos).toHaveLength(3);
    expect(body.topVideos.map((v: Video) => v.id)).toEqual(["m2"]);
    expect(body.keywords[0]).toBe("코딩");
    expect(searchRecentVideos).toHaveBeenCalledWith(
      body.keywords,
      expect.objectContaining({ apiKey: KEY }),
      expect.objectContaining({ now: expect.any(Date) }),
    );
    expect(body.viral.map((v: Video) => v.id)).toEqual(["fast", "slow"]);
    expect(body.viral[0].viewsPerDay).toBeGreaterThan(body.viral[1].viewsPerDay);
    expect(JSON.stringify(body)).not.toContain(KEY);
  });
});
