import { AppError } from "@/lib/errors";
import { MARKETS, type ChannelInfo, type Market, type Video } from "@/types";

export type YtOpts = { apiKey: string; fetchFn?: typeof fetch };

const BASE_URL = "https://www.googleapis.com/youtube/v3/";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_VIDEO_IDS = 50; // videos.list 한 번에 조회 가능한 최대 개수

type Thumbnails = { medium?: { url?: string }; default?: { url?: string } };

type RawChannel = {
  id: string;
  snippet: { title: string; description?: string; thumbnails?: Thumbnails };
  statistics?: { subscriberCount?: string; videoCount?: string };
  contentDetails: { relatedPlaylists: { uploads: string } };
};

type RawVideo = {
  id: string;
  snippet: {
    title: string;
    channelId: string;
    channelTitle: string;
    publishedAt: string;
    thumbnails?: Thumbnails;
    tags?: string[];
  };
  statistics?: { viewCount?: string };
};

type ListResponse<T> = { items?: T[] };

type ErrorBody = { error?: { message?: string; errors?: { reason?: string }[] } };

async function ytGet<T>(path: string, params: Record<string, string>, opts: YtOpts): Promise<T> {
  const { apiKey, fetchFn = globalThis.fetch } = opts;
  const url = `${BASE_URL}${path}?${new URLSearchParams({ ...params, key: apiKey })}`;

  let res: Response;
  try {
    res = await fetchFn(url);
  } catch {
    throw new AppError("UPSTREAM_ERROR", "YouTube API 호출에 실패했습니다.");
  }

  const body = (await res.json().catch(() => ({}))) as ErrorBody;
  if (res.ok) return body as T;

  const reason = body.error?.errors?.[0]?.reason ?? "";
  const message = body.error?.message ?? "";
  // 영상이 0개인 채널은 업로드 재생목록이 없어 404가 난다 → 빈 목록으로 취급
  if (res.status === 404 && reason === "playlistNotFound") return { items: [] } as T;
  if (res.status === 403 && (reason === "quotaExceeded" || reason === "dailyLimitExceeded")) {
    throw new AppError("QUOTA_EXCEEDED", "YouTube API 일일 쿼터를 다 썼습니다. 내일 다시 시도하세요.");
  }
  if ((res.status === 400 || res.status === 403) && (reason === "keyInvalid" || message.includes("API key"))) {
    throw new AppError("MISSING_KEY", "YOUTUBE_API_KEY가 올바르지 않습니다. .env의 키를 확인하세요.");
  }
  throw new AppError("UPSTREAM_ERROR", "YouTube API 호출에 실패했습니다.");
}

function thumbnailOf(thumbnails?: Thumbnails): string {
  return thumbnails?.medium?.url ?? thumbnails?.default?.url ?? "";
}

function toVideo(raw: RawVideo): Video {
  return {
    id: raw.id,
    title: raw.snippet.title,
    channelId: raw.snippet.channelId,
    channelTitle: raw.snippet.channelTitle,
    publishedAt: raw.snippet.publishedAt,
    thumbnailUrl: thumbnailOf(raw.snippet.thumbnails),
    viewCount: Number(raw.statistics?.viewCount ?? 0),
    tags: raw.snippet.tags ?? [],
  };
}

async function getVideosByIds(ids: string[], opts: YtOpts): Promise<Video[]> {
  if (ids.length === 0) return [];
  const data = await ytGet<ListResponse<RawVideo>>(
    "videos",
    { part: "snippet,statistics", id: ids.slice(0, MAX_VIDEO_IDS).join(",") },
    opts,
  );
  return (data.items ?? []).map(toVideo);
}

export async function getChannel(input: string, opts: YtOpts): Promise<ChannelInfo> {
  const value = input.trim();
  const lookup: Record<string, string> = value.startsWith("UC")
    ? { id: value }
    : { forHandle: value.startsWith("@") ? value : `@${value}` };

  const data = await ytGet<ListResponse<RawChannel>>(
    "channels",
    { part: "snippet,statistics,contentDetails", ...lookup },
    opts,
  );
  const raw = data.items?.[0];
  if (!raw) {
    throw new AppError("CHANNEL_NOT_FOUND", "채널을 찾을 수 없습니다. 채널 ID(UC…)나 핸들(@…)을 확인하세요.");
  }

  return {
    id: raw.id,
    title: raw.snippet.title,
    description: raw.snippet.description ?? "",
    thumbnailUrl: thumbnailOf(raw.snippet.thumbnails),
    subscriberCount: Number(raw.statistics?.subscriberCount ?? 0),
    videoCount: Number(raw.statistics?.videoCount ?? 0),
    uploadsPlaylistId: raw.contentDetails.relatedPlaylists.uploads,
  };
}

export async function getRecentVideos(uploadsPlaylistId: string, opts: YtOpts, max = 30): Promise<Video[]> {
  const data = await ytGet<ListResponse<{ contentDetails?: { videoId?: string } }>>(
    "playlistItems",
    { part: "contentDetails", playlistId: uploadsPlaylistId, maxResults: String(max) },
    opts,
  );
  const ids = (data.items ?? []).flatMap((item) => item.contentDetails?.videoId ?? []);
  const videos = await getVideosByIds(ids, opts);
  return videos.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export async function searchRecentVideos(
  keywords: string[],
  opts: YtOpts,
  params: { now: Date; days?: number; perKeyword?: number; market?: Market },
): Promise<Video[]> {
  if (keywords.length === 0) return [];
  const { now, days = 30, perKeyword = 10, market = "KR" } = params;
  const { regionCode, relevanceLanguage } = MARKETS[market];
  const publishedAfter = new Date(now.getTime() - days * DAY_MS).toISOString();

  const results = await Promise.all(
    keywords.map((q) =>
      ytGet<ListResponse<{ id?: { videoId?: string } }>>(
        "search",
        {
          part: "snippet",
          type: "video",
          q,
          order: "viewCount",
          publishedAfter,
          regionCode,
          relevanceLanguage,
          maxResults: String(perKeyword),
        },
        opts,
      ),
    ),
  );
  const ids = [...new Set(results.flatMap((r) => (r.items ?? []).flatMap((item) => item.id?.videoId ?? [])))];
  return getVideosByIds(ids, opts);
}
