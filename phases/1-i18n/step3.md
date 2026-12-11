# Step 3: ui-selectors

## 배경

yt-next는 이미 동작하는 MVP다(Phase 0-mvp 완료). 이번 Phase `1-i18n`은 **트렌드 검색 지역(한국·미국·일본)과 추천 결과 언어(한국어·English·日本語)를 고르는 기능**을 더한다(`docs/ADR.md` ADR-009). **화면 문구는 한국어 그대로다.**

- Step 0: `src/types/index.ts`에 `MARKETS`(KR/US/JP, 각 `label`), `Market`, `OUTPUT_LANGUAGES`(ko/en/ja → 표시 이름), `OutputLanguage`, `ChannelAnalysis.market` 추가.
- Step 1: 추천 서비스가 출력 언어·트렌드 지역을 프롬프트에 반영.
- Step 2: `GET /api/channel?market=KR|US|JP`, `POST /api/recommend?lang=ko|en|ja` (없으면 KR/ko, 그 외 400).

이 step은 **Dashboard에 드롭다운 2개를 붙이고 API에 값을 넘긴다.**

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/PRD.md` (유저 플로우 5번 "지역·언어 변경")
- `/docs/ARCHITECTURE.md` (데이터 흐름, 상태 관리)
- `/docs/ADR.md` (ADR-009)
- `/docs/UI_GUIDE.md`
- `/src/types/index.ts`
- `/src/components/Dashboard.tsx`, `/src/components/Dashboard.test.tsx`

기존 코드를 꼼꼼히 읽고, 설계 의도를 이해한 뒤 작업하라.

## 작업

**테스트를 먼저 작성하고** 구현한다(TDD). 수정 파일은 `src/components/Dashboard.tsx`와 그 테스트뿐이다.

### 1. 상태

`useState`로 `market: Market`(기본 `"KR"`), `lang: OutputLanguage`(기본 `"ko"`)를 추가한다.

### 2. 드롭다운 2개

채널 입력칸과 "분석하기" 버튼이 있는 form 안(입력칸과 버튼 사이)에 `<select>` 2개를 둔다.
- `aria-label="트렌드 지역"`: 옵션은 `MARKETS`를 순회해 `value=키`, 텍스트=`label` (한국/미국/일본).
- `aria-label="추천 언어"`: 옵션은 `OUTPUT_LANGUAGES`를 순회해 `value=키`, 텍스트=표시 이름 (한국어/English/日本語).
- 둘 다 `busy`일 때 `disabled`. 스타일은 기존 `input` 클래스 상수를 재사용한다.

### 3. API 호출에 값 전달

- `analyze()`: `/api/channel` 쿼리에 `market`을 항상 넣는다.
- `recommend(data, language)`: `/api/recommend?lang=${language}`로 호출한다. `analyze()`가 이어서 부를 때와 "다시 시도" 버튼은 현재 `lang`을 넘긴다.

### 4. 변경 시 동작 (PRD 유저 플로우)

- **트렌드 지역 변경**: 상태만 바꾼다. 자동으로 다시 분석하지 **않는다**(YouTube 쿼터 약 300 units를 쓰기 때문). 다음 "분석하기"나 "이 키워드로 다시 검색"부터 적용된다.
- **추천 언어 변경**: 상태를 바꾸고, 분석 결과가 있고(`analysis`) `viral.length > 0`이고 `busy`가 아니면 `recommend(analysis, 새 언어)`를 바로 호출한다(쿼터 없음). 새 값을 인자로 직접 넘긴다. 이유: `setLang` 직후에는 state가 아직 바뀌지 않았다.
- `market !== "KR"`이면 form 아래에 안내 한 줄을 보여준다: `"해외 트렌드는 그 나라 언어로 키워드를 넣어야 잘 나옵니다 (예: 미국 → 영어 키워드)."` (`MARKETS[market].label`과 언어 이름은 상수에서 가져와도 되고 고정 문구여도 된다.)
- "요즘 뜨는 영상" 섹션 제목에 결과의 지역을 표시한다: `요즘 뜨는 영상 · {MARKETS[analysis.market].label} (최근 30일, 조회수/일 순)`. 선택 중인 `market`이 아니라 **결과의 `analysis.market`**을 쓴다(아직 재분석하지 않았을 수 있으므로). `analysis.market`이 없거나 잘못된 값이면 "한국"으로 표시한다.

### 5. 테스트 (`src/components/Dashboard.test.tsx`, jsdom, 기존처럼 `fetch`를 `vi.fn`으로 모킹)

- 기본값으로 분석하면 `/api/channel` URL에 `market=KR`, `/api/recommend` URL에 `lang=ko`가 들어간다.
- "트렌드 지역"을 US로 바꾼 뒤 분석하면 `market=US`. 바꾸기만 해서는 fetch가 호출되지 않는다.
- US를 고르면 안내 문구가 보이고, KR이면 보이지 않는다.
- 분석이 끝난 뒤 "추천 언어"를 English로 바꾸면 `/api/channel`은 다시 호출되지 않고 `/api/recommend?lang=en`만 한 번 더 호출된다.

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - ARCHITECTURE.md 디렉토리 구조를 따르는가? (새 컴포넌트 파일 없음)
   - ADR 기술 스택을 벗어나지 않았는가?
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가? (클라이언트는 `/api/*`만 호출)
3. 결과에 따라 `phases/1-i18n/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"`
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- 화면 문구(버튼, 제목, 에러 메시지)를 선택 언어로 번역하지 마라. 이유: PRD "MVP 제외 사항" — 화면은 한국어 고정이다. `RecommendationCards.tsx`의 라벨(롱폼/쇼츠, 복사 마크다운 라벨)도 그대로 둔다.
- 선택값을 `localStorage`, URL 쿼리, 쿠키에 저장하지 마라. 이유: ADR-007 저장소 없음.
- 지역 변경 시 자동으로 재분석하지 마라. 이유: YouTube 쿼터.
- 드롭다운을 별도 컴포넌트 파일로 분리하지 마라. 이유: ARCHITECTURE.md 컴포넌트 최대 4파일, 지금 `select` 2개는 Dashboard 안에서 충분하다.
- 키워드를 자동 번역하지 마라. 이유: ADR-009.
- 기존 테스트를 깨뜨리지 마라
