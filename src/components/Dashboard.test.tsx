// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Dashboard from "./Dashboard";
import type { ChannelAnalysis, RecommendationResult } from "@/types";

const analysis: ChannelAnalysis = {
  channel: {
    id: "UC123",
    title: "내 코딩 채널",
    description: "",
    thumbnailUrl: "https://i.ytimg.com/c.jpg",
    subscriberCount: 12345,
    videoCount: 10,
    uploadsPlaylistId: "UU123",
  },
  medianViews: 1000,
  videos: [],
  topVideos: [
    {
      id: "m1",
      title: "잘 된 영상",
      channelId: "UC123",
      channelTitle: "내 코딩 채널",
      publishedAt: "2026-11-01T00:00:00Z",
      thumbnailUrl: "",
      viewCount: 2400,
      tags: [],
      ratio: 2.4,
    },
  ],
  keywords: ["코딩", "파이썬"],
  viral: [
    {
      id: "v1",
      title: "요즘 뜨는 파이썬 영상",
      channelId: "UCother",
      channelTitle: "남의 채널",
      publishedAt: "2026-12-01T00:00:00Z",
      thumbnailUrl: "https://i.ytimg.com/v1.jpg",
      viewCount: 500000,
      tags: [],
      viewsPerDay: 50000,
    },
  ],
  market: "KR",
};

const result: RecommendationResult = {
  channelSummary: { oneLiner: "입문자용 코딩 채널", strengths: ["쉬운 설명"] },
  recommendations: [
    {
      title: "추천 제목 A",
      hook: "한 줄 기획",
      format: "long",
      whyNow: "지금 뜬다",
      fitWithMyChannel: "내 강점과 맞다",
      referenceVideoIds: ["v1"],
    },
  ],
};

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function urls() {
  return fetchMock.mock.calls.map((c) => String(c[0]));
}

describe("Dashboard", () => {
  it("초기 렌더: 입력칸에 defaultChannel, 분석하기 버튼", () => {
    render(<Dashboard defaultChannel="@mychannel" />);
    expect((screen.getByRole("textbox", { name: "채널" }) as HTMLInputElement).value).toBe("@mychannel");
    expect(screen.getByRole("button", { name: "분석하기" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("분석하기 → 진단·뜨는 영상 표시 후 자동으로 추천 표시", async () => {
    fetchMock.mockImplementation((url: string) =>
      String(url).startsWith("/api/channel") ? json(analysis) : json(result),
    );
    render(<Dashboard defaultChannel="@mychannel" />);
    fireEvent.click(screen.getByRole("button", { name: "분석하기" }));

    expect(await screen.findByText("내 코딩 채널")).toBeTruthy();
    expect(screen.getAllByText("요즘 뜨는 파이썬 영상").length).toBeGreaterThan(0);
    expect(await screen.findByText("추천 제목 A")).toBeTruthy();
    expect(screen.getByText("입문자용 코딩 채널")).toBeTruthy();

    const called = urls();
    expect(called).toHaveLength(2);
    expect(called[0]).toBe("/api/channel?channel=%40mychannel");
    expect(called[1]).toBe("/api/recommend");
    const init = fetchMock.mock.calls[1][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual(analysis);
  });

  it("recommend 502 → 진단은 남고 다시 시도 버튼, 다시 시도는 recommend만 재호출", async () => {
    fetchMock.mockImplementation((url: string) =>
      String(url).startsWith("/api/channel")
        ? json(analysis)
        : json({ error: { code: "UPSTREAM_ERROR", message: "추천 생성 실패" } }, 502),
    );
    render(<Dashboard defaultChannel="@mychannel" />);
    fireEvent.click(screen.getByRole("button", { name: "분석하기" }));

    const retry = await screen.findByRole("button", { name: "다시 시도" });
    expect(screen.getByText("추천 생성 실패")).toBeTruthy();
    expect(screen.getByText("내 코딩 채널")).toBeTruthy();
    expect(screen.getAllByText("요즘 뜨는 파이썬 영상").length).toBeGreaterThan(0);

    fetchMock.mockImplementation(() => json(result));
    fireEvent.click(retry);
    expect(await screen.findByText("추천 제목 A")).toBeTruthy();
    expect(urls()).toEqual(["/api/channel?channel=%40mychannel", "/api/recommend", "/api/recommend"]);
  });

  it("영상 0개 채널 → 키워드 직접 입력 안내, recommend 호출 안 함", async () => {
    fetchMock.mockImplementation(() => json({ ...analysis, topVideos: [], videos: [], keywords: [], viral: [] }));
    render(<Dashboard defaultChannel="@mychannel" />);
    fireEvent.click(screen.getByRole("button", { name: "분석하기" }));

    expect(await screen.findByText(/키워드를 자동으로 뽑지 못했습니다/)).toBeTruthy();
    expect(screen.getByText("아직 업로드한 영상이 없습니다")).toBeTruthy();
    expect(screen.getByText(/키워드로 뜨는 영상을 먼저 찾아야/)).toBeTruthy();
    expect(urls()).toEqual(["/api/channel?channel=%40mychannel"]);
  });

  it("channel MISSING_KEY → 입력칸 아래 .env 안내", async () => {
    fetchMock.mockImplementation(() =>
      json({ error: { code: "MISSING_KEY", message: "YouTube API 키가 없습니다." } }, 500),
    );
    render(<Dashboard defaultChannel="@mychannel" />);
    fireEvent.click(screen.getByRole("button", { name: "분석하기" }));

    expect(await screen.findByText(/YouTube API 키가 없습니다/)).toBeTruthy();
    expect(screen.getByText(/\.env.*재시작/)).toBeTruthy();
    expect(urls()).toHaveLength(1);
  });

  it("키워드 추가 후 다시 검색 → keywords 파라미터로 channel 재호출", async () => {
    fetchMock.mockImplementation((url: string) =>
      String(url).startsWith("/api/channel")
        ? json({ ...analysis, topVideos: [], keywords: [], viral: [] })
        : json(result),
    );
    render(<Dashboard defaultChannel="@mychannel" />);
    fireEvent.click(screen.getByRole("button", { name: "분석하기" }));
    await screen.findByText(/키워드를 자동으로 뽑지 못했습니다/);

    fireEvent.change(screen.getByRole("textbox", { name: "키워드 추가" }), { target: { value: "러스트" } });
    fireEvent.click(screen.getByRole("button", { name: "추가" }));
    fireEvent.click(screen.getByRole("button", { name: "이 키워드로 다시 검색" }));

    await waitFor(() => expect(urls()).toHaveLength(2));
    expect(urls()[1]).toBe("/api/channel?channel=%40mychannel&keywords=%EB%9F%AC%EC%8A%A4%ED%8A%B8");
  });
});
