import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { getChannel, getRecentVideos, searchRecentVideos } from "./youtube";

const API_KEY = "test-secret-key-123";

type Route = { status?: number; body: unknown };

// URL 경로(channels, playlistItems, videos, search)별로 응답을 돌려주는 가짜 fetch
function fakeFetch(routes: Record<string, Route | ((url: URL) => Route)>) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const name = url.pathname.split("/").pop()!;
    const route = routes[name];
    if (!route) throw new Error(`unexpected request: ${name}`);
    const { status = 200, body } = typeof route === "function" ? route(url) : route;
    return new Response(JSON.stringify(body), { status });
  });
}

function calledUrls(fetchFn: ReturnType<typeof fakeFetch>): URL[] {
  return fetchFn.mock.calls.map(([input]) => new URL(String(input)));
}

function ytError(status: number, reason: string, message = "error") {
  return { status, body: { error: { code: status, message, errors: [{ reason, message }] } } };
}

const channelItem = {
  id: "UC123",
  snippet: {
    title: "내 채널",
    description: "설명",
    thumbnails: { default: { url: "default.jpg" }, medium: { url: "medium.jpg" } },
  },
  statistics: { subscriberCount: "1200", videoCount: "42" },
  contentDetails: { relatedPlaylists: { uploads: "UU123" } },
};

function videoItem(id: string, publishedAt: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    snippet: {
      title: `영상 ${id}`,
      channelId: "UCother",
      channelTitle: "다른 채널",
      publishedAt,
      thumbnails: { default: { url: `${id}-d.jpg` }, medium: { url: `${id}-m.jpg` } },
      tags: ["코딩"],
      ...extra,
    },
    statistics: { viewCount: "1000" },
  };
}

describe("getChannel", () => {
  it("UC로 시작하면 id로 조회하고 ChannelInfo로 변환한다", async () => {
    const fetchFn = fakeFetch({ channels: { body: { items: [channelItem] } } });
    const channel = await getChannel("UC123", { apiKey: API_KEY, fetchFn });

    const [url] = calledUrls(fetchFn);
    expect(url.origin + url.pathname).toBe("https://www.googleapis.com/youtube/v3/channels");
    expect(url.searchParams.get("id")).toBe("UC123");
    expect(url.searchParams.has("forHandle")).toBe(false);
    expect(url.searchParams.get("part")).toBe("snippet,statistics,contentDetails");
    expect(url.searchParams.get("key")).toBe(API_KEY);
    expect(channel).toEqual({
      id: "UC123",
      title: "내 채널",
      description: "설명",
      thumbnailUrl: "medium.jpg",
      subscriberCount: 1200,
      videoCount: 42,
      uploadsPlaylistId: "UU123",
    });
  });

  it("@로 시작하면 forHandle로 조회한다", async () => {
    const fetchFn = fakeFetch({ channels: { body: { items: [channelItem] } } });
    await getChannel("@mychannel", { apiKey: API_KEY, fetchFn });

    const [url] = calledUrls(fetchFn);
    expect(url.searchParams.get("forHandle")).toBe("@mychannel");
    expect(url.searchParams.has("id")).toBe(false);
  });

  it("@ 없는 입력은 @를 붙여 forHandle로 조회한다", async () => {
    const fetchFn = fakeFetch({ channels: { body: { items: [channelItem] } } });
    await getChannel("mychannel", { apiKey: API_KEY, fetchFn });

    const [url] = calledUrls(fetchFn);
    expect(url.searchParams.get("forHandle")).toBe("@mychannel");
  });

  it("medium 썸네일이 없으면 default를 쓴다", async () => {
    const item = {
      ...channelItem,
      snippet: { ...channelItem.snippet, thumbnails: { default: { url: "default.jpg" } } },
    };
    const fetchFn = fakeFetch({ channels: { body: { items: [item] } } });
    const channel = await getChannel("UC123", { apiKey: API_KEY, fetchFn });
    expect(channel.thumbnailUrl).toBe("default.jpg");
  });

  it("items가 비면 CHANNEL_NOT_FOUND", async () => {
    const fetchFn = fakeFetch({ channels: { body: { items: [] } } });
    await expect(getChannel("@none", { apiKey: API_KEY, fetchFn })).rejects.toMatchObject({
      code: "CHANNEL_NOT_FOUND",
    });
  });

  it("items 필드가 없어도 CHANNEL_NOT_FOUND", async () => {
    const fetchFn = fakeFetch({ channels: { body: {} } });
    await expect(getChannel("@none", { apiKey: API_KEY, fetchFn })).rejects.toMatchObject({
      code: "CHANNEL_NOT_FOUND",
    });
  });
});

describe("getRecentVideos", () => {
  it("playlistItems → videos 순서로 두 번 호출하고 Video로 변환해 최신순 정렬한다", async () => {
    const fetchFn = fakeFetch({
      playlistItems: {
        body: { items: [{ contentDetails: { videoId: "a" } }, { contentDetails: { videoId: "b" } }] },
      },
      videos: {
        body: {
          items: [
            videoItem("a", "2026-11-01T00:00:00Z"),
            {
              id: "b",
              snippet: {
                title: "최신 영상",
                channelId: "UC123",
                channelTitle: "내 채널",
                publishedAt: "2026-12-01T00:00:00Z",
                thumbnails: { default: { url: "b-d.jpg" } },
              },
              statistics: {},
            },
          ],
        },
      },
    });

    const videos = await getRecentVideos("UU123", { apiKey: API_KEY, fetchFn });

    const urls = calledUrls(fetchFn);
    expect(urls).toHaveLength(2);
    expect(urls[0].pathname).toBe("/youtube/v3/playlistItems");
    expect(urls[0].searchParams.get("playlistId")).toBe("UU123");
    expect(urls[0].searchParams.get("part")).toBe("contentDetails");
    expect(urls[0].searchParams.get("maxResults")).toBe("30");
    expect(urls[1].pathname).toBe("/youtube/v3/videos");
    expect(urls[1].searchParams.get("id")).toBe("a,b");
    expect(urls[1].searchParams.get("part")).toBe("snippet,statistics");

    expect(videos.map((v) => v.id)).toEqual(["b", "a"]);
    expect(videos[0]).toEqual({
      id: "b",
      title: "최신 영상",
      channelId: "UC123",
      channelTitle: "내 채널",
      publishedAt: "2026-12-01T00:00:00Z",
      thumbnailUrl: "b-d.jpg",
      viewCount: 0,
      tags: [],
    });
    expect(videos[1]).toMatchObject({ viewCount: 1000, tags: ["코딩"], thumbnailUrl: "a-m.jpg" });
  });

  it("max 인자를 maxResults로 넘긴다", async () => {
    const fetchFn = fakeFetch({ playlistItems: { body: { items: [] } } });
    await getRecentVideos("UU123", { apiKey: API_KEY, fetchFn }, 5);
    expect(calledUrls(fetchFn)[0].searchParams.get("maxResults")).toBe("5");
  });

  it("playlistItems가 404 playlistNotFound면 []이고 videos.list를 호출하지 않는다", async () => {
    const fetchFn = fakeFetch({ playlistItems: ytError(404, "playlistNotFound") });
    const videos = await getRecentVideos("UU123", { apiKey: API_KEY, fetchFn });
    expect(videos).toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("playlistItems items가 비면 []이고 videos.list를 호출하지 않는다", async () => {
    const fetchFn = fakeFetch({ playlistItems: { body: { items: [] } } });
    const videos = await getRecentVideos("UU123", { apiKey: API_KEY, fetchFn });
    expect(videos).toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe("searchRecentVideos", () => {
  const now = new Date("2026-12-11T00:00:00Z");

  it("키워드마다 search를 호출하고 중복 제거한 id로 videos를 한 번 호출한다", async () => {
    const searchResults: Record<string, string[]> = { 코딩: ["x", "y"], 개발: ["y", "z"] };
    const fetchFn = fakeFetch({
      search: (url) => ({
        body: {
          items: searchResults[url.searchParams.get("q")!].map((videoId) => ({ id: { videoId } })),
        },
      }),
      videos: {
        body: { items: ["x", "y", "z"].map((id) => videoItem(id, "2026-12-01T00:00:00Z")) },
      },
    });

    const videos = await searchRecentVideos(["코딩", "개발"], { apiKey: API_KEY, fetchFn }, { now });

    const urls = calledUrls(fetchFn);
    const searches = urls.filter((u) => u.pathname.endsWith("/search"));
    const videoCalls = urls.filter((u) => u.pathname.endsWith("/videos"));
    expect(searches).toHaveLength(2);
    expect(videoCalls).toHaveLength(1);

    expect(searches.map((u) => u.searchParams.get("q"))).toEqual(["코딩", "개발"]);
    const s = searches[0].searchParams;
    expect(s.get("part")).toBe("snippet");
    expect(s.get("type")).toBe("video");
    expect(s.get("order")).toBe("viewCount");
    expect(s.get("publishedAfter")).toBe("2026-11-11T00:00:00.000Z");
    expect(s.get("regionCode")).toBe("KR");
    expect(s.get("relevanceLanguage")).toBe("ko");
    expect(s.get("maxResults")).toBe("10");
    expect(s.get("key")).toBe(API_KEY);

    expect(videoCalls[0].searchParams.get("id")).toBe("x,y,z");
    expect(videoCalls[0].searchParams.get("part")).toBe("snippet,statistics");
    expect(videos.map((v) => v.id)).toEqual(["x", "y", "z"]);
  });

  it("days와 perKeyword를 반영한다", async () => {
    const fetchFn = fakeFetch({
      search: { body: { items: [{ id: { videoId: "x" } }] } },
      videos: { body: { items: [videoItem("x", "2026-12-01T00:00:00Z")] } },
    });
    await searchRecentVideos(["코딩"], { apiKey: API_KEY, fetchFn }, { now, days: 7, perKeyword: 5 });

    const s = calledUrls(fetchFn)[0].searchParams;
    expect(s.get("publishedAfter")).toBe("2026-12-04T00:00:00.000Z");
    expect(s.get("maxResults")).toBe("5");
  });

  it.each([
    [undefined, "KR", "ko"],
    ["KR", "KR", "ko"],
    ["US", "US", "en"],
    ["JP", "JP", "ja"],
  ] as const)("market=%s이면 regionCode=%s, relevanceLanguage=%s로 검색한다", async (market, regionCode, lang) => {
    const fetchFn = fakeFetch({ search: { body: { items: [] } } });
    await searchRecentVideos(["코딩"], { apiKey: API_KEY, fetchFn }, { now, market });

    const s = calledUrls(fetchFn)[0].searchParams;
    expect(s.get("regionCode")).toBe(regionCode);
    expect(s.get("relevanceLanguage")).toBe(lang);
  });

  it("검색 결과가 없으면 videos.list를 호출하지 않고 []", async () => {
    const fetchFn = fakeFetch({ search: { body: { items: [] } } });
    const videos = await searchRecentVideos(["코딩"], { apiKey: API_KEY, fetchFn }, { now });
    expect(videos).toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("키워드가 비면 fetch 없이 []", async () => {
    const fetchFn = fakeFetch({});
    const videos = await searchRecentVideos([], { apiKey: API_KEY, fetchFn }, { now });
    expect(videos).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("에러 매핑", () => {
  async function errorOf(route: Route): Promise<AppError> {
    const fetchFn = fakeFetch({ channels: route });
    try {
      await getChannel("UC123", { apiKey: API_KEY, fetchFn });
    } catch (err) {
      return err as AppError;
    }
    throw new Error("에러가 발생하지 않았다");
  }

  it("403 quotaExceeded → QUOTA_EXCEEDED", async () => {
    const err = await errorOf(ytError(403, "quotaExceeded"));
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("QUOTA_EXCEEDED");
  });

  it("403 dailyLimitExceeded → QUOTA_EXCEEDED", async () => {
    expect((await errorOf(ytError(403, "dailyLimitExceeded"))).code).toBe("QUOTA_EXCEEDED");
  });

  it("400 keyInvalid → MISSING_KEY", async () => {
    expect((await errorOf(ytError(400, "keyInvalid"))).code).toBe("MISSING_KEY");
  });

  it("403이고 메시지에 API key가 있으면 MISSING_KEY", async () => {
    const err = await errorOf(ytError(403, "forbidden", "API key not valid. Please pass a valid API key."));
    expect(err.code).toBe("MISSING_KEY");
  });

  it("500 → UPSTREAM_ERROR", async () => {
    expect((await errorOf(ytError(500, "backendError"))).code).toBe("UPSTREAM_ERROR");
  });

  it("JSON이 아닌 에러 응답 → UPSTREAM_ERROR", async () => {
    const fetchFn = vi.fn(async () => new Response("<html>oops</html>", { status: 503 }));
    await expect(getChannel("UC123", { apiKey: API_KEY, fetchFn })).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
  });

  it("fetch 예외 → UPSTREAM_ERROR", async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError(`fetch failed: https://www.googleapis.com/?key=${API_KEY}`);
    });
    await expect(getChannel("UC123", { apiKey: API_KEY, fetchFn })).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
  });

  it("에러 메시지에 apiKey나 요청 URL이 없다", async () => {
    const routes = [
      ytError(403, "quotaExceeded"),
      ytError(400, "keyInvalid"),
      ytError(500, "backendError", `bad key ${API_KEY}`),
      { status: 200, body: { items: [] } },
    ];
    for (const route of routes) {
      const err = await errorOf(route);
      expect(err.message).not.toContain(API_KEY);
      expect(err.message).not.toContain("googleapis.com");
    }
  });
});
