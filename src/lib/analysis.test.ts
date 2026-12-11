import { describe, expect, it } from "vitest";
import type { MyVideo, Video } from "@/types";
import {
  extractKeywords,
  formatCount,
  median,
  rankViral,
  topPerformers,
  viewsPerDay,
  withRatio,
} from "./analysis";

function video(overrides: Partial<Video> = {}): Video {
  return {
    id: "v1",
    title: "",
    channelId: "UC_me",
    channelTitle: "me",
    publishedAt: "2026-12-01T00:00:00Z",
    thumbnailUrl: "https://i.ytimg.com/vi/v1/mqdefault.jpg",
    viewCount: 0,
    tags: [],
    ...overrides,
  };
}

function myVideo(id: string, ratio: number): MyVideo {
  return { ...video({ id }), ratio };
}

describe("median", () => {
  it("빈 배열이면 0", () => {
    expect(median([])).toBe(0);
  });

  it("홀수 개면 가운데 값 (정렬 안 된 입력)", () => {
    expect(median([5, 1, 3])).toBe(3);
  });

  it("짝수 개면 가운데 두 값의 평균", () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it("입력 배열을 변경하지 않는다", () => {
    const nums = [3, 1, 2];
    median(nums);
    expect(nums).toEqual([3, 1, 2]);
  });
});

describe("withRatio", () => {
  it("중앙값과 영상별 배수(소수 둘째 자리 반올림)를 계산한다", () => {
    const result = withRatio([
      video({ id: "a", viewCount: 100 }),
      video({ id: "b", viewCount: 300 }),
      video({ id: "c", viewCount: 200 }),
      video({ id: "d", viewCount: 1000 }),
    ]);
    expect(result.medianViews).toBe(250);
    expect(result.videos.map((v) => [v.id, v.ratio])).toEqual([
      ["a", 0.4],
      ["b", 1.2],
      ["c", 0.8],
      ["d", 4],
    ]);
  });

  it("반올림: 2/3 → 0.67", () => {
    const result = withRatio([
      video({ id: "x", viewCount: 3 }),
      video({ id: "y", viewCount: 2 }),
      video({ id: "z", viewCount: 3 }),
    ]);
    expect(result.medianViews).toBe(3);
    expect(result.videos.find((v) => v.id === "y")?.ratio).toBe(0.67);
  });

  it("중앙값이 0이면 ratio는 0", () => {
    const result = withRatio([
      video({ id: "a", viewCount: 0 }),
      video({ id: "b", viewCount: 0 }),
      video({ id: "c", viewCount: 50 }),
    ]);
    expect(result.medianViews).toBe(0);
    expect(result.videos.every((v) => v.ratio === 0)).toBe(true);
  });

  it("빈 배열이면 medianViews 0, videos []", () => {
    expect(withRatio([])).toEqual({ medianViews: 0, videos: [] });
  });
});

describe("topPerformers", () => {
  it("ratio >= 1.5만 ratio 내림차순으로 최대 3개", () => {
    const videos = [
      myVideo("a", 1.4),
      myVideo("b", 2),
      myVideo("c", 1.5),
      myVideo("d", 5),
      myVideo("e", 3),
    ];
    expect(topPerformers(videos).map((v) => v.id)).toEqual(["d", "e", "b"]);
  });

  it("limit, minRatio 인자를 따른다", () => {
    const videos = [myVideo("a", 1.1), myVideo("b", 2), myVideo("c", 0.9)];
    expect(topPerformers(videos, 1, 1).map((v) => v.id)).toEqual(["b"]);
    expect(topPerformers(videos, 5, 1).map((v) => v.id)).toEqual(["b", "a"]);
  });

  it("조건을 만족하는 영상이 없거나 빈 배열이면 []", () => {
    expect(topPerformers([myVideo("a", 1.49)])).toEqual([]);
    expect(topPerformers([])).toEqual([]);
  });
});

describe("extractKeywords", () => {
  it("빈 배열이면 []", () => {
    expect(extractKeywords([])).toEqual([]);
  });

  it("태그(가중치 2)가 제목 단어(가중치 1)보다 우선한다", () => {
    const videos = [
      video({ title: "파이썬 입문", tags: ["코딩"] }),
      video({ title: "파이썬 심화", tags: [] }),
    ];
    // 태그 1회(코딩 = 2)가 제목 2회(파이썬 = 2)와 같은 무게, 동점이면 먼저 등장한 순서
    expect(extractKeywords(videos, 1)).toEqual(["코딩"]);

    const more = [
      video({ title: "리액트 기초", tags: ["타입스크립트"] }),
      video({ title: "리액트 훅", tags: ["타입스크립트"] }),
      video({ title: "리액트 상태", tags: [] }),
    ];
    // 타입스크립트 = 태그 2회 × 2 = 4, 리액트 = 제목 3회 = 3
    expect(extractKeywords(more, 2)).toEqual(["타입스크립트", "리액트"]);
  });

  it("제목을 공백과 문장부호로 나누고 소문자로 비교한다", () => {
    const videos = [
      video({ title: "[React] 입문|React…강의/react-훅", tags: ["REACT"] }),
    ];
    expect(extractKeywords(videos, 3)).toEqual(["react", "입문", "강의"]);
  });

  it("2글자 미만, 순수 숫자, 불용어를 뺀다", () => {
    const videos = [
      video({
        title: "a 1 2026 100 오늘 진짜 방법 vlog Shorts EP 영상 the and 캠핑",
        tags: ["123", "x", "브이로그", "Vlog"],
      }),
    ];
    expect(extractKeywords(videos)).toEqual(["브이로그", "캠핑"]);
  });

  it("빈도 내림차순, 같으면 먼저 등장한 순서로 상위 limit개", () => {
    const videos = [
      video({ title: "가나 다라 마바 사아" }),
      video({ title: "사아 마바 자차" }),
      video({ title: "사아" }),
    ];
    // 사아 3, 마바 2, 가나 1, 다라 1, 자차 1
    expect(extractKeywords(videos)).toEqual(["사아", "마바", "가나"]);
    expect(extractKeywords(videos, 5)).toEqual(["사아", "마바", "가나", "다라", "자차"]);
  });
});

describe("viewsPerDay", () => {
  const now = new Date("2026-12-11T00:00:00Z");

  it("조회수 ÷ 경과일, 정수로 반올림", () => {
    expect(viewsPerDay(1000, "2026-12-01T00:00:00Z", now)).toBe(100);
    expect(viewsPerDay(1000, "2026-12-08T00:00:00Z", now)).toBe(333);
  });

  it("경과일이 1일 미만(0일)이면 1일로 본다", () => {
    expect(viewsPerDay(500, "2026-12-11T00:00:00Z", now)).toBe(500);
    expect(viewsPerDay(500, "2026-12-10T18:00:00Z", now)).toBe(500);
  });

  it("미래 시각(시계 오차)도 1일로 본다", () => {
    expect(viewsPerDay(500, "2026-12-12T00:00:00Z", now)).toBe(500);
  });
});

describe("rankViral", () => {
  const now = new Date("2026-12-11T00:00:00Z");

  it("중복 제거 → 내 채널 제외 → 조회수/일 내림차순", () => {
    const videos = [
      video({ id: "a", channelId: "UC_other", viewCount: 1000, publishedAt: "2026-12-01T00:00:00Z" }), // 100/일
      video({ id: "b", channelId: "UC_other", viewCount: 900, publishedAt: "2026-12-10T00:00:00Z" }), // 900/일
      video({ id: "a", channelId: "UC_other", viewCount: 1000, publishedAt: "2026-12-01T00:00:00Z" }), // 중복
      video({ id: "mine", channelId: "UC_me", viewCount: 99999, publishedAt: "2026-12-10T00:00:00Z" }), // 내 채널
      video({ id: "c", channelId: "UC_other2", viewCount: 500, publishedAt: "2026-12-09T00:00:00Z" }), // 250/일
    ];
    const result = rankViral(videos, { excludeChannelId: "UC_me", now });
    expect(result.map((v) => [v.id, v.viewsPerDay])).toEqual([
      ["b", 900],
      ["c", 250],
      ["a", 100],
    ]);
  });

  it("기본 limit은 15, limit 인자를 따른다", () => {
    const videos = Array.from({ length: 20 }, (_, i) =>
      video({ id: `v${i}`, channelId: "UC_other", viewCount: i * 10 }),
    );
    expect(rankViral(videos, { excludeChannelId: "UC_me", now })).toHaveLength(15);
    const top2 = rankViral(videos, { excludeChannelId: "UC_me", now, limit: 2 });
    expect(top2.map((v) => v.id)).toEqual(["v19", "v18"]);
  });

  it("빈 배열이면 []", () => {
    expect(rankViral([], { excludeChannelId: "UC_me", now })).toEqual([]);
  });
});

describe("formatCount", () => {
  it("1만 미만은 천 단위 구분", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(1234)).toBe("1,234");
    expect(formatCount(9999)).toBe("9,999");
  });

  it("1억 미만은 만 단위, 소수 한 자리 (.0 생략)", () => {
    expect(formatCount(10000)).toBe("1만");
    expect(formatCount(123456)).toBe("12.3만");
    expect(formatCount(120000)).toBe("12만");
    expect(formatCount(12345678)).toBe("1,234.6만");
  });

  it("1억 이상은 억 단위", () => {
    expect(formatCount(100000000)).toBe("1억");
    expect(formatCount(123456789)).toBe("1.2억");
  });

  it("반올림하면 1억이 되는 값은 억으로 표기", () => {
    expect(formatCount(99999999)).toBe("1억");
  });
});
