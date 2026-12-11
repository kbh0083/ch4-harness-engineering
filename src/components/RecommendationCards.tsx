"use client";

import { useState } from "react";
import type { Recommendation, ViralVideo } from "@/types";

const FORMAT_LABEL = { long: "롱폼", short: "쇼츠" } as const;

function watchUrl(id: string) {
  return `https://www.youtube.com/watch?v=${id}`;
}

function toMarkdown(rec: Recommendation, refs: ViralVideo[]) {
  const lines = [
    `## ${rec.title}`,
    "",
    `- 포맷: ${FORMAT_LABEL[rec.format]}`,
    `- 기획: ${rec.hook}`,
    `- 왜 지금: ${rec.whyNow}`,
    `- 내 채널과의 연결: ${rec.fitWithMyChannel}`,
  ];
  if (refs.length > 0) {
    lines.push("- 참고 영상:", ...refs.map((v) => `  - [${v.title}](${watchUrl(v.id)})`));
  }
  return lines.join("\n");
}

function Card({ rec, viral }: { rec: Recommendation; viral: ViralVideo[] }) {
  const [copied, setCopied] = useState(false);
  const refs = rec.referenceVideoIds
    .map((id) => viral.find((v) => v.id === id))
    .filter((v): v is ViralVideo => Boolean(v));

  async function copy() {
    try {
      await navigator.clipboard.writeText(toMarkdown(rec, refs));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 클립보드 권한이 없으면 조용히 무시한다.
    }
  }

  return (
    <article className="space-y-3 rounded-md border border-neutral-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-neutral-900">{rec.title}</h3>
        <span className="shrink-0 rounded bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700">
          {FORMAT_LABEL[rec.format]}
        </span>
      </div>
      <p className="text-sm leading-relaxed text-neutral-700">{rec.hook}</p>
      <dl className="space-y-2 text-sm leading-relaxed">
        <div>
          <dt className="text-xs text-neutral-500">왜 지금</dt>
          <dd className="text-neutral-700">{rec.whyNow}</dd>
        </div>
        <div>
          <dt className="text-xs text-neutral-500">내 채널과의 연결</dt>
          <dd className="text-neutral-700">{rec.fitWithMyChannel}</dd>
        </div>
        {refs.length > 0 && (
          <div>
            <dt className="text-xs text-neutral-500">참고 영상</dt>
            {refs.map((v) => (
              <dd key={v.id}>
                <a
                  href={watchUrl(v.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-teal-700 hover:underline"
                >
                  {v.title}
                </a>
              </dd>
            ))}
          </div>
        )}
      </dl>
      <button type="button" onClick={copy} className="text-sm text-neutral-500 hover:text-neutral-800">
        {copied ? "복사됨" : "복사"}
      </button>
    </article>
  );
}

export default function RecommendationCards({
  recommendations,
  viral,
}: {
  recommendations: Recommendation[];
  viral: ViralVideo[];
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {recommendations.map((rec, i) => (
        <Card key={`${i}-${rec.title}`} rec={rec} viral={viral} />
      ))}
    </div>
  );
}
