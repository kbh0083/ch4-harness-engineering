import { AppError, toErrorResponse } from "@/lib/errors";
import { generateRecommendations } from "@/services/recommender";
import { OUTPUT_LANGUAGES, type ChannelAnalysis, type OutputLanguage } from "@/types";

const INVALID = "분석 결과가 올바르지 않습니다. 다시 분석하세요.";

export async function POST(req: Request) {
  try {
    const lang = (new URL(req.url).searchParams.get("lang") || "ko") as OutputLanguage;
    if (!Object.hasOwn(OUTPUT_LANGUAGES, lang)) {
      throw new AppError("BAD_REQUEST", "추천 언어는 ko, en, ja 중 하나여야 합니다.");
    }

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

    const result = await generateRecommendations(body as ChannelAnalysis, undefined, lang);
    return Response.json(result, { status: 200 });
  } catch (err) {
    const { status, body } = toErrorResponse(err);
    return Response.json(body, { status });
  }
}
