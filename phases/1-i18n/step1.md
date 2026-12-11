# Step 1: recommend-language

## 배경

yt-next는 이미 동작하는 MVP다(Phase 0-mvp 완료). 이번 Phase `1-i18n`은 **트렌드 검색 지역(한국·미국·일본)과 추천 결과 언어(한국어·English·日本語)를 고르는 기능**을 더한다. 화면 문구는 한국어 그대로 두고, i18n 라이브러리와 키워드 자동 번역은 쓰지 않는다(`docs/ADR.md` ADR-009).

Step 0에서 `src/types/index.ts`에 `MARKETS`, `Market`, `OUTPUT_LANGUAGES`, `OutputLanguage`와 `ChannelAnalysis.market`이 추가됐다. 이 step은 **Claude 추천 서비스가 출력 언어와 트렌드 지역을 반영하게** 만든다.

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md`
- `/docs/ADR.md` (ADR-006, ADR-009)
- `/src/types/index.ts` (Step 0에서 추가된 상수·타입)
- `/src/services/recommender.ts`, `/src/services/recommender.test.ts`

기존 코드를 꼼꼼히 읽고, 설계 의도를 이해한 뒤 작업하라.

## 작업

**테스트를 먼저 작성하고** 구현한다(TDD).

### 1. `src/services/recommender.ts`

시그니처를 다음으로 바꾼다. **세 번째 인자로 추가**해서 기존 호출 `generateRecommendations(analysis, client)`가 그대로 동작해야 한다:

```ts
export function buildPrompt(analysis: ChannelAnalysis, language?: OutputLanguage): string   // 기본 "ko"
export async function generateRecommendations(
  analysis: ChannelAnalysis,
  client: Anthropic = new Anthropic(),
  language: OutputLanguage = "ko",
): Promise<RecommendationResult>
```

- `SYSTEM`의 "한국어로 답하는"을 빼서 언어 중립으로 만든다. 언어 지시는 `buildPrompt`가 넣는다. 데이터 근거, 수치를 지어내지 말 것, `referenceVideoIds` 제약, 구체적인 제목안 같은 기존 지시는 유지한다.
- `buildPrompt`에 두 가지를 넣는다:
  - **트렌드 지역**: `MARKETS[analysis.market].label` (예: "미국"). "뜨는 영상은 이 지역 기준이며, 추천도 이 지역 시청자를 기준으로 하라"는 지시. `analysis.market`이 없거나 `MARKETS`에 없는 값이면 `"KR"`로 취급한다. 이유: 클라이언트가 보낸 본문이라 값을 믿을 수 없다.
  - **출력 언어**: `OUTPUT_LANGUAGES[language]` (예: "English"). "모든 텍스트 필드(oneLiner, strengths, title, hook, whyNow, fitWithMyChannel)를 이 언어로 쓰라"는 지시.
- `messages.parse` 호출 옵션(model `claude-opus-5-5`, `max_tokens`, `betas`, `fallbacks`, `output_config`), 에러 처리, `referenceVideoIds` 필터링은 바꾸지 않는다.

### 2. 테스트 (`src/services/recommender.test.ts`)

가짜 client(기존 방식)로 실제 네트워크 없이:
- `language`를 생략하면 프롬프트에 "한국어"가 들어간다.
- `language: "en"`이면 client에 넘어간 메시지 내용에 "English"가, `"ja"`이면 "日本語"가 들어간다.
- `market: "US"`인 analysis면 프롬프트에 "미국"이 들어간다.
- `market`이 이상한 값(예: `"XX" as never`)이면 예외 없이 "한국"으로 처리된다.
- `SYSTEM`(client에 넘어간 `system`)에 "한국어로 답하는"이 더 이상 없다.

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
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가? (테스트에서 실제 네트워크 호출 금지)
3. 결과에 따라 `phases/1-i18n/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"`
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- `generateRecommendations`의 인자 순서를 바꾸거나 options 객체로 바꾸지 마라. 이유: 기존 호출·테스트를 그대로 두기 위해서다.
- 언어별 프롬프트 템플릿 파일이나 번역 사전을 만들지 마라. 이유: ADR "하지 않는 것". 언어 이름 한 줄만 넣으면 Claude가 그 언어로 쓴다.
- zod 스키마(`RecommendationSchema`)와 결과 타입을 바꾸지 마라. 이유: 언어만 바뀌고 구조는 같다.
- 에러 메시지(`AppError` 메시지)를 다국어로 만들지 마라. 이유: 화면은 한국어 고정이다(PRD).
- 라우트와 UI를 건드리지 마라. 이유: Step 2~3의 범위다.
- 기존 테스트를 깨뜨리지 마라
