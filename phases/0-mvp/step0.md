# Step 0: project-setup

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md`
- `/docs/ADR.md` (특히 "하지 않는 것" 표)
- `/.gitignore`, `/.env.example`, `/.claude/settings.json`

현재 저장소에는 문서(`docs/`), 하네스 스크립트(`scripts/`), `CLAUDE.md`, `.claude/`, `.env`, `.env.example`, `.gitignore`만 있고 앱 코드는 없다.

## 작업

이 저장소 루트에 Next.js 앱의 뼈대를 만든다. 기능 코드는 만들지 않는다.

1. **Next.js 15 + TypeScript strict + Tailwind + ESLint, `src/` 디렉토리, App Router, import alias `@/*` → `src/*`.**
   - 루트가 비어 있지 않아 `create-next-app`이 거부할 수 있다. 그때는 임시 디렉토리(예: 스크래치 폴더)에서 `npx create-next-app@15 <tmp> --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes`로 만든 뒤 필요한 파일만 루트로 옮기고, 임시 디렉토리는 지운다.
   - `tsconfig.json`의 `"strict": true`를 확인한다.
2. **의존성 추가**: `@anthropic-ai/sdk`, `zod` (dependencies). `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/dom`, `@vitejs/plugin-react` (devDependencies).
3. **`vitest.config.ts`**: 기본 환경 `node`, `@` → `src` alias, `@vitejs/plugin-react` 플러그인. UI 테스트 파일은 파일 상단의 `// @vitest-environment jsdom` 주석으로 jsdom을 쓴다.
4. **`package.json` scripts**는 정확히 다음과 같다:
   ```json
   "dev": "next dev", "build": "next build", "start": "next start", "lint": "next lint", "test": "vitest run"
   ```
5. **최소 화면**: `src/app/page.tsx`는 `<main>` 안에 제목 `yt-next` 하나만 렌더한다(create-next-app 기본 데모 내용, 이미지, 폰트 데모를 지운다). `src/app/layout.tsx`의 `<html lang="ko">`, metadata title은 `yt-next`. `public/`의 기본 svg들은 지운다.
6. **smoke 테스트**: `src/lib/smoke.test.ts`에 `expect(1 + 1).toBe(2)` 테스트 하나. (Step 1에서 지워도 된다.)
7. **`.gitignore` 병합**: 기존 항목(`node_modules/`, `.next/`, `out/`, `next-env.d.ts`, `tsconfig.tsbuildinfo`, phases output, `.env`, `.env*.local`)을 유지하고 create-next-app이 추가하는 항목만 합친다. `.env.example`은 무시되면 안 된다.
8. `README.md`는 만들지 않는다(create-next-app이 만들었다면 지운다).

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
git check-ignore -q .env && ! git check-ignore -q .env.example && echo "env ignore OK"
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - ARCHITECTURE.md 디렉토리 구조를 따르는가? (`src/app`, 아직 기능 파일 없음)
   - ADR 기술 스택을 벗어나지 않았는가? (상태관리/데이터패칭/UI 라이브러리 설치 금지)
   - CLAUDE.md CRITICAL 규칙을 위반하지 않았는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 해당 step을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary": "산출물 한 줄 요약"`
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message": "구체적 에러 내용"`
   - 사용자 개입 필요 (API 키, 외부 인증, 수동 설정 등) → `"status": "blocked"`, `"blocked_reason": "구체적 사유"` 후 즉시 중단

## 금지사항

- `CLAUDE.md`, `docs/`, `scripts/`, `.claude/`, `.env`, `.env.example`, `phases/`를 수정하거나 덮어쓰지 마라. 이유: 하네스와 가드레일 문서다.
- Turbopack 전용 설정, `next.config`의 실험적 옵션을 추가하지 마라. 이유: MVP, 기본값으로 충분하다.
- shadcn, React Query, Zustand, googleapis 등 ADR "하지 않는 것" 표의 라이브러리를 설치하지 마라. 이유: 오버엔지니어링 금지.
- 기능 코드(types, lib, services, api, components)를 만들지 마라. 이유: 다음 step의 범위다.
- 기존 테스트(`scripts/test_execute.py`)를 깨뜨리지 마라
