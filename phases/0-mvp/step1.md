# Step 1: core-logic

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md` (특히 "핵심 타입", "에러 처리")
- `/docs/ADR.md` (ADR-004, ADR-005)
- `/package.json`, `/vitest.config.ts`, `/tsconfig.json` (Step 0에서 생성)

이전 step에서 만들어진 코드를 꼼꼼히 읽고, 설계 의도를 이해한 뒤 작업하라.

## 작업

순수 계산 로직과 타입을 만든다. **테스트를 먼저 작성하고** 구현한다(TDD).

### 1. `src/types/index.ts`
`docs/ARCHITECTURE.md`의 "핵심 타입" 블록에 있는 타입을 그대로 export한다(`Video`, `ChannelInfo`, `MyVideo`, `ViralVideo`, `ChannelAnalysis`, `Recommendation`, `RecommendationResult`, `ErrorCode`, `ApiErrorBody`). 필드를 추가하거나 빼지 마라.

### 2. `src/lib/analysis.ts` — 순수 함수만
```ts
export function median(nums: number[]): number;                       // 빈 배열이면 0
export function withRatio(videos: Video[]): { medianViews: number; videos: MyVideo[] };
                                                                     // ratio = viewCount / median (median 0이면 ratio 0), 소수 둘째 자리 반올림
export function topPerformers(videos: MyVideo[], limit = 3, minRatio = 1.5): MyVideo[];
                                                                     // ratio >= minRatio, ratio 내림차순, 최대 limit
export function extractKeywords(videos: Video[], limit = 3): string[];
export function viewsPerDay(viewCount: number, publishedAt: string, now: Date): number;
                                                                     // viewCount / max(1, 경과일), 정수로 반올림
export function rankViral(videos: Video[], opts: { excludeChannelId: string; now: Date; limit?: number }): ViralVideo[];
                                                                     // id 중복 제거 → excludeChannelId 제외 → viewsPerDay 계산 → 내림차순 → limit(기본 15)
export function formatCount(n: number): string;
                                                                     // < 10,000: "1,234" / < 1억: "12.3만" / 이상: "1.2억" (소수 한 자리, .0이면 생략: "12만")
```
`extractKeywords` 규칙:
- 태그는 가중치 2, 제목 단어는 가중치 1로 빈도를 센다.
- 제목은 공백과 문장부호(`[](){}|,.!?:;"'#/\-_~…·` 등)로 나눈다. 비교는 소문자로 한다.
- 2글자 미만, 순수 숫자, 불용어는 뺀다. 불용어는 파일 안의 작은 상수 배열로 둔다(예: `the, and, for, with, how, to, 그리고, 하는, 하기, 방법, 영상, 오늘, 진짜, 이번, ep, vlog, shorts`). 20개 내외면 충분하다.
- 빈도 내림차순, 같으면 먼저 등장한 순서. 상위 `limit`개.

### 3. `src/lib/errors.ts`
```ts
export class AppError extends Error { constructor(public code: ErrorCode, message: string) }
export function toErrorResponse(err: unknown): { status: number; body: ApiErrorBody };
```
- 상태 매핑: BAD_REQUEST 400, CHANNEL_NOT_FOUND 404, QUOTA_EXCEEDED 429, MISSING_KEY 500, UPSTREAM_ERROR 502.
- `AppError`가 아니면 `{ status: 502, body: { error: { code: "UPSTREAM_ERROR", message: "외부 서비스 호출 중 오류가 발생했습니다. 잠시 후 다시 시도하세요." } } }`. 원래 에러 메시지·스택을 body에 넣지 마라.

### 4. 테스트
- `src/lib/analysis.test.ts`: 각 함수마다 정상 케이스 + 경계 케이스(빈 배열, 짝수 개 중앙값, median 0, 경과일 0일, 중복 id, 내 채널 제외, 9,999 / 10,000 / 123,456 / 1억 표기, 불용어·숫자 제거, 태그 가중치가 제목보다 우선).
- `src/lib/errors.test.ts`: 코드별 상태, 알 수 없는 에러는 502에 원래 메시지가 노출되지 않음.
- Step 0의 `src/lib/smoke.test.ts`는 지운다.

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - ARCHITECTURE.md 디렉토리 구조를 따르는가? (`src/types/index.ts`, `src/lib/analysis.ts`, `src/lib/errors.ts`만 추가)
   - ADR 기술 스택을 벗어나지 않았는가?
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"`
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- `src/lib/`에서 `Date.now()`, `new Date()`(인자 없는), `process.env`, `fetch`를 쓰지 마라. 이유: 순수 함수여야 테스트가 결정적이다. 현재 시각은 `now` 인자로 받는다.
- 형태소 분석기 등 키워드용 라이브러리를 설치하지 마라. 이유: ADR-005, 단순 빈도로 충분하다.
- 쇼츠/영상 길이 관련 필드나 로직을 추가하지 마라. 이유: ADR-004, 쇼츠는 구분하지 않는다.
- 에러 클래스를 `AppError` 외에 더 만들지 마라. 이유: ADR "하지 않는 것".
- 기존 테스트를 깨뜨리지 마라
