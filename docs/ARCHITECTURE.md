# 아키텍처

MVP다. 아래 파일 목록이 전부이고, 여기 없는 파일·레이어·추상화를 만들지 않는다.

## 디렉토리 구조
```
src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx                 # <Dashboard /> 하나만 렌더
│   └── api/
│       ├── channel/route.ts     # GET  1단계: 채널 진단 + 뜨는 영상 (YouTube)
│       └── recommend/route.ts   # POST 2단계: 추천 생성 (Claude)
├── components/
│   └── Dashboard.tsx            # 'use client'. 화면 전체 (필요하면 같은 폴더에 2~3개로 분리 가능, 최대 4파일)
├── types/index.ts               # 도메인 타입 전부
├── lib/
│   ├── analysis.ts              # 순수 함수: 중앙값 배수, 키워드, 조회수/일, 바이럴 정렬, 숫자 표기
│   └── errors.ts                # AppError + 에러 코드 → HTTP 응답 변환
└── services/
    ├── youtube.ts               # YouTube Data API v3 (fetch)
    └── recommender.ts           # Claude API (@anthropic-ai/sdk)
```
테스트는 대상 파일 옆에 `*.test.ts(x)`로 둔다.

## 레이어 규칙 (의존 방향은 한쪽으로만)
```
components ──fetch──▶ app/api ──▶ services ──▶ lib, types
                                   (외부 I/O)   (순수)
```
- `lib/`: 순수 함수만. `process.env`, fetch, Date.now() 직접 호출 금지(현재 시각은 인자로 받는다).
- `services/`: 외부 API 호출만. 의존성(fetch 함수, Anthropic client)을 인자로 받고, 기본값으로 실제 구현을 쓴다. 클래스·인터페이스·팩토리 없이 **export한 async 함수**로 만든다.
- `app/api/`: API 키(`process.env`)를 읽는 유일한 곳. (예외: `app/page.tsx`는 입력칸 초기값용으로 비밀이 아닌 `YOUTUBE_CHANNEL_ID`만 읽는다.) 서비스 호출 순서를 조립하고 `AppError`를 HTTP 응답으로 바꾼다.
- `components/`: `/api/*`만 호출한다. 상태는 `useState`.

## 데이터 흐름
```
[분석하기] Dashboard
  ① GET /api/channel?channel=@handle[&keywords=a,b,c][&market=KR|US|JP]   (market 없으면 KR, 그 외 값은 400)
       youtube.getChannel → youtube.getRecentVideos(30)
       lib: withRatio / topPerformers / extractKeywords(3)   (keywords 파라미터가 있으면 추출 생략)
       youtube.searchRecentVideos(keywords, { now, market })   (regionCode/relevanceLanguage = MARKETS[market])
       lib: rankViral(내 채널 제외, 중복 제거, 조회수/일 정렬, 상위 15)
     ← ChannelAnalysis  → 화면에 진단 + 뜨는 영상 표 먼저 표시
  ② POST /api/recommend?lang=ko|en|ja  body = ①의 ChannelAnalysis 그대로   (lang 없으면 ko, 그 외 값은 400)
       recommender.generateRecommendations(analysis, client, lang)   (트렌드 지역은 analysis.market)
     ← RecommendationResult → 추천 카드 표시
```
- 서버는 상태를 저장하지 않는다. ②는 ①의 결과를 요청 본문으로 받으므로 추천 재시도 시 YouTube 쿼터를 다시 쓰지 않는다.
- 키워드 칩을 고치고 재검색 = ①을 `keywords` 파라미터와 함께 다시 호출.
- 트렌드 지역 변경 = 다음 ① 호출부터 `market` 적용(자동 재실행 안 함, 쿼터). 추천 언어 변경 = 분석 결과가 있고 viral이 있으면 ②만 자동 재호출(쿼터 없음).

## 핵심 타입 (src/types/index.ts)
```ts
type Video = { id: string; title: string; channelId: string; channelTitle: string;
               publishedAt: string; thumbnailUrl: string; viewCount: number; tags: string[] };
type ChannelInfo = { id: string; title: string; description: string; thumbnailUrl: string;
                     subscriberCount: number; videoCount: number; uploadsPlaylistId: string };
type MyVideo = Video & { ratio: number };            // 조회수 ÷ 중앙값
type ViralVideo = Video & { viewsPerDay: number };
const MARKETS = { KR: { label: "한국", regionCode: "KR", relevanceLanguage: "ko" },
                  US: { label: "미국", regionCode: "US", relevanceLanguage: "en" },
                  JP: { label: "일본", regionCode: "JP", relevanceLanguage: "ja" } } as const;
type Market = keyof typeof MARKETS;                  // "KR" | "US" | "JP"
const OUTPUT_LANGUAGES = { ko: "한국어", en: "English", ja: "日本語" } as const;
type OutputLanguage = keyof typeof OUTPUT_LANGUAGES; // "ko" | "en" | "ja"
type ChannelAnalysis = { channel: ChannelInfo; medianViews: number; videos: MyVideo[];
                         topVideos: MyVideo[]; keywords: string[]; viral: ViralVideo[]; market: Market };
type Recommendation = { title: string; hook: string; format: "long" | "short"; whyNow: string;
                        fitWithMyChannel: string; referenceVideoIds: string[] };
type RecommendationResult = { channelSummary: { oneLiner: string; strengths: string[] };
                              recommendations: Recommendation[] };
type ErrorCode = "BAD_REQUEST" | "MISSING_KEY" | "CHANNEL_NOT_FOUND" | "QUOTA_EXCEEDED" | "UPSTREAM_ERROR";
type ApiErrorBody = { error: { code: ErrorCode; message: string } };
```

## 에러 처리
- 하나의 `AppError(code, message)` 클래스만 쓴다. 에러 클래스 계층을 만들지 않는다.
- 코드 → 상태: BAD_REQUEST 400, CHANNEL_NOT_FOUND 404, QUOTA_EXCEEDED 429, MISSING_KEY 500, UPSTREAM_ERROR 502. 알 수 없는 에러는 UPSTREAM_ERROR 502로 처리한다.
- `message`는 한국어로, 사용자가 다음에 할 일을 적는다(예: ".env에 YOUTUBE_API_KEY를 넣고 서버를 재시작하세요"). 키 값·스택은 절대 넣지 않는다.

## 상태 관리
- 서버: 없음 (DB·캐시·세션 없음).
- 클라이언트: `Dashboard`의 `useState`만. `channelState`와 `recommendState`가 각각 `idle | loading | done | error`. 선택값 `market`(기본 KR)·`lang`(기본 ko)도 `useState`.
