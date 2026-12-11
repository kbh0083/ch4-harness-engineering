"use client";

import { useEffect, useRef, useState, type FormEvent, type JSX } from "react";
import { formatCount } from "@/lib/analysis";
import { MARKETS, OUTPUT_LANGUAGES } from "@/types";
import type { ApiErrorBody, ChannelAnalysis, Market, OutputLanguage, RecommendationResult } from "@/types";
import RecommendationCards from "./RecommendationCards";
import ViralTable from "./ViralTable";

type ApiError = ApiErrorBody["error"];
type Status = "idle" | "loading" | "done" | "error";
type AsyncState<T> = { status: Status; data?: T; error?: ApiError };

const NETWORK_ERROR: ApiError = {
  code: "UPSTREAM_ERROR",
  message: "서버에 연결하지 못했습니다. 개발 서버가 켜져 있는지 확인하고 다시 시도하세요.",
};

async function callApi<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw NETWORK_ERROR;
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw (body as ApiErrorBody | null)?.error ?? NETWORK_ERROR;
  return body as T;
}

function asApiError(err: unknown): ApiError {
  return err && typeof err === "object" && "code" in err && "message" in err ? (err as ApiError) : NETWORK_ERROR;
}

const sectionTitle = "text-sm font-medium text-neutral-500";
const card = "space-y-3 rounded-md border border-neutral-200 bg-white p-5";
const chip = "rounded bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700";
const primaryButton =
  "rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50";
const textButton = "text-sm text-neutral-500 hover:text-neutral-800";
const input =
  "rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none";

export default function Dashboard({ defaultChannel }: { defaultChannel: string }): JSX.Element {
  const [channelInput, setChannelInput] = useState(defaultChannel);
  const [channelState, setChannelState] = useState<AsyncState<ChannelAnalysis>>({ status: "idle" });
  const [recommendState, setRecommendState] = useState<AsyncState<RecommendationResult>>({ status: "idle" });
  const [keywords, setKeywords] = useState<string[]>([]);
  const [newKeyword, setNewKeyword] = useState("");
  const [market, setMarket] = useState<Market>("KR");
  const [lang, setLang] = useState<OutputLanguage>("ko");
  const keywordInputRef = useRef<HTMLInputElement>(null);

  const analysis = channelState.data;
  const busy = channelState.status === "loading" || recommendState.status === "loading";
  const noAutoKeywords = channelState.status === "done" && analysis?.keywords.length === 0;

  useEffect(() => {
    if (noAutoKeywords) keywordInputRef.current?.focus();
  }, [noAutoKeywords]);

  async function recommend(data: ChannelAnalysis, language: OutputLanguage) {
    setRecommendState({ status: "loading" });
    try {
      const result = await callApi<RecommendationResult>(`/api/recommend?lang=${language}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      setRecommendState({ status: "done", data: result });
    } catch (err) {
      setRecommendState({ status: "error", error: asApiError(err) });
    }
  }

  async function analyze(withKeywords?: string[]) {
    setChannelState((prev) => ({ status: "loading", data: prev.data }));
    setRecommendState({ status: "idle" });
    const params = new URLSearchParams({ channel: channelInput.trim(), market });
    if (withKeywords && withKeywords.length > 0) params.set("keywords", withKeywords.join(","));
    let data: ChannelAnalysis;
    try {
      data = await callApi<ChannelAnalysis>(`/api/channel?${params.toString()}`);
    } catch (err) {
      setChannelState((prev) => ({ status: "error", data: prev.data, error: asApiError(err) }));
      return;
    }
    setChannelState({ status: "done", data });
    setKeywords(data.keywords);
    if (data.viral.length > 0) await recommend(data, lang);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void analyze();
  }

  function changeLang(next: OutputLanguage) {
    setLang(next);
    if (analysis && analysis.viral.length > 0 && !busy) void recommend(analysis, next);
  }

  function addKeyword(e: FormEvent) {
    e.preventDefault();
    const k = newKeyword.trim();
    if (!k || keywords.includes(k) || keywords.length >= 3) return;
    setKeywords([...keywords, k]);
    setNewKeyword("");
  }

  const summary = recommendState.status === "done" ? recommendState.data?.channelSummary : undefined;
  const viralMarketLabel = (analysis && MARKETS[analysis.market]?.label) || MARKETS.KR.label;
  const maxRatio = Math.max(1, ...(analysis?.topVideos.map((v) => v.ratio) ?? []));

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-6 py-10">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold text-neutral-900">yt-next</h1>
        <form onSubmit={onSubmit} className="flex gap-2">
          <input
            aria-label="채널"
            value={channelInput}
            onChange={(e) => setChannelInput(e.target.value)}
            placeholder="채널 ID(UC…) 또는 핸들(@…)"
            className={`${input} w-full max-w-md`}
          />
          <select
            aria-label="트렌드 지역"
            value={market}
            onChange={(e) => setMarket(e.target.value as Market)}
            disabled={busy}
            className={input}
          >
            {(Object.keys(MARKETS) as Market[]).map((m) => (
              <option key={m} value={m}>
                {MARKETS[m].label}
              </option>
            ))}
          </select>
          <select
            aria-label="추천 언어"
            value={lang}
            onChange={(e) => changeLang(e.target.value as OutputLanguage)}
            disabled={busy}
            className={input}
          >
            {(Object.keys(OUTPUT_LANGUAGES) as OutputLanguage[]).map((l) => (
              <option key={l} value={l}>
                {OUTPUT_LANGUAGES[l]}
              </option>
            ))}
          </select>
          <button type="submit" disabled={busy} className={primaryButton}>
            {busy ? "분석 중…" : "분석하기"}
          </button>
        </form>
        {market !== "KR" && (
          <p className="text-sm text-neutral-500">
            해외 트렌드는 그 나라 언어로 키워드를 넣어야 잘 나옵니다 (예: 미국 → 영어 키워드).
          </p>
        )}
        {channelState.status === "error" && channelState.error && (
          <div className="space-y-1 text-sm text-red-600" role="alert">
            <p>{channelState.error.message}</p>
            {channelState.error.code === "MISSING_KEY" && (
              <p>프로젝트 루트의 .env 파일에 키를 넣고(.env.example 참고) 개발 서버를 재시작하세요.</p>
            )}
          </div>
        )}
      </header>

      {analysis && (
        <>
          <section className="space-y-3">
            <h2 className={sectionTitle}>내 채널 진단</h2>
            <div className={card}>
              <div className="flex items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={analysis.channel.thumbnailUrl} alt="" className="h-14 w-14 rounded-full" />
                <div>
                  <p className="text-base font-semibold text-neutral-900">{analysis.channel.title}</p>
                  <p className="text-sm text-neutral-500">
                    구독자 <span className="tabular-nums">{formatCount(analysis.channel.subscriberCount)}</span> · 영상{" "}
                    <span className="tabular-nums">{formatCount(analysis.channel.videoCount)}</span> · 중앙값 조회수{" "}
                    <span className="tabular-nums">{formatCount(analysis.medianViews)}</span>
                  </p>
                </div>
              </div>
              {summary && (
                <div className="space-y-2 border-t border-neutral-200 pt-3">
                  <p className="text-sm leading-relaxed text-neutral-900">{summary.oneLiner}</p>
                  <ul className="flex flex-wrap gap-2">
                    {summary.strengths.map((s) => (
                      <li key={s} className={chip}>
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <div className={card}>
              <h2 className={sectionTitle}>키워드</h2>
              {keywords.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {keywords.map((k) => (
                    <li key={k} className={`${chip} flex items-center gap-1`}>
                      {k}
                      <button
                        type="button"
                        aria-label={`${k} 삭제`}
                        onClick={() => setKeywords(keywords.filter((x) => x !== k))}
                        className="text-neutral-400 hover:text-neutral-800"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                analysis.keywords.length === 0 && (
                  <p className="text-sm leading-relaxed text-neutral-700">
                    업로드 영상이 없어 키워드를 자동으로 뽑지 못했습니다. 다룰 주제 키워드를 추가한 뒤 다시
                    검색하세요.
                  </p>
                )
              )}
              <form onSubmit={addKeyword} className="flex gap-2">
                <input
                  ref={keywordInputRef}
                  aria-label="키워드 추가"
                  value={newKeyword}
                  onChange={(e) => setNewKeyword(e.target.value)}
                  disabled={keywords.length >= 3}
                  placeholder="키워드 (최대 3개)"
                  className={`${input} w-40 py-1`}
                />
                <button type="submit" disabled={keywords.length >= 3} className={textButton}>
                  추가
                </button>
              </form>
              <button
                type="button"
                disabled={busy || keywords.length === 0}
                onClick={() => void analyze(keywords)}
                className={primaryButton}
              >
                이 키워드로 다시 검색
              </button>
            </div>

            <div className={card}>
              <h2 className={sectionTitle}>잘 된 영상 Top 3</h2>
              {analysis.topVideos.length === 0 ? (
                <p className="text-sm text-neutral-500">
                  {analysis.videos.length === 0
                    ? "아직 업로드한 영상이 없습니다"
                    : "중앙값의 1.5배를 넘은 영상이 아직 없습니다"}
                </p>
              ) : (
                <ol className="space-y-3">
                  {analysis.topVideos.map((v) => (
                    <li key={v.id} className="space-y-1">
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="text-neutral-700">{v.title}</span>
                        <span className="tabular-nums text-right font-medium text-teal-700">
                          {v.ratio.toFixed(1)}배
                        </span>
                      </div>
                      <div className="h-1.5 rounded bg-neutral-100">
                        <div className="h-1.5 rounded bg-teal-700" style={{ width: `${(v.ratio / maxRatio) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className={sectionTitle}>다음 영상 추천</h2>
            {recommendState.status === "loading" && (
              <div className="grid gap-4 md:grid-cols-2" aria-label="추천 생성 중">
                {[0, 1, 2].map((i) => (
                  <div key={i} className={`${card} animate-pulse`}>
                    <div className="h-4 w-2/3 rounded bg-neutral-100" />
                    <div className="h-3 w-full rounded bg-neutral-100" />
                    <div className="h-3 w-5/6 rounded bg-neutral-100" />
                  </div>
                ))}
              </div>
            )}
            {recommendState.status === "error" && recommendState.error && (
              <div className={card}>
                <p className="text-sm text-red-600">{recommendState.error.message}</p>
                <button type="button" disabled={busy} onClick={() => void recommend(analysis, lang)} className={primaryButton}>
                  다시 시도
                </button>
              </div>
            )}
            {recommendState.status === "done" && recommendState.data && (
              <RecommendationCards recommendations={recommendState.data.recommendations} viral={analysis.viral} />
            )}
            {recommendState.status === "idle" && channelState.status !== "loading" && analysis.viral.length === 0 && (
              <p className="text-sm text-neutral-500">키워드로 뜨는 영상을 먼저 찾아야 추천을 만들 수 있습니다.</p>
            )}
          </section>

          <section className="space-y-3">
            <h2 className={sectionTitle}>
              요즘 뜨는 영상 · {viralMarketLabel} (최근 30일, 조회수/일 순)
            </h2>
            <ViralTable videos={analysis.viral} />
          </section>
        </>
      )}
    </main>
  );
}
