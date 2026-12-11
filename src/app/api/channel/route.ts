import { extractKeywords, rankViral, topPerformers, withRatio } from "@/lib/analysis";
import { AppError, toErrorResponse } from "@/lib/errors";
import { getChannel, getRecentVideos, searchRecentVideos } from "@/services/youtube";
import { MARKETS, type ChannelAnalysis, type Market } from "@/types";

export async function GET(req: Request) {
  try {
    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) {
      throw new AppError("MISSING_KEY", ".env에 YOUTUBE_API_KEY를 넣고 개발 서버를 재시작하세요.");
    }

    const params = new URL(req.url).searchParams;
    // 쿼터를 쓰기 전에 검사한다.
    const market = (params.get("market") || "KR") as Market;
    if (!Object.hasOwn(MARKETS, market)) {
      throw new AppError("BAD_REQUEST", "트렌드 지역은 KR, US, JP 중 하나여야 합니다.");
    }

    const input = params.get("channel")?.trim() || process.env.YOUTUBE_CHANNEL_ID;
    if (!input) throw new AppError("BAD_REQUEST", "채널 ID(UC…)나 핸들(@…)을 입력하세요.");

    const opts = { apiKey };
    const channel = await getChannel(input, opts);
    const { medianViews, videos } = withRatio(await getRecentVideos(channel.uploadsPlaylistId, opts, 30));
    const topVideos = topPerformers(videos);

    const keywordParam = params.get("keywords");
    const keywords = keywordParam
      ? keywordParam.split(",").map((k) => k.trim()).filter(Boolean).slice(0, 3)
      : extractKeywords(videos, 3);

    // 키워드가 없으면(영상 0개 채널) 검색을 건너뛴다. 에러가 아니다.
    const now = new Date();
    const found = keywords.length > 0 ? await searchRecentVideos(keywords, opts, { now, market }) : [];
    const viral = rankViral(found, { excludeChannelId: channel.id, now, limit: 15 });

    const analysis: ChannelAnalysis = { channel, medianViews, videos, topVideos, keywords, viral, market };
    return Response.json(analysis, { status: 200 });
  } catch (err) {
    const { status, body } = toErrorResponse(err);
    return Response.json(body, { status });
  }
}
