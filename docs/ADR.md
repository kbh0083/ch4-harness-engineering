# Architecture Decision Records

## 철학
**MVP다. 오버엔지니어링 금지.** 작동하는 가장 단순한 구현을 고른다. 확장 가능성, 재사용성, "나중에 필요할 것 같은" 구조는 이유가 되지 않는다. 같은 일을 하는 두 방법이 있으면 파일과 코드 줄 수가 적은 쪽을 택한다.

### 하지 않는 것 (명시적 금지)
| 금지 | 대신 |
|------|------|
| 상태관리 라이브러리 (Redux, Zustand, Jotai 등) | `useState` |
| 데이터 패칭 라이브러리 (React Query, SWR) | `fetch` + `useState` |
| UI 컴포넌트 라이브러리 (shadcn, MUI 등) | Tailwind 클래스 직접 |
| `googleapis` SDK | `fetch`로 REST 호출 |
| 클래스·인터페이스·팩토리·DI 컨테이너·Repository 패턴 | export한 함수 + 기본값 있는 인자 주입 |
| 에러 클래스 계층 | `AppError(code, message)` 하나 |
| 환경변수 검증 라이브러리, 설정 모듈 | 라우트에서 `process.env.X` 확인 후 없으면 `AppError("MISSING_KEY")` |
| DB, 캐시, 로그, 재시도 로직 직접 구현 | 없음 (Anthropic SDK 기본 재시도만) |
| 스트리밍 응답, 서버 액션, 미들웨어 | 일반 Route Handler 2개 |
| E2E 테스트, 스냅샷 테스트 | 함수 단위 테스트 + 렌더 테스트 1~2개 |
| i18n 라이브러리(next-intl 등), 번역 파일 | 화면 문구는 한국어 고정. 지역·언어는 `types/index.ts` 상수 2개 |
| 키워드 자동 번역 | 사용자가 그 나라 언어로 직접 입력 (안내 한 줄) |

---

### ADR-001: Next.js 15 App Router + TypeScript strict + Tailwind
**결정**: Next.js App Router 단일 앱. 키가 필요한 호출은 Route Handler 2개(`/api/channel`, `/api/recommend`)에서만 한다.
**이유**: 별도 백엔드 없이 키를 서버에 숨기고, 화면 1개 + 엔드포인트 2개로 끝난다.
**트레이드오프**: 서버가 필요하다. 로컬 실행 전제라 문제 없다.

### ADR-002: 분석을 2단계(API 2개)로 나눈다
**결정**: ① `/api/channel`(YouTube, 수 초)과 ② `/api/recommend`(Claude, 수십 초)를 분리한다. ②는 ①의 결과를 요청 본문으로 받는다.
**이유**: 추천을 기다리는 동안 진단·트렌드를 먼저 보여 줄 수 있고, 추천만 다시 시도할 때 YouTube 쿼터를 쓰지 않는다. 서버에 상태를 둘 필요도 없다.
**트레이드오프**: 클라이언트가 요청 두 개를 순서대로 부른다(Dashboard 안의 함수 하나로 충분).

### ADR-003: YouTube Data API v3를 fetch로 직접 호출, API 키만
**결정**: `https://www.googleapis.com/youtube/v3/*`를 `fetch`로 호출한다. 엔드포인트는 `channels.list`(`id=` 또는 `forHandle=`), `playlistItems.list`(업로드 재생목록), `videos.list`(통계·태그), `search.list`.
**이유**: 엔드포인트 4개에 SDK는 과하다. 공개 데이터만 쓴다.
**트레이드오프**: 비공개 지표(시청 지속시간, CTR)는 못 쓴다. 분석 1회 ≈ 304 units(`search.list` 100 × 3 + 나머지 4) → 기본 쿼터로 하루 약 30회.

### ADR-004: 바이럴 기준 = 최근 30일 + 조회수/일, 쇼츠 포함
**결정**: 내 채널 상위 키워드 3개로 각각 `search.list`(`type=video`, `order=viewCount`, `publishedAfter=30일 전`, `regionCode`·`relevanceLanguage`=선택한 지역의 값(기본 KR/ko, ADR-009), `maxResults=10`)를 호출한다. 결과를 `videos.list`로 통계와 합치고, 중복을 제거하고 내 채널 영상을 뺀 뒤 `조회수 ÷ max(1, 경과일)` 내림차순으로 상위 15개를 쓴다. **쇼츠와 롱폼을 구분하지 않는다**(길이 조회·필터 없음).
**이유**: 가장 단순하고 설명하기 쉽다.
**트레이드오프**: 쇼츠가 상위를 차지할 수 있다. 추천 단계에서 Claude가 포맷(long/short)을 제안하는 것으로 보완한다.

### ADR-005: 내 영상 성과는 중앙값 대비 배수, 키워드는 빈도
**결정**: `ratio = 조회수 ÷ 최근 영상 조회수 중앙값`. `ratio ≥ 1.5`인 영상 중 상위 3개가 "잘 된 영상"이다. 키워드는 태그(가중치 2) + 제목 단어(가중치 1) 빈도로 뽑고, 2글자 이상, 숫자와 간단한 불용어를 빼고 상위 3개를 쓴다. 사용자가 화면에서 칩을 고쳐 재검색할 수 있다.
**이유**: 형태소 분석기 같은 의존성 없이 충분히 쓸 만하고, 틀리면 사용자가 1초 만에 고친다.
**트레이드오프**: 한국어 조사("코딩을", "코딩으로")가 분리되지 않는다. 받아들인다.

### ADR-006: 추천 생성은 Claude API (`claude-opus-5-5`) + 구조화 출력
**결정**: `@anthropic-ai/sdk`의 `messages.parse` + `zodOutputFormat`으로 `RecommendationResult` 형태의 JSON을 받는다(`max_tokens: 16000`, 비스트리밍). 거절 대비로 server-side fallback(`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`)을 켠다. 설치된 SDK의 `beta.messages.parse` 타입이 이를 지원하지 않으면 fallback 없이 `messages.parse`를 쓴다. `stop_reason === "refusal"`이거나 `parsed_output`이 null이면 `AppError("UPSTREAM_ERROR")`를 던진다. `referenceVideoIds`는 입력한 `viral` 목록에 있는 id만 남긴다. 인증은 `new Anthropic()` 기본 생성자(`ANTHROPIC_API_KEY` 또는 `ant auth login` 프로필)로 한다.
**이유**: 타입 안전한 결과를 파싱 코드 없이 바로 UI에 쓴다.
**트레이드오프**: 분석 1회당 수십 초와 소액의 비용이 든다.

### ADR-007: 저장소·캐시·인증 없음
**결정**: DB, 캐시, 로그인 없이 요청마다 새로 계산한다. 결과는 카드 복사 버튼으로만 가져간다.
**이유**: 1인 로컬 도구 MVP.
**트레이드오프**: 같은 분석을 반복하면 쿼터와 비용도 반복해서 든다.

### ADR-008: 테스트는 Vitest, 외부 API는 전부 모킹
**결정**: `npm test` = `vitest run`. 서비스는 가짜 fetch / 가짜 Anthropic client를 인자로 넣어 테스트하고, 라우트는 `vi.mock`으로 서비스를 대체한다. UI 테스트 파일만 jsdom 환경으로 돌린다.
**이유**: API 키 없이도 하네스에서 테스트가 통과해야 한다.
**트레이드오프**: 실제 API 응답 형식은 `npm run dev`로 직접 실행해야만 확인된다.

### ADR-009: 트렌드 지역·추천 언어 선택 (상수 2개 + 쿼리 파라미터)
**결정**: `types/index.ts`에 `MARKETS`(KR=한국/ko, US=미국/en, JP=일본/ja)와 `OUTPUT_LANGUAGES`(ko=한국어, en=English, ja=日本語) 상수를 둔다. 1단계는 `GET /api/channel?market=KR|US|JP`(없으면 KR)로 `search.list`의 `regionCode`·`relevanceLanguage`를 바꾸고, 결과 `ChannelAnalysis.market`에 기록한다. 2단계는 `POST /api/recommend?lang=ko|en|ja`(없으면 ko)로 Claude 프롬프트에 "모든 텍스트를 이 언어로, 트렌드는 이 지역 기준"을 넣는다. 허용 목록 밖의 값은 `BAD_REQUEST`. 화면 문구·에러 메시지·복사 마크다운의 라벨은 한국어 그대로다.
**이유**: 새 파일·라이브러리 없이 기존 2단계 구조(ADR-002)에 파라미터 하나씩만 더한다. 언어는 2단계에만 영향을 주므로 언어만 바꿀 때 YouTube 쿼터를 쓰지 않는다.
**트레이드오프**: 키워드는 번역하지 않는다. 한국어 키워드로 미국 지역을 검색하면 한국어 영상이 섞인다(`relevanceLanguage`는 힌트일 뿐). 화면에 "그 나라 언어로 키워드를 넣으세요" 안내로 보완한다.
