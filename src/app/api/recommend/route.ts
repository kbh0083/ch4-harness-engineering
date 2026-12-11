import { AppError, toErrorResponse } from "@/lib/errors";
import { generateRecommendations } from "@/services/recommender";
import type { ChannelAnalysis } from "@/types";

const INVALID = "분석 결과가 올바르지 않습니다. 다시 분석하세요.";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as Partial<ChannelAnalysis> | null;
    if (
      !body ||
      typeof body !== "object" ||
      !body.channel ||
      !Array.isArray(body.videos) ||
      !Array.isArray(body.viral) ||
      !Array.isArray(body.keywords)
    ) {
      throw new AppError("BAD_REQUEST", INVALID);
    }

    const result = await generateRecommendations(body as ChannelAnalysis);
    return Response.json(result, { status: 200 });
  } catch (err) {
    const { status, body } = toErrorResponse(err);
    return Response.json(body, { status });
  }
}
