export type Video = {
  id: string;
  title: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl: string;
  viewCount: number;
  tags: string[];
};

export type ChannelInfo = {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  subscriberCount: number;
  videoCount: number;
  uploadsPlaylistId: string;
};

export type MyVideo = Video & { ratio: number }; // 조회수 ÷ 중앙값

export type ViralVideo = Video & { viewsPerDay: number };

export type ChannelAnalysis = {
  channel: ChannelInfo;
  medianViews: number;
  videos: MyVideo[];
  topVideos: MyVideo[];
  keywords: string[];
  viral: ViralVideo[];
};

export type Recommendation = {
  title: string;
  hook: string;
  format: "long" | "short";
  whyNow: string;
  fitWithMyChannel: string;
  referenceVideoIds: string[];
};

export type RecommendationResult = {
  channelSummary: { oneLiner: string; strengths: string[] };
  recommendations: Recommendation[];
};

export type ErrorCode =
  | "BAD_REQUEST"
  | "MISSING_KEY"
  | "CHANNEL_NOT_FOUND"
  | "QUOTA_EXCEEDED"
  | "UPSTREAM_ERROR";

export type ApiErrorBody = { error: { code: ErrorCode; message: string } };
