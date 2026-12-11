# Step 5: dashboard-ui

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/PRD.md` (유저 저니, 유저 플로우)
- `/docs/UI_GUIDE.md` (색상, 컴포넌트, 금지 패턴 — 전부 따를 것)
- `/docs/ARCHITECTURE.md` (상태 관리)
- `/src/types/index.ts`, `/src/lib/analysis.ts`의 `formatCount` (Step 1)
- `/src/app/api/channel/route.ts`, `/src/app/api/recommend/route.ts` (Step 4, 요청·응답 형태)
- `/src/app/page.tsx`, `/src/app/layout.tsx` (Step 0)

이전 step에서 만들어진 코드를 꼼꼼히 읽고, 설계 의도를 이해한 뒤 작업하라.

## 작업

화면 하나를 만든다. **렌더 테스트를 먼저 작성하고** 구현한다(TDD).

### 1. `src/components/Dashboard.tsx` (`'use client'`)
```ts
export default function Dashboard({ defaultChannel }: { defaultChannel: string }): JSX.Element;
```
- 상태: `channelState`(`idle | loading | done | error`, 데이터 `ChannelAnalysis`, 에러 `ApiErrorBody["error"]`)와 `recommendState`(같은 형태, 데이터 `RecommendationResult`)를 `useState`로 관리한다.
- 흐름 (PRD "유저 플로우"):
  1. 입력칸(초기값 `defaultChannel`) + "분석하기" 버튼. 진행 중에는 버튼을 비활성화하고 텍스트를 "분석 중…"으로 바꾼다.
  2. 클릭 → `GET /api/channel?channel=…` → 성공하면 진단과 뜨는 영상을 표시하고, **이어서 자동으로** `POST /api/recommend`(body = 받은 ChannelAnalysis)를 호출한다. 추천을 기다리는 동안 추천 칸에는 `animate-pulse` 스켈레톤 카드 3개를 보여준다.
  3. 키워드 칩: 칩마다 × 버튼(삭제), 작은 입력칸 + 추가(최대 3개). "이 키워드로 다시 검색" → `GET /api/channel?channel=…&keywords=a,b,c` 후 다시 추천.
  4. **영상 0개 채널 (실제 대상 채널이 이 경우다)**: `keywords`가 비면 키워드 칩 영역에 "업로드 영상이 없어 키워드를 자동으로 뽑지 못했습니다. 다룰 주제 키워드를 추가한 뒤 다시 검색하세요."를 보여주고 추가 입력칸에 포커스한다. 잘 된 영상 Top 3 영역은 "아직 업로드한 영상이 없습니다". `viral`이 비면 `/api/recommend`를 호출하지 않고 추천 칸에 "키워드로 뜨는 영상을 먼저 찾아야 추천을 만들 수 있습니다"를 보여준다.
  5. 에러는 위치별로 표시한다: channel 에러는 입력칸 아래(`code`가 `MISSING_KEY`면 `.env` 안내 문구 포함), recommend 에러는 추천 칸 안에 메시지 + "다시 시도" 버튼(`/api/recommend`만 재호출). 이미 표시된 진단·표는 지우지 않는다.
- 섹션 순서와 내용 (UI_GUIDE 레이아웃 그대로):
  1. 헤더: 제목 `yt-next` + 입력칸 + 버튼
  2. 내 채널 진단 카드: 썸네일, 채널명, 구독자·영상 수·중앙값 조회수(`formatCount`), 추천이 오면 `oneLiner`와 `strengths`
  3. 키워드 칩 + 잘 된 영상 Top 3(제목, `2.4배`, 가로 막대 width = ratio 비례)
  4. 다음 영상 추천 카드 3~5개(`md:grid-cols-2`): 제목안, hook, 포맷 배지(롱폼/쇼츠), 왜 지금, 내 채널과의 연결, 참고 영상 링크(`viral`에서 id로 찾아 제목 표시, `https://www.youtube.com/watch?v={id}`, 새 탭), **복사 버튼**(카드 내용을 마크다운 텍스트로 `navigator.clipboard.writeText`, 성공 시 "복사됨" 1.5초)
  5. 요즘 뜨는 영상 표: 썸네일 | 제목·채널 | 업로드일 | 조회수 | 조회수/일. 숫자는 `tabular-nums text-right`, `formatCount`. 행의 제목은 YouTube 링크(새 탭).
- 파일이 너무 길면(약 300줄 초과) 같은 폴더에 `RecommendationCards.tsx`, `ViralTable.tsx` 정도로만 나눈다. 최대 4파일.

### 2. `src/app/page.tsx`
Server Component. `<Dashboard defaultChannel={process.env.YOUTUBE_CHANNEL_ID ?? ""} />`만 렌더한다. 채널 ID는 비밀이 아니므로 prop으로 넘겨도 된다. **API 키는 절대 넘기지 않는다.**

### 3. 테스트 `src/components/Dashboard.test.tsx` (파일 상단 `// @vitest-environment jsdom`)
- `globalThis.fetch`를 `vi.fn`으로 대체한다(`/api/channel`, `/api/recommend` 응답 픽스처).
- 초기 렌더: 입력칸에 `defaultChannel`, "분석하기" 버튼.
- 클릭 후: 채널명과 뜨는 영상 제목이 보이고, 이어서 추천 제목이 보인다. fetch가 `/api/channel` → `/api/recommend` 순서로 호출된다.
- recommend가 502를 돌려주면: 진단은 남아 있고 "다시 시도" 버튼이 보인다.
- channel 응답이 `videos: [], keywords: [], viral: []`이면: 키워드 직접 입력 안내가 보이고 `/api/recommend`는 호출되지 않는다.

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
grep -rn "YOUTUBE_API_KEY\|ANTHROPIC_API_KEY" src/components src/app/page.tsx && exit 1 || echo "no keys in client OK"
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - ARCHITECTURE.md 디렉토리 구조를 따르는가? (`src/components/` 최대 4파일, `page.tsx` 수정)
   - ADR 기술 스택을 벗어나지 않았는가? (UI 라이브러리, React Query, 아이콘 라이브러리 금지)
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가? (컴포넌트는 `/api/*`만 호출)
   - UI_GUIDE "AI 슬롭 안티패턴" 표의 항목이 하나도 없는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"`
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- 컴포넌트에서 `googleapis.com`이나 Anthropic API를 직접 호출하지 마라. 이유: CLAUDE.md CRITICAL, 키가 브라우저로 나간다.
- `NEXT_PUBLIC_` 환경변수를 만들지 마라. 이유: 같은 이유.
- `next/image`, 아이콘·애니메이션·UI 라이브러리를 추가하지 마라. 썸네일은 `<img>`. 이유: UI_GUIDE, MVP.
- 다크모드, 라우팅, 결과 저장(localStorage 포함)을 추가하지 마라. 이유: PRD MVP 제외 사항.
- glass blur, 그라데이션 텍스트, 보라/인디고, YouTube 빨강·로고를 쓰지 마라. 이유: UI_GUIDE 금지 표.
- 기존 테스트를 깨뜨리지 마라
