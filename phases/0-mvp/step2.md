# Step 2: youtube-service

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md`
- `/docs/ADR.md` (ADR-003, ADR-004)
- `/src/types/index.ts`, `/src/lib/errors.ts`, `/src/lib/analysis.ts` (Step 1에서 생성)

이전 step에서 만들어진 코드를 꼼꼼히 읽고, 설계 의도를 이해한 뒤 작업하라.

## 작업

`src/services/youtube.ts`에 YouTube Data API v3 래퍼를 만든다. **테스트를 먼저 작성하고** 구현한다(TDD). 클래스 없이 export한 async 함수 3개만 만든다.

```ts
export type YtOpts = { apiKey: string; fetchFn?: typeof fetch };   // fetchFn 기본값 globalThis.fetch

export async function getChannel(input: string, opts: YtOpts): Promise<ChannelInfo>;
// input이 "UC"로 시작하면 channels.list?id=, "@"로 시작하면 channels.list?forHandle=, 그 외는 "@"를 붙여 forHandle로 조회
// part=snippet,statistics,contentDetails. items가 비면 AppError("CHANNEL_NOT_FOUND", "채널을 찾을 수 없습니다. 채널 ID(UC…)나 핸들(@…)을 확인하세요.")
// uploadsPlaylistId = contentDetails.relatedPlaylists.uploads, thumbnailUrl = snippet.thumbnails.medium.url (없으면 default.url)

export async function getRecentVideos(uploadsPlaylistId: string, opts: YtOpts, max = 30): Promise<Video[]>;
// playlistItems.list(part=contentDetails, maxResults=max)로 videoId 목록 → videos.list(part=snippet,statistics, id=콤마 연결) 한 번으로 상세 조회
// 결과는 publishedAt 내림차순
// 영상 0개 채널 대응: playlistItems가 404(reason "playlistNotFound")이거나 items가 비면 [] 반환. videoId가 없으면 videos.list를 호출하지 않는다

export async function searchRecentVideos(
  keywords: string[], opts: YtOpts, params: { now: Date; days?: number; perKeyword?: number }
): Promise<Video[]>;
// 키워드마다 search.list(part=snippet, type=video, q, order=viewCount, publishedAfter=now-days(기본 30)의 ISO 문자열,
//   regionCode=KR, relevanceLanguage=ko, maxResults=perKeyword(기본 10))
// 모든 videoId를 모아 중복 제거 후 videos.list 한 번(최대 50개)으로 상세 조회. 정렬·필터는 하지 않는다(lib/rankViral 몫)
// keywords가 비면 fetch 없이 [] 반환
```

공통 규칙:
- 베이스 URL `https://www.googleapis.com/youtube/v3/`, 쿼리는 `URLSearchParams`로 만들고 `key=apiKey`를 붙인다. 내부 헬퍼 함수 하나(`ytGet(path, params, opts)`)로 공통화한다.
- 응답 → `Video` 변환 헬퍼 하나: `viewCount`는 `Number(statistics.viewCount ?? 0)`, `tags`는 `snippet.tags ?? []`, 썸네일은 `medium` → `default` 순.
- 에러 매핑:
  - HTTP 403이고 응답 `error.errors[0].reason`이 `quotaExceeded` 또는 `dailyLimitExceeded` → `AppError("QUOTA_EXCEEDED", "YouTube API 일일 쿼터를 다 썼습니다. 내일 다시 시도하세요.")`
  - HTTP 400/403이고 reason이 `keyInvalid` 또는 메시지에 "API key" 포함 → `AppError("MISSING_KEY", "YOUTUBE_API_KEY가 올바르지 않습니다. .env의 키를 확인하세요.")`
  - 그 외 non-2xx 또는 fetch 예외 → `AppError("UPSTREAM_ERROR", "YouTube API 호출에 실패했습니다.")`
  - 에러 메시지에 API 키나 요청 URL을 넣지 마라.

테스트 `src/services/youtube.test.ts`:
- 가짜 `fetchFn`(vi.fn)으로 URL별 응답을 돌려준다. 실제 네트워크 호출 금지.
- `getChannel`: id/핸들/`@` 없는 입력 각각의 쿼리 파라미터, 빈 items → CHANNEL_NOT_FOUND.
- `getRecentVideos`: playlistItems → videos 두 번 호출, 필드 변환, 정렬. 404 playlistNotFound / 빈 items → `[]`이고 videos.list 호출 0회.
- `searchRecentVideos`: 키워드 수만큼 search 호출 + videos 1번, `publishedAfter`가 `now - 30일`, 중복 id 제거, 빈 키워드 시 fetch 0회.
- 403 quotaExceeded → QUOTA_EXCEEDED, keyInvalid → MISSING_KEY, 500 → UPSTREAM_ERROR, 에러 메시지에 apiKey 문자열이 없음.

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - ARCHITECTURE.md 디렉토리 구조를 따르는가? (`src/services/youtube.ts`와 테스트만 추가)
   - ADR 기술 스택을 벗어나지 않았는가? (`googleapis` 금지, fetch만)
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"`
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- `process.env`를 이 파일에서 읽지 마라. 이유: 키는 라우트에서 읽어 `opts.apiKey`로 넘긴다(ARCHITECTURE 레이어 규칙).
- 실제 YouTube API를 호출하는 테스트를 쓰지 마라. 이유: 키 없이도 테스트가 통과해야 한다.
- 영상 길이(`contentDetails.duration`), `videoDuration` 필터를 넣지 마라. 이유: ADR-004, 쇼츠 구분 없음.
- 재시도, 캐시, 페이지네이션(`pageToken`)을 구현하지 마라. 이유: MVP, 30개·키워드당 10개면 한 페이지로 충분하다.
- 기존 테스트를 깨뜨리지 마라
