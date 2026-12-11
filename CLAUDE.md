# 프로젝트: yt-next (유튜브 넥스트 콘텐츠 추천기)

## 기술 스택
- Next.js 15 (App Router)
- TypeScript strict mode
- Tailwind CSS
- Vitest (테스트), zod (스키마), @anthropic-ai/sdk (Claude API)

## 아키텍처 규칙
- CRITICAL: MVP다. 오버엔지니어링 금지. `docs/ARCHITECTURE.md`의 파일 목록 밖에 파일·레이어·추상화를 만들지 말고, `docs/ADR.md`의 "하지 않는 것" 표에 있는 라이브러리·패턴을 쓰지 말 것.
- CRITICAL: 외부 API(YouTube, Claude) 호출은 `src/services/`에서만 하고, 그 호출은 `src/app/api/` 라우트 핸들러에서만 사용한다. 클라이언트 컴포넌트에서 외부 API를 직접 호출하지 말 것.
- CRITICAL: API 키는 서버에서 `process.env`로만 읽는다. `NEXT_PUBLIC_` 접두사를 붙이거나 응답 JSON·로그에 키를 넣지 말 것. `.env`는 커밋 금지(`.env.example`만 커밋).
- CRITICAL: 테스트에서 실제 네트워크를 호출하지 말 것. fetch / Anthropic client는 주입해서 모킹한다.
- 컴포넌트는 `src/components/`, 타입은 `src/types/`, 순수 함수는 `src/lib/`에 둔다.

## 개발 프로세스
- CRITICAL: 새 기능 구현 시 반드시 테스트를 먼저 작성하고, 테스트가 통과하는 구현을 작성할 것 (TDD)
- 커밋 메시지는 conventional commits 형식을 따를 것 (feat:, fix:, docs:, refactor:)

## 명령어
npm run dev      # 개발 서버
npm run build    # 프로덕션 빌드
npm run lint     # ESLint
npm run test     # 테스트 (vitest run)
