# UI 디자인 가이드

## 디자인 원칙
1. 도구처럼 보여야 한다. 마케팅 페이지가 아니라 매일 쓰는 대시보드.
2. 숫자가 주인공이다. 조회수·조회수/일은 우측 정렬, `tabular-nums`, 천 단위 구분(예: 12.3만 / 1,234).
3. 한 화면, 위에서 아래로 읽는다: 입력 → 채널 요약 → 키워드 → 추천 → 바이럴 영상 표.

## AI 슬롭 안티패턴 — 하지 마라
| 금지 사항 | 이유 |
|-----------|------|
| backdrop-filter: blur() | glass morphism은 AI 템플릿의 가장 흔한 징후 |
| gradient-text (배경 그라데이션 텍스트) | AI가 만든 SaaS 랜딩의 1번 특징 |
| "Powered by AI" 배지 | 기능이 아니라 장식. 사용자에게 가치 없음 |
| box-shadow 글로우 애니메이션 | 네온 글로우 = AI 슬롭 |
| 보라/인디고 브랜드 색상 | "AI = 보라색" 클리셰 |
| 모든 카드에 동일한 rounded-2xl | 균일한 둥근 모서리는 템플릿 느낌 |
| 배경 gradient orb (blur-3xl 원형) | 모든 AI 랜딩 페이지에 있는 장식 |
| YouTube 로고·빨간 브랜드 컬러 | 공식 서비스처럼 보이면 안 된다 |

## 색상
### 배경
| 용도 | 값 |
|------|------|
| 페이지 | `bg-neutral-50` |
| 카드 | `bg-white` |
| 구분선 | `border-neutral-200` |

### 텍스트
| 용도 | 값 |
|------|------|
| 주 텍스트 | `text-neutral-900` |
| 본문 | `text-neutral-700` |
| 보조 | `text-neutral-500` |
| 비활성 | `text-neutral-400` |

### 데이터/시맨틱 색상
| 용도 | 값 |
|------|------|
| 포인트(버튼, 강조 수치) | `teal-700` (#0f766e) |
| 에러 | `red-600` (#dc2626) |
| 중립 칩 | `bg-neutral-100 text-neutral-700` |

## 컴포넌트
### 카드
```
rounded-md bg-white border border-neutral-200 p-5
```

### 버튼
```
Primary: rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50
Text:    text-sm text-neutral-500 hover:text-neutral-800
```

### 입력 필드
```
rounded-md bg-white border border-neutral-300 px-3 py-2 text-sm focus:outline-none focus:border-teal-700
```

### 키워드 칩
```
rounded bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700
```

## 레이아웃
- 전체 너비: `max-w-5xl mx-auto px-6 py-10`
- 정렬: 좌측 정렬 기본. 중앙 정렬 히어로 금지
- 간격: 카드 내부 `space-y-3`, 섹션 간 `space-y-8`, 추천 카드 그리드 `grid gap-4 md:grid-cols-2`

## 타이포그래피
| 용도 | 스타일 |
|------|--------|
| 페이지 제목 | `text-2xl font-semibold text-neutral-900` |
| 섹션 제목 | `text-sm font-medium text-neutral-500` |
| 카드 제목 | `text-base font-semibold text-neutral-900` |
| 본문 | `text-sm text-neutral-700 leading-relaxed` |
| 수치 | `tabular-nums text-right` |

## 애니메이션
- 로딩 중 버튼 텍스트 변경("분석 중…")과 `animate-pulse` 스켈레톤만 허용.
- 그 외 모든 애니메이션 금지.

## 아이콘
- 쓰지 않는다. 필요하면 SVG 인라인, strokeWidth 1.5, 배경 박스로 감싸지 않는다.
- 썸네일은 YouTube가 주는 `thumbnails.medium.url`을 `<img>`로 그대로 쓴다(Next `Image` 설정 불필요).
