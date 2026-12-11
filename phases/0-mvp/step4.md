# Step 4: api-routes

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md` (데이터 흐름, 에러 처리)
- `/docs/ADR.md` (ADR-002)
- `/src/types/index.ts`, `/src/lib/analysis.ts`, `/src/lib/errors.ts` (Step 1)
- `/src/services/youtube.ts` (Step 2)
- `/src/services/recommender.ts` (Step 3)

이전 step에서 만들어진 코드를 꼼꼼히 읽고, 설계 의도를 이해한 뒤 작업하라.

## 작업

Route Handler 2개를 만든다. **테스트를 먼저 작성하고** 구현한다(TDD). 라우트는 조립만 하고 계산 로직을 새로 만들지 않는다.

### 1. `src/app/api/channel/route.ts` — `export async function GET(req: Request)`
1. `process.env.YOUTUBE_API_KEY`가 없으면 `AppError("MISSING_KEY", ".env에 YOUTUBE_API_KEY를 넣고 개발 서버를 재시작하세요.")`.
2. `channel` = 쿼리 `channel`(trim) || `process.env.YOUTUBE_CHANNEL_ID`. 둘 다 없으면 `AppError("BAD_REQUEST", "채널 ID(UC…)나 핸들(@…)을 입력하세요.")`.
3. `getChannel` → `getRecentVideos(uploadsPlaylistId, 30)` → `withRatio` → `topPerformers`.
4. 키워드: 쿼리 `keywords`가 있으면 콤마로 나눠 trim, 빈 값 제거, 최대 3개. 없으면 `extractKeywords(videos, 3)`.
   - 영상 0개 채널이면 키워드가 `[]`일 수 있다. 이것은 에러가 아니다: 검색을 건너뛰고 `keywords: []`, `viral: []`인 정상 200 응답을 돌려준다.
5. `now = new Date()` → `searchRecentVideos(keywords, opts, { now })` → `rankViral(..., { excludeChannelId: channel.id, now, limit: 15 })`.
6. `ChannelAnalysis`를 JSON 200으로 반환. 에러는 `toErrorResponse`로 변환해 반환한다.

### 2. `src/app/api/recommend/route.ts` — `export async function POST(req: Request)`
1. body를 JSON으로 파싱한다. 실패하거나 `channel`이 없거나, `videos`·`viral`·`keywords`가 배열이 아니면 `AppError("BAD_REQUEST", "분석 결과가 올바르지 않습니다. 다시 분석하세요.")`. (검증은 이 정도로 충분하다. 별도 zod 입력 스키마를 만들지 마라.)
2. `generateRecommendations(body)` → `RecommendationResult`를 JSON 200으로 반환. 에러는 `toErrorResponse`.

두 라우트 모두 응답은 `Response.json(data, { status })`로 만든다.

### 3. 테스트
- `src/app/api/channel/route.test.ts`, `src/app/api/recommend/route.test.ts`.
- `vi.mock("@/services/youtube")`, `vi.mock("@/services/recommender")`로 서비스를 대체한다. lib 함수는 실제 것을 쓴다.
- `process.env`는 각 테스트에서 설정·복원한다(`vi.stubEnv` 사용).
- channel: 키 없음 → 500 MISSING_KEY / 채널 없음 → 400 / env 채널 기본값 사용 / `keywords` 쿼리가 있으면 `extractKeywords` 대신 그 값으로 검색 / 영상 0개 + keywords 없음 → 200, `keywords: []`, `viral: []`, 검색 서비스가 빈 배열로만 불리거나 안 불림 / 서비스가 QUOTA_EXCEEDED → 429 / 정상 → 200 + `viral`이 조회수/일 내림차순, 내 채널 영상 제외.
- recommend: 잘못된 body → 400 / 서비스 UPSTREAM_ERROR → 502 / 정상 → 200.
- **보안**: 모든 에러 응답 본문 문자열에 테스트용 키 값(예: `"test-yt-key-123"`)이 포함되지 않음을 확인한다.

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - ARCHITECTURE.md 디렉토리 구조를 따르는가? (`src/app/api/channel/route.ts`, `src/app/api/recommend/route.ts`와 테스트만 추가)
   - ADR 기술 스택을 벗어나지 않았는가?
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가? (키는 라우트에서만 읽고 응답에 넣지 않음)
3. 결과에 따라 `phases/0-mvp/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"`
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- 미들웨어, 서버 액션, rate limit, 캐시(`revalidate`, `unstable_cache`)를 추가하지 마라. 이유: MVP, ADR "하지 않는 것".
- 추천 라우트에서 YouTube를 다시 호출하지 마라. 이유: ADR-002, 2단계는 1단계 결과만 받는다.
- 라우트에 키워드·점수 계산 로직을 새로 쓰지 마라. 이유: 계산은 `lib/analysis.ts`에 이미 있다.
- 키 값, 원본 에러 메시지, 스택을 응답이나 `console.log`에 남기지 마라. 이유: CLAUDE.md CRITICAL.
- 기존 테스트를 깨뜨리지 마라
