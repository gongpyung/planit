<div align="center">
  <img src="./app/icon.svg" alt="Planit" width="64" height="64" />
  <h1>Planit</h1>
  <p>
    <strong>대화하듯 조사하고 한 화면에서 정리하는 멀티 트립 여행 플래너</strong>
  </p>
  <p>
    <a href="https://planit.kimjunho.kr"><strong>라이브 데모 바로가기</strong></a>
    &nbsp;·&nbsp;
    <a href="#-주요-기능">주요 기능</a>
    &nbsp;·&nbsp;
    <a href="#-화면-미리보기">화면 미리보기</a>
    &nbsp;·&nbsp;
    <a href="#-빠른-시작">빠른 시작</a>
    &nbsp;·&nbsp;
    <a href="#-기술-스택-및-개발-참고">배포 가이드</a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Next.js-15-222222?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
    <img src="https://img.shields.io/badge/React-19-222222?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-Strict-222222?style=flat-square&logo=typescript&logoColor=3178C6" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Supabase-Postgres-222222?style=flat-square&logo=supabase&logoColor=3ECF8E" alt="Supabase" />
    <img src="https://img.shields.io/badge/Gemini-AI%20Agent-ff385c?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini AI" />
  </p>
</div>

<p align="center">
  <a href="https://planit.kimjunho.kr">
    <img src="./docs/assets/hero-desktop.png" alt="Planit 데스크톱 메인 화면 — 멀티 트립 전환, 일자별 일정표, 스티키 Google Maps 패널" width="100%" />
  </a>
</p>

---

## ✨ 주요 기능

- **🗺️ 일정과 지도를 한 화면에**  
  상단 바에서 여러 여행(`삿포로`, `시드니` 등)을 바로 전환하고 일자별 점프 칩으로 원하는 날짜 일정으로 즉시 이동합니다. 장소를 선택하면 우측 지도 패널이 연동되어 숙소 기준 길찾기, 일자별 전체 동선(`도보` · `대중교통` · `자동차`), 깔끔한 인쇄 출력까지 한 번에 이어집니다.

- **✨ AI와 함께 조사하고 검토 후 1클릭 반영**  
  채팅창에 원하는 조건을 입력하면 AI가 **Google 웹 검색 → 네이버 블로그·카페 → Google Places** 순서로 실시간 조사해 영업시간과 평점까지 확인합니다. 조건이 모호할 때는 선택 칩으로 먼저 되묻고 제안된 일정 변경안(`+ 추가` · `~ 수정` · `- 삭제` · `↕ 이동`)은 `[일정에 적용하기]` 한 번으로 반영하며 최대 20단계까지 즉시 되돌릴 수 있습니다.

- **📱 현지에서 한 손으로 쓰는 모바일**  
  모바일 화면에서는 상단에 일자 바가 고정되고 일정을 탭하면 바로 아래에 인라인 지도와 길찾기 버튼이 펼쳐집니다. `44px` 이상의 넉넉한 터치 영역, 바텀시트 편집 모달, 방문 완료 체크로 여행 중에도 한 손으로 편하게 일정을 따라갈 수 있습니다.

- **🔒 안전한 편집 잠금 & 읽기 전용 공유**  
  기본 화면은 로그인 없이 누구나 일정을 열람할 수 있으며 패스코드로 잠금을 해제한 편집자만 일정 수정·복제·삭제·AI 채팅·기기 간 방문 동기화를 사용할 수 있습니다. 동행자에게는 편집·AI UI가 제외된 읽기 전용 공유 링크(`/share/[token]`)를 발급해 바로 전달할 수 있습니다.

---

## 📸 화면 미리보기

### AI 실시간 리서치 & 1클릭 일정 반영

<p align="center">
  <img src="./docs/assets/ai-hitl-desktop.png" alt="Planit 데스크톱 AI 어시스턴트 — 실시간 조사 타임라인, 접힌 출처 서랍, 1클릭 일정 변경 제안 카드" width="100%" />
</p>

<p align="center">
  <sub>실시간 조사 타임라인과 검증된 출처는 접힌 상태로 깔끔하게 정리되고 일정 변경안은 변경 내역을 확인한 뒤 <code>[일정에 적용하기]</code>로 즉시 반영할 수 있습니다.</sub>
</p>

### 현지에서 바로 쓰는 모바일 경험

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/assets/mobile-inline-map.png" alt="모바일 인라인 지도 및 길찾기 버튼" width="320" />
      <br />
      <sub><strong>인라인 지도 &amp; 길찾기</strong> — 장소를 탭하면 바로 아래에 지도와 숙소 출발·오늘 경로 버튼이 열립니다.</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/assets/mobile-ai-drawer.png" alt="모바일 AI 어시스턴트 드로어" width="320" />
      <br />
      <sub><strong>모바일 AI 드로어</strong> — 우측 하단 버튼으로 AI 어시스턴트를 열어 현지에서도 즉시 대안을 찾고 반영합니다.</sub>
    </td>
  </tr>
</table>

### 동행자에게 공유하는 읽기 전용 뷰

<p align="center">
  <img src="./docs/assets/share-readonly.png" alt="읽기 전용 공유 링크 화면" width="100%" />
</p>

<p align="center">
  <sub>공유 링크(<code>/share/[token]</code>)는 편집 도구와 AI 채팅을 노출하지 않으며 각 동행자의 브라우저에서 개별적으로 방문 완료 체크를 기록할 수 있습니다.</sub>
</p>

---

## 🚀 빠른 시작

### 사전 준비

- **Node.js** 22 LTS 이상
- **Supabase** 프로젝트
- **Google Gemini API Key**

### 1. 패키지 설치

```bash
npm install
```

### 2. Supabase 데이터베이스 초기화

Supabase SQL Editor에서 [`supabase/migrations/001_init.sql`](./supabase/migrations/001_init.sql)과 [`supabase/migrations/002_atomic_revisions.sql`](./supabase/migrations/002_atomic_revisions.sql)을 순서대로 실행해 테이블(`trips`, `trip_revisions`, `chat_messages`, `share_links`), 보안 정책, 원자적 저장·되돌리기 RPC 함수를 생성합니다.

### 3. 환경 변수 설정 (`.env.local`)

[`.env.example`](./.env.example)을 복사해 `.env.local`을 만들고 값을 입력합니다.

```bash
cp .env.example .env.local
```

**필수 환경 변수 (Required)**

| 변수명 | 설명 |
| --- | --- |
| `SUPABASE_URL` | Supabase 프로젝트 URL |
| `SUPABASE_SERVICE_ROLE_KEY` | 서버 API 라우트 전용 Supabase Service Role 키 |
| `APP_PASSCODE` | 편집 잠금 해제에 사용할 패스코드 |
| `SESSION_SECRET` | 편집 세션 쿠키 서명용 시크릿 문자열 |
| `GEMINI_API_KEY` | Google Gemini API 키 (AI 에이전트 동작에 필요) |

**선택 환경 변수 (Optional)**

| 변수명 | 설명 |
| --- | --- |
| `GEMINI_MODEL` | 테스트용 모델 재정의 (기본값 `gemini-4-hydrogen`, 테스트 예시 `gemini-3.5-flash-lite`) |
| `NAVER_CLIENT_ID` | 네이버 클라우드 플랫폼 Search API Client ID (한국어 블로그·카페 후기 조사) |
| `NAVER_CLIENT_SECRET` | 네이버 클라우드 플랫폼 Search API Client Secret |
| `GOOGLE_PLACES_API_KEY` | Google Places API (New) 키 (공식 영업시간·평점·좌표 검증) |

> Naver와 Google Places 키가 비어 있으면 해당 도구 대신 Google 웹 검색으로 조사합니다.

### 4. 개발 서버 실행

```bash
npm run dev
```

브라우저에서 `http://localhost:3000`에 처음 접속하면 데이터베이스가 비어 있을 때 기본 시드 여행 2건(`🇯🇵 삿포로`, `🇦🇺 시드니`)이 자동으로 등록됩니다.

---

## 🛠️ 기술 스택 및 개발 참고

| 영역 | 구성 |
| --- | --- |
| **Framework** | Next.js 15 (`App Router`), React 19, TypeScript (`strict`) |
| **Database** | Supabase Postgres (`@supabase/supabase-js`) |
| **AI Agent** | `@google/genai` (`gemini-4-hydrogen` 기본, SSE 스트리밍, Google Search / Naver / Places 연동) |
| **Styling** | 외부 CSS 프레임워크 없이 순수 CSS (`app/globals.css`, `app/styles/*.css`) · 기본 화이트 캔버스 테마 + 6종 레거시 테마 |
| **Testing** | Vitest (`vitest run`) |

<details>
<summary><strong>📦 개발 명령어</strong></summary>

| 명령어 | 설명 |
| --- | --- |
| `npm run dev` | Next.js 개발 서버 실행 |
| `npm test` | Vitest 단위·라우트 테스트 실행 (`vitest run`) |
| `npm run typecheck` | TypeScript 타입 검사 (`tsc --noEmit`) |
| `npm run build` | 프로덕션 빌드 (`next build`) |
| `npm start` | 빌드된 프로덕션 서버 실행 (`next start`) |

</details>

<details>
<summary><strong>☁️ Vercel 배포 가이드</strong></summary>

- **Runtime & Node 버전:** Next.js 15 App Router 표준 프리셋으로 배포하며 Node.js 22 LTS 환경을 권장합니다. `/api/chat`은 SSE 스트리밍 응답을 위해 `runtime = "nodejs"`, `maxDuration = 60`을 사용하므로 사용 중인 Vercel 플랜의 함수 최대 실행 시간을 확인하세요.
- **환경 변수:** [`.env.example`](./.env.example)의 모든 키를 Vercel Project Settings → Environment Variables에 등록하세요. 모든 비밀키는 서버 전용이며 `NEXT_PUBLIC_` 접두사를 사용하지 않습니다.
- **데이터베이스:** 배포 전 프로덕션 Supabase 프로젝트에 [`supabase/migrations/001_init.sql`](./supabase/migrations/001_init.sql)과 [`supabase/migrations/002_atomic_revisions.sql`](./supabase/migrations/002_atomic_revisions.sql)을 적용하면 첫 접속 시 기본 시드 여행 일정이 자동 생성되고 원자적 저장·되돌리기 RPC가 활성화됩니다.

</details>

<details>
<summary><strong>🎨 디자인 시스템 및 에이전트 작업 규칙</strong></summary>

- UI, 레이아웃, 색상 토큰, 반응형 브레이크포인트 및 인쇄 스타일의 기준은 [`DESIGN.md`](./DESIGN.md)를 따릅니다.
- 저장소 작업 및 검증 규칙은 [`AGENTS.md`](./AGENTS.md)에서 확인할 수 있습니다.

</details>
