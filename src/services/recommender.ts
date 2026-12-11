import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { MARKETS, OUTPUT_LANGUAGES } from "@/types";
import type { ChannelAnalysis, OutputLanguage, RecommendationResult } from "@/types";

export const RecommendationSchema = z.object({
  channelSummary: z.object({
    oneLiner: z.string(),
    strengths: z.array(z.string()).min(2).max(3),
  }),
  recommendations: z
    .array(
      z.object({
        title: z.string(),
        hook: z.string(),
        format: z.enum(["long", "short"]),
        whyNow: z.string(),
        fitWithMyChannel: z.string(),
        referenceVideoIds: z.array(z.string()).max(3),
      }),
    )
    .min(3)
    .max(5),
});

const SYSTEM = [
  "당신은 유튜브 콘텐츠 기획 도우미입니다.",
  "반드시 주어진 데이터(내 영상의 중앙값 대비 배수, 뜨는 영상의 조회수/일)를 근거로 말하고, 데이터에 없는 수치를 지어내지 마세요.",
  "referenceVideoIds는 제공된 '뜨는 영상' 목록의 id 중에서만 고르세요.",
  "제목안은 실제로 업로드할 수 있는 구체적인 제목으로 쓰세요.",
].join("\n");

const FAILED = "추천 생성에 실패했습니다. 다시 시도하세요.";

export function buildPrompt(analysis: ChannelAnalysis, language: OutputLanguage = "ko"): string {
  const { channel, videos, topVideos, keywords, viral } = analysis;
  // 클라이언트가 보낸 본문이라 market 값을 믿지 않는다.
  const market = Object.hasOwn(MARKETS, analysis.market ?? "") ? MARKETS[analysis.market] : MARKETS.KR;
  const lines = [
    `## 조건`,
    `트렌드 지역: ${market.label}. 뜨는 영상은 이 지역 기준이며, 추천도 이 지역 시청자를 기준으로 하세요.`,
    `출력 언어: ${OUTPUT_LANGUAGES[language]}. 모든 텍스트 필드(oneLiner, strengths, title, hook, whyNow, fitWithMyChannel)를 이 언어로 쓰세요.`,
    "",
    `## 내 채널`,
    `이름: ${channel.title}`,
    `설명: ${channel.description.slice(0, 300)}`,
    `키워드: ${keywords.join(", ")}`,
    "",
  ];

  if (videos.length === 0) {
    lines.push(
      "## 내 영상",
      "아직 업로드한 영상이 없는 새 채널입니다. fitWithMyChannel은 채널 이름·설명·키워드를 기준으로 쓰세요.",
    );
  } else {
    lines.push(`## 내 영상 (제목 | 조회수 | 중앙값 대비 배수, 중앙값 ${analysis.medianViews})`);
    for (const v of videos.slice(0, 30)) lines.push(`${v.title} | ${v.viewCount} | ${v.ratio.toFixed(1)}`);
    lines.push("", "## 잘 된 영상 Top 3");
    for (const v of topVideos.slice(0, 3)) lines.push(`${v.title} | ${v.viewCount} | ${v.ratio.toFixed(1)}`);
  }

  lines.push("", "## 뜨는 영상 (id | 제목 | 채널 | 조회수/일 | 업로드일)");
  for (const v of viral.slice(0, 15)) {
    lines.push(`${v.id} | ${v.title} | ${v.channelTitle} | ${Math.round(v.viewsPerDay)} | ${v.publishedAt.slice(0, 10)}`);
  }

  lines.push("", "위 데이터를 근거로 채널 요약과 다음 영상 추천 3~5개를 만들어 주세요.");
  return lines.join("\n");
}

export async function generateRecommendations(
  analysis: ChannelAnalysis,
  client: Anthropic = new Anthropic(),
  language: OutputLanguage = "ko",
): Promise<RecommendationResult> {
  let response;
  try {
    response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content: buildPrompt(analysis, language) }],
      output_config: { format: zodOutputFormat(RecommendationSchema) },
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new AppError(
        "MISSING_KEY",
        "Claude 인증이 없습니다. .env에 ANTHROPIC_API_KEY를 넣거나 터미널에서 ant auth login을 실행하세요.",
      );
    }
    if (err instanceof Anthropic.APIError) {
      throw new AppError("UPSTREAM_ERROR", "Claude API 호출에 실패했습니다. 다시 시도하세요.");
    }
    throw err;
  }

  const result = response.parsed_output;
  if (response.stop_reason === "refusal" || !result) throw new AppError("UPSTREAM_ERROR", FAILED);

  const viralIds = new Set(analysis.viral.map((v) => v.id));
  return {
    channelSummary: result.channelSummary,
    recommendations: result.recommendations.map((r) => ({
      ...r,
      referenceVideoIds: r.referenceVideoIds.filter((id) => viralIds.has(id)),
    })),
  };
}
