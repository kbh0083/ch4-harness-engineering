# Step 0: market-search

## 배경

yt-next는 이미 동작하는 MVP다(Phase 0-mvp 완료). 이번 Phase `1-i18n`은 **트렌드 검색 지역(한국·미국·일본)과 추천 결과 언어(한국어·English·日本語)를 고르는 기능**을 더한다. 화면 문구는 한국어 그대로 두고, i18n 라이브러리와 키워드 자동 번역은 쓰지 않는다(`docs/ADR.md` ADR-009).

이 step은 **타입 상수와 YouTube 검색의 지역 파라미터**만 다룬다.

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md` (핵심 타입, 데이터 흐름)
- `/docs/ADR.md` (ADR-004, ADR-009, "하지 않는 것" 표)
- `/src/types/index.ts`
- `/src/services/youtube.ts`, `/src/services/youtube.test.ts`
- `ChannelAnalysis` 객체를 만드는 곳: `/src/app/api/channel/route.ts`, `/src/app/api/recommend/route.test.ts`, `/src/services/recommender.test.ts`, `/src/components/Dashboard.test.tsx`

기존 코드를 꼼꼼히 읽고, 설계 의도를 이해한 뒤 작업하라.

## 작업

**테스트를 먼저 작성하고** 구현한다(TDD).

### 1. `src/types/index.ts`에 추가

```ts
export const MARKETS = {
  KR: { label: "한국", regionCode: "KR", relevanceLanguage: "ko" },
  US: { label: "미국", regionCode: "US", relevanceLanguage: "en" },
  JP: { label: "일본", regionCode: "JP", relevanceLanguage: "ja" },
} as const;
export type Market = keyof typeof MARKETS;

export const OUTPUT_LANGUAGES = { ko: "한국어", en: "English", ja: "日本語" } as const;
export type OutputLanguage = keyof typeof OUTPUT_LANGUAGES;
```

그리고 `ChannelAnalysis`에 **필수** 필드 `market: Market`를 추가한다.

### 2. `src/services/youtube.ts` — `searchRecentVideos`

세 번째 인자 `params`에 `market?: Market`(기본값 `"KR"`)를 추가한다. 시그니처:

```ts
searchRecentVideos(keywords: string[], opts: YtOpts, params: { now: Date; days?: number; perKeyword?: number; market?: Market }): Promise<Video[]>
```

`search.list`의 `regionCode`와 `relevanceLanguage`를 하드코딩된 `"KR"`/`"ko"` 대신 `MARKETS[market]`에서 가져온다. 나머지 동작(중복 제거, `videos.list` 조회, 빈 키워드면 `[]`)은 바꾸지 않는다.

### 3. `market` 필드 추가로 깨지는 곳 최소 수정

- `src/app/api/channel/route.ts`: 반환하는 `ChannelAnalysis`에 `market: "KR"`만 넣는다. (쿼리 파라미터 처리는 Step 2에서 한다. 이 step에서 하지 마라.)
- 테스트 픽스처(`recommend/route.test.ts`, `recommender.test.ts`의 `makeAnalysis`, `Dashboard.test.tsx`)에 `market: "KR"`를 추가한다.

### 4. 테스트 (`src/services/youtube.test.ts`)

- `market`을 생략하면 search URL에 `regionCode=KR`, `relevanceLanguage=ko`가 들어간다(기존 동작 유지).
- `market: "US"`이면 `regionCode=US`, `relevanceLanguage=en`, `market: "JP"`이면 `regionCode=JP`, `relevanceLanguage=ja`.
- 실제 네트워크 호출 없이 기존처럼 가짜 `fetchFn`으로 URL을 검사한다.

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - ARCHITECTURE.md 디렉토리 구조를 따르는가? (새 파일 없음)
   - ADR 기술 스택을 벗어나지 않았는가?
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가?
3. 결과에 따라 `phases/1-i18n/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"`
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- 새 파일(예: `src/lib/i18n.ts`, `src/constants.ts`)을 만들지 마라. 이유: ARCHITECTURE.md 파일 목록 밖이다. 상수는 `src/types/index.ts`에 둔다.
- i18n 라이브러리(next-intl 등)를 설치하지 마라. 이유: ADR "하지 않는 것".
- 이 step에서 라우트의 쿼리 파라미터 처리, recommender, UI를 건드리지 마라(위 3번의 `market: "KR"` 한 줄 제외). 이유: Step 1~3의 범위다.
- `MARKETS`에 KR·US·JP 외 지역을 추가하지 마라. 이유: PRD 범위.
- 기존 테스트를 깨뜨리지 마라
