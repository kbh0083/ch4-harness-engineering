import type { MyVideo, Video, ViralVideo } from "@/types";

const DAY_MS = 24 * 60 * 60 * 1000;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "how", "to", "in", "of", "is", "my",
  "그리고", "하는", "하기", "방법", "영상", "오늘", "진짜", "이번", "ep", "vlog", "shorts",
]);

// 공백과 흔한 문장부호로 제목을 나눈다.
const SPLIT_RE = /[\s[\](){}<>|,.!?:;"'`#/\\\-_~…·+=*&@^%$「」『』【】《》〈〉“”‘’]+/;

export function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function withRatio(videos: Video[]): { medianViews: number; videos: MyVideo[] } {
  const medianViews = median(videos.map((v) => v.viewCount));
  return {
    medianViews,
    videos: videos.map((v) => ({
      ...v,
      ratio: medianViews === 0 ? 0 : Math.round((v.viewCount / medianViews) * 100) / 100,
    })),
  };
}

export function topPerformers(videos: MyVideo[], limit = 3, minRatio = 1.5): MyVideo[] {
  return videos
    .filter((v) => v.ratio >= minRatio)
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, limit);
}

function isKeyword(word: string): boolean {
  return Array.from(word).length >= 2 && !/^\d+$/.test(word) && !STOPWORDS.has(word);
}

export function extractKeywords(videos: Video[], limit = 3): string[] {
  const counts = new Map<string, number>(); // Map은 삽입 순서를 유지한다 → 먼저 등장한 순서
  const add = (word: string, weight: number) => {
    if (isKeyword(word)) counts.set(word, (counts.get(word) ?? 0) + weight);
  };

  for (const v of videos) {
    for (const tag of v.tags) add(tag.trim().toLowerCase(), 2);
    for (const word of v.title.toLowerCase().split(SPLIT_RE)) add(word, 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1]) // 안정 정렬: 동점이면 먼저 등장한 순서 유지
    .slice(0, limit)
    .map(([word]) => word);
}

export function viewsPerDay(viewCount: number, publishedAt: string, now: Date): number {
  const days = (now.getTime() - Date.parse(publishedAt)) / DAY_MS;
  return Math.round(viewCount / Math.max(1, days));
}

export function rankViral(
  videos: Video[],
  opts: { excludeChannelId: string; now: Date; limit?: number },
): ViralVideo[] {
  const seen = new Set<string>();
  return videos
    .filter((v) => {
      if (seen.has(v.id)) return false;
      seen.add(v.id);
      return v.channelId !== opts.excludeChannelId;
    })
    .map((v) => ({ ...v, viewsPerDay: viewsPerDay(v.viewCount, v.publishedAt, opts.now) }))
    .sort((a, b) => b.viewsPerDay - a.viewsPerDay)
    .slice(0, opts.limit ?? 15);
}

function groupThousands(n: number): string {
  const [int, frac] = String(n).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac ? `${grouped}.${frac}` : grouped;
}

// 소수 한 자리로 반올림, .0이면 생략
function oneDecimal(n: number): string {
  return groupThousands(Math.round(n * 10) / 10);
}

export function formatCount(n: number): string {
  if (n < 10_000) return groupThousands(Math.round(n));
  const man = Math.round(n / 1_000) / 10;
  if (man < 10_000) return `${oneDecimal(man)}만`;
  return `${oneDecimal(n / 100_000_000)}억`;
}
