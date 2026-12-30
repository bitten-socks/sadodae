# 사도돼 (가제)

일본 여행자가 스크롤만으로 "지금 사기 좋은 술"을 찾는 웹 서비스.

> 이 브랜치(`travel`)는 여행자용 버전이다. 기준 문서: [docs/spec-travel.md](docs/spec-travel.md)

- 1차 버전 기준 문서: [docs/spec-v1.md](docs/spec-v1.md)
- 개발 순서와 진행 상황: 기준 문서 §9
- 인기 100종 목록: [docs/catalog-draft.md](docs/catalog-draft.md) (원본 데이터: `data/catalog.json`)

## 기술 스택

Next.js 16 (App Router) · TypeScript · Tailwind · Supabase Postgres · Drizzle ORM · Vercel

## 로컬 실행

```bash
npm install
cp .env.example .env.local   # DATABASE_URL에 Supabase 연결 문자열을 넣는다
npm run db:migrate           # 테이블 만들기
npm run db:seed              # 카탈로그 100종·출처 8곳 넣기 (여러 번 실행해도 같다)
npm run dev                  # http://localhost:3000
```

| 명령 | 하는 일 |
|---|---|
| `npm test` | 표기 정규화·매칭·카탈로그 데이터 검사 |
| `npm run typecheck` | 타입 검사 |
| `npm run lint` | 린트 |
| `npm run review:candidates` | 매대 사진에서 나온, 목록에 없는 술 확인·승인 |
| `npm run db:generate` | `src/db/schema.ts`를 바꾼 뒤 마이그레이션 SQL 만들기 |

## 폴더

| 경로 | 내용 |
|---|---|
| `data/catalog.json` | 카탈로그 100종 원본 (이름·용량·가격대·매칭 별칭) |
| `data/sources.json` | 가격 수집 출처 8곳 |
| `src/db/` | DB 스키마·접속 |
| `src/catalog/` | 출처마다 다른 제품 표기를 카탈로그 제품으로 묶는 매칭 로직 |
| `src/app/` | 화면 |
| `src/market/` | 매장 평균 시세, 판정, 인기 목록 |
| `scripts/seed.ts` | 시드 스크립트 |
| `drizzle/` | 마이그레이션 SQL |

## 알려진 문제

- **Vercel의 `DATABASE_URL`은 Transaction pooler 주소(`…pooler.supabase.com:6543`)여야 한다.** 직접 연결 주소(`db.<ref>.supabase.co:5432`)는 IPv6 전용이라 Vercel에서 접속 시간 초과가 난다. 환경변수를 바꾼 뒤에는 해당 브랜치 배포를 Redeploy해야 반영된다.
- **Windows 스마트 앱 컨트롤(앱 제어 정책)이 켜져 있으면** Next.js의 네이티브 컴파일러(`@next/swc-win32-x64-msvc`)가 차단되어 `npm run dev`와 `npm run build`가 실패한다. 테스트·타입 검사·린트는 된다. 이 경우 화면은 Vercel 미리보기에서 확인한다.
