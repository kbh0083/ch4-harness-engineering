import { formatCount } from "@/lib/analysis";
import type { ViralVideo } from "@/types";

export default function ViralTable({ videos }: { videos: ViralVideo[] }) {
  if (videos.length === 0) {
    return <p className="text-sm text-neutral-500">키워드로 찾은 최근 30일 영상이 없습니다.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-md border border-neutral-200 bg-white">
      <table className="w-full text-sm">
        <thead className="border-b border-neutral-200 text-xs text-neutral-500">
          <tr>
            <th className="px-3 py-2 text-left font-medium">썸네일</th>
            <th className="px-3 py-2 text-left font-medium">제목 · 채널</th>
            <th className="px-3 py-2 text-left font-medium">업로드일</th>
            <th className="whitespace-nowrap px-3 py-2 text-right font-medium">조회수</th>
            <th className="whitespace-nowrap px-3 py-2 text-right font-medium">조회수/일</th>
          </tr>
        </thead>
        <tbody>
          {videos.map((v) => (
            <tr key={v.id} className="border-b border-neutral-200 last:border-0">
              <td className="px-3 py-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={v.thumbnailUrl} alt="" className="h-[54px] w-24 rounded object-cover" />
              </td>
              <td className="px-3 py-2">
                <a
                  href={`https://www.youtube.com/watch?v=${v.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-neutral-900 hover:text-teal-700"
                >
                  {v.title}
                </a>
                <div className="text-xs text-neutral-500">{v.channelTitle}</div>
              </td>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums text-neutral-500">
                {v.publishedAt.slice(0, 10)}
              </td>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums text-right text-neutral-700">{formatCount(v.viewCount)}</td>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums text-right font-medium text-teal-700">
                {formatCount(v.viewsPerDay)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
