# Step 3: recommender-service

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md`
- `/docs/ADR.md` (ADR-006)
- `/src/types/index.ts`, `/src/lib/errors.ts` (Step 1)
- `/src/services/youtube.ts` (Step 2, 서비스 함수 스타일 참고)
- `node_modules/@anthropic-ai/sdk`의 `helpers/zod` export와 `messages.parse` / `beta.messages.parse` 타입 정의

이전 step에서 만들어진 코드를 꼼꼼히 읽고, 설계 의도를 이해한 뒤 작업하라.

## 작업

`src/services/recommender.ts`에 Claude 호출 함수 하나를 만든다. **테스트를 먼저 작성하고** 구현한다(TDD).

```ts
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

export const RecommendationSchema = z.object({ /* RecommendationResult와 같은 모양 */ });
// channelSummary: { oneLiner: string, strengths: string[] (2~3개) }
// recommendations: 3~5개, 각 { title, hook, format: "long"|"short", whyNow, fitWithMyChannel, referenceVideoIds: string[] (최대 3) }

export async function generateRecommendations(
  analysis: ChannelAnalysis,
  client: Anthropic = new Anthropic(),
): Promise<RecommendationResult>;
```

핵심 규칙:
- 모델 `claude-opus-5-5`, `max_tokens: 16000`, 비스트리밍. `output_config: { format: zodOutputFormat(RecommendationSchema) }`.
- 거절 대비 fallback: `client.beta.messages.parse({ ..., betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })`. **설치된 SDK 타입에서 이게 컴파일되지 않으면** fallback 없이 `client.messages.parse(...)`를 쓰고, step summary에 "fallback 미적용(SDK 미지원)"이라고 적는다. 타입 에러를 `as any`로 덮지 마라.
- `thinking`, `temperature`, `budget_tokens`를 보내지 마라(이 모델에서 400).
- 응답 처리: `stop_reason === "refusal"`이거나 `parsed_output`이 null이면 `AppError("UPSTREAM_ERROR", "추천 생성에 실패했습니다. 다시 시도하세요.")`.
- **참고 영상 무결성**: 각 추천의 `referenceVideoIds`에서 `analysis.viral`에 없는 id를 제거한다. 모델이 만든 가짜 id가 화면에 나가면 안 된다.
- 인증 오류(`Anthropic.AuthenticationError`) → `AppError("MISSING_KEY", "Claude 인증이 없습니다. .env에 ANTHROPIC_API_KEY를 넣거나 터미널에서 ant auth login을 실행하세요.")`. 그 외 `Anthropic.APIError` → `AppError("UPSTREAM_ERROR", "Claude API 호출에 실패했습니다. 다시 시도하세요.")`.

프롬프트 (system + user 한 번):
- system: 한국어로 답하는 유튜브 콘텐츠 기획 도우미. 반드시 주어진 데이터(내 영상 배수, 뜨는 영상 조회수/일)를 근거로 말하고, 근거 없는 수치를 지어내지 말 것. `referenceVideoIds`는 제공된 뜨는 영상 id 중에서만 고를 것. 제목안은 실제 업로드할 수 있는 구체적인 제목일 것.
- user: `analysis`를 간결한 텍스트로 직렬화한다. 채널 이름·설명(앞 300자), 키워드, 내 영상 최대 30개(제목 | 조회수 | 배수), 잘 된 영상 Top 3, 뜨는 영상 15개(id | 제목 | 채널 | 조회수/일 | 업로드일). 내 영상이 0개면 "아직 업로드한 영상이 없는 새 채널"이라고 명시하고, `fitWithMyChannel`은 채널 이름·설명·키워드 기준으로 쓰라고 지시한다. 직렬화는 이 파일 안의 작은 함수 하나(`buildPrompt(analysis): string`, export해서 테스트)로 한다.

테스트 `src/services/recommender.test.ts`:
- 가짜 client 객체(`{ beta: { messages: { parse: vi.fn() } }, messages: { parse: vi.fn() } }`를 `as unknown as Anthropic`)를 주입한다. 실제 API 호출 금지.
- 정상 응답 → `RecommendationResult` 반환, 호출 인자의 `model`이 `claude-opus-5-5`.
- `viral`에 없는 referenceVideoId가 걸러짐.
- `stop_reason: "refusal"` → UPSTREAM_ERROR, `parsed_output: null` → UPSTREAM_ERROR.
- `buildPrompt`에 뜨는 영상 id와 내 영상 제목이 포함됨. 내 영상 0개일 때 "새 채널" 문구가 포함됨.

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - ARCHITECTURE.md 디렉토리 구조를 따르는가? (`src/services/recommender.ts`와 테스트만 추가)
   - ADR 기술 스택을 벗어나지 않았는가?
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"` (fallback 적용 여부 포함)
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- 실제 Claude API를 호출하는 테스트를 쓰지 마라. 이유: 키 없이도 테스트가 통과해야 하고 비용이 든다.
- 모델 ID를 바꾸거나 날짜 접미사를 붙이지 마라(`claude-opus-5-5` 그대로). 이유: ADR-006.
- 스트리밍, tool use, 대화 히스토리, 프롬프트 템플릿 파일을 만들지 마라. 이유: 호출 1번이면 충분하다(MVP).
- 직접 재시도 루프를 쓰지 마라. 이유: SDK가 기본 재시도를 한다.
- `process.env`를 이 파일에서 읽지 마라(`new Anthropic()`이 알아서 읽는다).
- 기존 테스트를 깨뜨리지 마라
