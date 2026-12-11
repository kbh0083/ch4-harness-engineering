# Step 2: api-params

## 배경

yt-next는 이미 동작하는 MVP다(Phase 0-mvp 완료). 이번 Phase `1-i18n`은 **트렌드 검색 지역(한국·미국·일본)과 추천 결과 언어(한국어·English·日本語)를 고르는 기능**을 더한다(`docs/ADR.md` ADR-009).

- Step 0: `src/types/index.ts`에 `MARKETS`, `Market`, `OUTPUT_LANGUAGES`, `OutputLanguage`, `ChannelAnalysis.market` 추가. `searchRecentVideos(keywords, opts, { now, market })`가 지역을 받는다. channel 라우트는 임시로 `market: "KR"`을 반환한다.
- Step 1: `generateRecommendations(analysis, client?, language = "ko")`가 출력 언어를 받고, 트렌드 지역은 `analysis.market`에서 읽는다.

이 step은 **두 Route Handler에 쿼리 파라미터를 연결**한다.

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md` (데이터 흐름)
- `/docs/ADR.md` (ADR-002, ADR-009)
- `/src/types/index.ts`
- `/src/services/youtube.ts` (`searchRecentVideos`), `/src/services/recommender.ts` (`generateRecommendations`)
- `/src/app/api/channel/route.ts`, `/src/app/api/channel/route.test.ts`
- `/src/app/api/recommend/route.ts`, `/src/app/api/recommend/route.test.ts`
- `/src/lib/errors.ts`

기존 코드를 꼼꼼히 읽고, 설계 의도를 이해한 뒤 작업하라.

## 작업

**테스트를 먼저 작성하고** 구현한다(TDD).

### 1. `GET /api/channel` — `?market=`

- 쿼리 `market`이 없거나 빈 문자열이면 `"KR"`.
- 값이 `MARKETS`의 키(`KR`, `US`, `JP`)가 아니면 `AppError("BAD_REQUEST", "트렌드 지역은 KR, US, JP 중 하나여야 합니다.")`. 검사는 `Object.hasOwn(MARKETS, value)` 수준으로 충분하다. 대소문자 변환은 하지 않는다.
- 이 검사는 YouTube를 호출하기 **전에** 한다(잘못된 요청에 쿼터를 쓰지 않도록).
- `searchRecentVideos(keywords, opts, { now, market })`로 넘기고, 응답 `ChannelAnalysis.market`에 그 값을 넣는다(Step 0의 임시 `"KR"` 교체).

### 2. `POST /api/recommend` — `?lang=`

- 쿼리 `lang`이 없거나 빈 문자열이면 `"ko"`.
- 값이 `OUTPUT_LANGUAGES`의 키(`ko`, `en`, `ja`)가 아니면 `AppError("BAD_REQUEST", "추천 언어는 ko, en, ja 중 하나여야 합니다.")`.
- `generateRecommendations(body, undefined, lang)`으로 호출한다(두 번째 인자 `undefined` → 기본 Anthropic client).
- 본문 검증(기존 최소 검증)은 그대로 둔다. `body.market`은 검증하지 않는다(서비스가 잘못된 값을 KR로 처리한다).

### 3. 테스트

`vi.mock`으로 서비스를 대체하는 기존 방식 그대로:
- channel: `market` 없음 → `searchRecentVideos`가 `market: "KR"`로 불리고 응답 `market === "KR"` / `?market=US` → `"US"`로 불리고 응답 `market === "US"` / `?market=XX`, `?market=us` → 400 BAD_REQUEST이고 `getChannel`이 호출되지 않음.
- recommend: `lang` 없음 → `generateRecommendations`가 `(body, undefined, "ko")`로 불림 / `?lang=ja` → `"ja"` / `?lang=fr` → 400이고 서비스가 호출되지 않음.
- 기존 보안 테스트(에러 응답에 키 값 없음)는 유지한다.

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
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가? (키는 라우트에서만 읽고 응답·로그에 넣지 않음)
3. 결과에 따라 `phases/1-i18n/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"`
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- `lang`을 요청 본문에 넣지 마라. 이유: 본문은 1단계 결과(`ChannelAnalysis`) 그대로라는 ADR-002 규칙을 지킨다.
- zod 입력 스키마나 공통 쿼리 파서 헬퍼 파일을 만들지 마라. 이유: 라우트당 몇 줄이면 된다(ADR "하지 않는 것").
- 추천 라우트에서 YouTube를 다시 호출하지 마라. 이유: ADR-002.
- UI를 건드리지 마라. 이유: Step 3의 범위다.
- 기존 테스트를 깨뜨리지 마라
