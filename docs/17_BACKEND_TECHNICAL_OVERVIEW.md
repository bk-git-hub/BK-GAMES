# Backend Technical Overview

이 문서는 BK Games 백엔드 구현을 포트폴리오/면접 설명에 연결하기 위한 현재 기준 문서다.

현재 운영 라인업은 싱글플레이 경마 BK Derby 하나다. BK Derby는 Next.js route handler와 PostgreSQL만으로 돌아가며 상시 실행 game-server가 필요 없다. 공유 테이블에서 정해진 시간마다 출발하던 멀티플레이 버전(NestJS + Socket.IO)은 2026-12에 싱글플레이로 바꾸면서 제거했고, git 기록(`da6a4dc`까지)에 남아 있다. `docs/15_HORSE_RACING_BACKEND_SPEC.md`는 구현 전에 쓴 멀티플레이 설계 스펙이며, 실제 구현과 다른 부분은 코드와 이 문서가 우선한다. 이 문서는 상세 룰보다 다음 질문에 답하는 것을 목표로 한다.

```text
어떤 백엔드 구조를 선택했는가?
왜 그렇게 나누었는가?
포인트 변경, 결과 결정, 정산, 새로고침, 검증은 어떻게 안전하게 처리하는가?
이력서에 적을 수 있는 기술 성과는 실제 구현과 맞는가?
```

블랙잭과 바카라는 코드와 DB 테이블을 남긴 채 `CARD_GAMES_ENABLED` 스위치 뒤에서 기본값으로 꺼져 있다. 두 게임의 구현 설명은 `docs/archive/card-games/17_BACKEND_OVERVIEW_CARD_GAMES.md`로 옮겼고, 되살리는 절차는 `docs/archive/card-games/00_INDEX.md`에 있다.

---

## 1. 현재 백엔드 요약

BK Games는 무료 포인트 기반 게임 플랫폼이다.

핵심 구조는 다음과 같다.

```text
apps/web
  Next.js app, Better Auth session, web-facing API route, BK Derby route handler (/api/racing/solo)

apps/game-server
  NestJS + Socket.IO realtime game server (기본값으로 꺼진 카드 게임 전용, BK Derby는 사용하지 않는다)

packages/shared
  BK Derby HTTP contract와 replay timeline, card-game socket contract, deterministic racing simulation

packages/db
  PostgreSQL schema, Drizzle queries, wallet/ledger transaction helpers, 싱글플레이 race transaction, seed/smoke scripts

packages/game-engine
  pure deterministic game-domain logic (현재 운영 경로에서는 사용하지 않는다)
```

중요한 원칙:

- 클라이언트는 화면을 렌더링하고 명령을 보낸다.
- 서버가 베팅 가능 여부, 레이스 seed, 최종 결과, 정산을 결정한다. 브라우저는 서버가 준 seed로 같은 시뮬레이션을 재생할 뿐 결과를 정하지 않는다.
- 포인트 증감은 `packages/db`의 transaction helper를 통해서만 처리한다.
- 포인트 변경은 `wallets.balance`와 `point_ledgers`를 같은 DB transaction 안에서 갱신한다.
- 잔액과 티켓은 로그인한 본인에게만 응답으로 돌려준다. BK Derby는 아무것도 broadcast하지 않는다.

---

## 2. 기술 스택

| 영역 | 사용 기술 | 선택 이유 |
|---|---|---|
| Web | Next.js App Router, React, TypeScript | 인증 UI, 라우팅, 프론트 화면, web-facing API route, BK Derby route handler 처리 |
| Realtime server | NestJS, Socket.IO | 카드 게임용 long-running WebSocket 서버, namespace/room, gateway/service 구조 분리 (기본값으로 꺼짐) |
| DB | PostgreSQL | 지갑, 원장, 게임 결과, 히스토리처럼 정합성이 필요한 영속 데이터 저장 |
| ORM/query | Drizzle ORM | TypeScript schema와 SQL transaction helper를 코드 가까이에 유지 |
| Auth | Better Auth | PostgreSQL-backed session, Drizzle adapter, Next.js auth route 통합 |
| Game token | jose JWT | web session을 카드 게임 socket identity로 안전하게 bridge |
| Shared contract | TypeScript shared package | 프론트/서버 HTTP·socket payload type 불일치 감소 |
| Race simulation | `packages/shared/src/racing-simulation.ts` pure functions | 서버 정산과 브라우저 재생이 같은 seed에서 같은 레이스를 계산 |
| Test | Jest, Vitest, node:test, smoke scripts | game-server service/gateway, pure engine, shared simulation, DB client, DB transaction path 검증 |
| Local infra | Docker Compose PostgreSQL | 로컬 DB 개발/검증 환경 구성 |

Redis는 현재 MVP 필수 구성에 넣지 않았다. BK Derby는 상태를 process memory에 두지 않으므로 instance 수와 무관하다.

카드 게임 server의 도입 기준:

- game-server를 여러 인스턴스로 scale-out해야 할 때
- Socket.IO Redis adapter가 필요할 때
- table state/timer ownership을 단일 process memory에서 분리해야 할 때
- rate limit, presence, distributed lock 등 별도 shared runtime state가 필요할 때

---

## 3. 왜 BK Derby는 Next.js route handler만으로 도는가

처음 BK Derby는 모든 접속자가 하나의 공유 테이블에서 같은 레이스를 보는 멀티플레이 구조였다. 정해진 시간마다 출발하고 서버가 100ms마다 말 위치를 broadcast했기 때문에, 다음 책임을 지는 long-running NestJS + Socket.IO game-server가 필요했다.

- Socket.IO connection 유지와 room broadcast
- betting/prestart/race/result timer 관리
- reconnect snapshot 제공
- 서버 권위 상태 전환과 DB settlement handoff

싱글플레이로 바꾸면서 이 책임이 사라졌다. 플레이어가 출발을 누르면 HTTP 요청 한 번이 티켓 접수, seed 추첨, 정산을 한 DB transaction으로 끝내고 seed를 돌려준다. 레이스 진행 화면은 브라우저가 같은 deterministic simulation을 그 seed로 재생해서 그린다. 서버가 들고 있어야 할 timer, room, 연결 상태가 없으므로 request/response 모델인 serverless function으로 충분하다.

```text
Next.js (Vercel)
  browser session, auth route, frontend, BK Derby route handler (start, state, history)

PostgreSQL
  durable account/wallet/ledger/race records

NestJS game-server
  기본값으로 꺼진 카드 게임 전용 (CARD_GAMES_ENABLED=true일 때만)
```

면접 설명:

```text
처음에는 공유 테이블 실시간 경마라서 WebSocket 연결, 타이머, room broadcast를 유지하는 NestJS Socket.IO 서버를 따로 두었습니다. 싱글플레이로 바꾸면서 출발 요청 한 번에 서버가 결과를 정하고 정산까지 끝내며, 브라우저는 서버가 준 seed로 같은 deterministic simulation을 재생하도록 바꿨습니다. 그래서 지금은 상시 실행 서버 없이 Vercel serverless function과 PostgreSQL만으로 운영합니다.
```

---

## 4. 인증과 게임 서버 연결

Better Auth는 web app이 소유한다.

BK Derby route handler는 Better Auth session cookie를 server-side에서 직접 읽고, 티켓의 `userId`를 session에서만 가져온다. 브라우저가 보낸 `userId`는 쓰지 않으며 game token도 필요 없다.

카드 게임 socket을 켜면 게임 서버는 브라우저가 보낸 `userId`를 신뢰하지 않는다. 대신 다음 흐름을 사용한다.

```text
1. 사용자가 Better Auth session으로 로그인한다.
2. 브라우저가 Next.js route인 POST /api/game-token을 호출한다.
3. Next.js route가 server-side session을 확인한다.
4. user_profiles / wallets bootstrap을 보장한다.
5. short-lived game token을 발급한다.
6. Socket.IO client가 handshake.auth.token으로 game-server에 연결한다.
7. game-server가 issuer, audience, expiration, signature, user identity를 검증한다.
8. 이후 socket command는 verified socket user를 기준으로 처리한다.
```

이 구조의 장점:

- 로그인/session 관리는 web app에 모은다.
- game-server는 auth UI나 browser cookie 처리에 묶이지 않는다.
- socket payload의 `userId` 조작 위험을 줄인다.
- wallet/ledger transaction은 verified user identity를 기준으로 실행된다.

관련 문서:

- `AUTH_STRUCTURE.md`
- `docs/02_ARCHITECTURE.md`
- `docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md`

---

## 5. Wallet, Ledger, Transaction

BK Games에서 포인트는 현금성 재화가 아니라 무료 플레이 포인트다. 그래도 데이터 정합성은 실제 서비스처럼 엄격하게 다룬다.

핵심 모델:

```text
wallets.balance
  현재 잔액 캐시

point_ledgers
  append-only 포인트 변경 이력
```

포인트 변경 transaction의 기본 흐름:

```text
begin transaction
  기존 ledger를 userId + idempotencyKey로 먼저 확인
  wallet row를 select ... for update로 lock
  lock 이후 idempotency를 다시 확인
  wallet status와 잔액 조건 검증
  point_ledgers insert
  wallets.balance / version update
commit
```

왜 이렇게 하는가:

- 같은 command가 네트워크 재시도로 여러 번 들어와도 한 번만 반영하기 위해서
- 동시에 여러 포인트 차감 요청이 들어와도 wallet row lock으로 잔액 계산을 직렬화하기 위해서
- 정산/환불 재실행이 있어도 `idempotencyKey`와 ledger reference로 중복 지급을 막기 위해서

주의:

- 패배 결과에는 별도 `LOSE` ledger를 만들지 않는다. 포인트는 bet accepted 시 이미 차감되었기 때문이다.
- 적중 배당(`PAYOUT`)과 취소 환불(`CANCEL_REFUND`)처럼 실제 포인트가 증가하는 경우에만 credit ledger를 만든다.
- 다른 사용자의 wallet balance는 어떤 응답이나 public event에도 넣지 않는다.

면접 설명:

```text
포인트 변경은 PostgreSQL transaction 안에서 wallet row lock, idempotency key, ledger insert, balance update를 함께 처리했습니다. 이를 통해 중복 요청과 동시 요청에서도 잔액과 변경 이력이 어긋나지 않도록 설계했습니다.
```

관련 문서:

- `WALLET_TRANSACTIONS.md`
- `docs/05_DATABASE_SCHEMA.md`
- `docs/06_POINT_WALLET.md`
- `docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md`

---

## 6. API Contract와 Private Data

BK Derby의 HTTP contract는 `packages/shared/src/racing-solo.ts`에, 카드 게임 socket contract는 `packages/shared/src/socket-events.ts`에 모은다. BK Derby에는 socket namespace가 없다.

BK Derby 응답 규칙:

- `GET /api/racing/solo`의 lineup, 한도, bet type, timing은 누구에게나 같다.
- wallet balance, 다음 레이스 번호, 화면에 남은 레이스, 레이스·티켓 내역은 로그인한 본인 응답에만 담는다.
- 서버는 아무것도 broadcast하지 않는다.

카드 게임 socket을 켜면 public table room과 private user room을 나누는 규칙(`docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md`)이 그대로 적용된다. wallet balance, wallet delta, ledger id는 private user room/socket으로만 보낸다.

---

## 7. BK Derby 백엔드 구현 상태

상태:

```text
싱글플레이 경마 backend/API 구현됨 (Next.js route handler + PostgreSQL)
```

레이스 timing:

```text
출발 버튼 → 카운트다운 5초 → 레이스 (50초 안에 끝나는 seed만 사용) → 결과 표시 10초
replay tick interval: 100ms (브라우저)
```

주요 구현:

- 플레이어마다 private racing table (`racing_tables.owner_user_id`). 레이스 번호는 플레이어별로 세고, 한 플레이어의 출발이 다른 플레이어를 기다리지 않는다
- `POST /api/racing/solo/races`가 티켓 접수, seed 추첨, 정산을 한 DB transaction으로 처리 (`startSoloRacingRace`)
- 출발 요청의 `commandId`를 private table 단위로 unique하게 저장해(`racing_races.start_command_id`) 재시도하면 같은 레이스를 돌려주고, 같은 id에 다른 티켓을 보내면 거절
- 티켓을 모두 잠근 뒤에 `node:crypto`로 무작위 seed를 뽑는다. 50초 안에 끝나는 seed가 나올 때까지 최대 8번 뽑고, 끝내 없으면 레이스를 취소하고 전액 환불
- seed를 `racing_races.seed`와 `seed_locked_at`에 고정하고, final rank와 finishedAtMs를 DB에 저장
- 브라우저는 응답의 seed로 같은 deterministic simulation을 재생 (`buildRacingSimulationTimeline`)
- `finishedAt`은 마지막 말이 화면에서 결승선을 통과하는 시각이다. 그 전까지 레이스 내역 API는 그 레이스를 빼고, 브라우저는 배당과 티켓 결과를 보여주지 않는다. 레이스 도중 새로고침해도 결과가 미리 보이지 않고 재생이 이어진다
- 게스트와 빈 슬립으로 출발한 플레이어는 브라우저에서만 도는 연습 레이스를 한다 (포인트·DB 사용 없음)
- 레이스 내역 API, 본인 티켓 내역 API (로그인 필요)

현재 bet types:

```text
WIN
PLACE
QUINELLA
EXACTA
QUINELLA_PLACE
TRIO
TRIFECTA
```

정확한 설명:

```text
BK Derby는 플레이어가 출발을 누르면 서버가 티켓을 모두 잠근 뒤 무작위 seed를 뽑아 DB에 고정하고, 같은 transaction 안에서 deterministic simulation으로 최종 순위를 계산해 정산합니다. 브라우저는 응답으로 받은 seed로 같은 시뮬레이션을 재생해 레이스를 그리고, 배당은 화면에서 레이스가 끝난 뒤에 보여줍니다.
```

주의할 표현:

```text
"서버가 레이스를 실시간으로 중계한다"라고 말하면 현재 구현과 다르다. 서버는 출발 요청 한 번에 결과를 정하고, 진행 화면은 브라우저가 seed로 재생한다.
"모든 tick을 DB에 저장한다"도 현재 구현과 다르다. schema에는 racing_ticks 테이블이 있지만 쓰지 않는다. seed만 있으면 어느 tick이든 다시 계산할 수 있다.
```

추후 개선 후보:

- 출발 요청 body의 runtime schema validation
- web 단위 테스트 (브라우저 race model)

관련 문서/코드:

- `packages/db/src/racing-solo.ts`
- `packages/shared/src/racing-solo.ts`
- `packages/shared/src/racing-simulation.ts`
- `apps/web/src/lib/racing-solo.ts`
- `apps/web/src/app/api/racing/solo/`
- `docs/15_HORSE_RACING_BACKEND_SPEC.md` (구현 전 멀티플레이 설계)

---

## 8. API Surface

BK Derby (Next.js route handler):

| API | 목적 |
|---|---|
| `GET /api/racing/solo` | lineup, 한도, bet type, timing. 로그인했으면 wallet balance, 다음 레이스 번호, 화면에 남은 레이스 |
| `POST /api/racing/solo/races` | 레이스 출발: 티켓 접수, seed 추첨, 정산 (로그인 필요) |
| `GET /api/racing/solo/races` | 끝난 레이스 내역, 최신순 (로그인 필요) |
| `GET /api/racing/solo/bets` | 본인 티켓 내역 (로그인 필요) |

그 밖의 web app route:

| API | 목적 |
|---|---|
| `POST /api/game-token` | Better Auth session 기반 short-lived game token 발급 (카드 게임 socket용) |

game-server는 `GET /health`를 항상 제공하고, 카드 게임을 켰을 때만 `GET /blackjack/tables`와 두 socket namespace를 연다.

---

## 9. 검증 체계

정적 검증:

```text
corepack pnpm --filter web typecheck
corepack pnpm --filter game-server typecheck
corepack pnpm --filter @bk-games/db typecheck
corepack pnpm --filter @bk-games/shared typecheck
corepack pnpm --filter @bk-games/game-engine typecheck
```

단위 테스트:

```text
corepack pnpm --filter game-server test
corepack pnpm --filter @bk-games/game-engine test
corepack pnpm --filter @bk-games/db test
corepack pnpm --filter @bk-games/shared test
```

DB smoke:

```text
corepack pnpm --filter @bk-games/db smoke:wallet
corepack pnpm --filter @bk-games/db smoke:daily-reward
corepack pnpm --filter @bk-games/db smoke:racing-wallet
corepack pnpm --filter @bk-games/db smoke:racing-solo
```

주의:

- DB smoke는 PostgreSQL이 실행 중이어야 한다.
- dev server start/stop/restart는 수동 운영 규칙을 따른다.
- 단위 테스트에는 꺼져 있는 블랙잭/바카라 코드의 테스트도 포함된다. 되살릴 수 있는 상태를 유지하기 위한 것이며, 두 게임의 DB smoke는 스위치를 켠 환경에서만 돈다(`docs/archive/card-games/00_INDEX.md`).

---

## 10. 배포 관점

백엔드 배포에서 중요한 점:

- BK Derby는 Vercel serverless function과 PostgreSQL만 있으면 된다. 상시 실행 game-server가 필요 없다.
- function region을 DB 가까이에 둔다. 출발 요청 하나가 transaction 안에서 여러 query를 보내므로 왕복 지연이 그대로 쌓인다. Neon이 싱가포르(`ap-southeast-1`)라면 Vercel function region도 싱가포르(`sin1`)로 맞춘다.
- DB는 PostgreSQL/RDB가 맞다.
- 서버는 tick을 만들지도 저장하지도 않으므로, DB 부하는 출발과 내역 조회 요청만큼만 생긴다.
- Socket.IO game-server는 카드 게임을 켤 때만 필요하다.

저비용 demo 배포 조합:

```text
Frontend + BK Derby API: Vercel
DB: Neon / Supabase PostgreSQL
Card-game server: 카드 게임을 켤 때만 Railway / Render / Fly small always-on service
Redis: 초기 생략, 카드 게임 server scale-out 때 도입
```

면접 설명:

```text
처음에는 실시간 Socket.IO 서버가 long-running process여야 해서 프론트 배포와 분리했습니다. 경마를 싱글플레이로 바꾸면서 서버가 들고 있던 timer와 연결 상태가 없어졌고, 지금은 BK Derby를 Vercel serverless function과 serverless Postgres만으로 운영합니다. 무료 플랜 서버가 잠들었다 깨어나기를 기다릴 일도 없습니다.
```

---

## 11. 이력서 문구로 사용 가능한 기술 성과

아래 문구는 현재 구현 기준으로 사용 가능하다.

### 서비스 아키텍처 설계와 전환

```text
Next.js 웹 앱과 route handler, 공유 contract 패키지, DB 패키지를 모노레포로 구성하고, 공유 테이블 실시간 경마를 NestJS Socket.IO 서버에서 serverless route handler 기반 싱글플레이로 옮겨 상시 실행 서버 없이 운영
```

근거:

- `apps/web` (`/api/racing/solo` route handler)
- `packages/shared`
- `packages/db`
- `apps/game-server` (카드 게임용으로 남김)
- 멀티플레이 버전은 git 기록(`da6a4dc`까지)

### 서버 권위형 결과 결정

```text
클라이언트가 결과를 계산하지 않고, 서버가 티켓을 잠근 뒤에 seed를 뽑아 결과를 결정·정산하며, 브라우저는 같은 seed로 시뮬레이션을 재생만 하도록 구성해 결과 조작과 사전 노출을 막음
```

근거:

- `startSoloRacingRace` (티켓 잠금 → seed 추첨 → 정산이 한 transaction)
- 레이스 내역의 `finishedAt` 기준 필터
- 브라우저의 배당 표시 보류

### 사용자 활동 기록 안정성 확보

```text
사용자별 포인트 변경과 결과 반영 흐름을 PostgreSQL transaction, idempotency key, 변경 이력 테이블 기반으로 처리해 중복 요청과 동시성 문제에 대응
```

근거:

- `wallets`
- `point_ledgers`
- wallet row lock
- racing bet/settlement/cancel helpers
- 출발 요청 멱등성 (`racing_races.start_command_id`)

### 기능 확장 가능한 데이터 모델 구축

```text
여러 미니게임이 같은 계정, 지갑, 변경 이력 구조를 재사용하도록 DB schema와 shared contract를 구성하고, 기능별 상세 기록은 독립 테이블로 분리
```

근거:

- shared `point_ledgers`
- `racing_*` game-specific tables (싱글플레이도 같은 테이블을 private table로 재사용)
- shared HTTP/socket contracts

주의:

- 현재 운영 중인 게임은 BK Derby 하나다. "여러 게임을 운영 중"이라고 말하지 않는다.
- 같은 계정/지갑/원장 구조 위에 블랙잭과 바카라를 구현했던 근거는 `docs/archive/card-games/17_BACKEND_OVERVIEW_CARD_GAMES.md`에 있다. 두 게임은 지금 기본값으로 꺼져 있다.

### 검증 가능한 개발 흐름 구성

```text
TypeScript typecheck, Jest/Vitest/node:test 테스트, DB smoke script를 통해 결과 결정, 사용자 기록 처리, 주요 API 동작을 반복 검증할 수 있는 기반을 구성
```

근거:

- game-server Jest specs
- game-engine Vitest specs
- shared node:test (simulation, replay timeline)
- db smoke scripts (`smoke:racing-solo` 포함)

### deterministic simulation과 replay

```text
BK Derby는 티켓을 잠근 뒤 뽑은 seed를 DB에 고정하고, 서버 정산과 브라우저 재생이 같은 deterministic simulation을 쓰도록 구성해 화면의 레이스와 정산 결과를 항상 일치시킴
```

근거:

- `racing_races.seed`
- `buildRacingSimulationFinal` (서버 정산)
- `buildRacingSimulationTimeline` (브라우저 재생)
- shared simulation 테스트

주의:

- "모든 tick을 DB에 저장한다"는 현재 active implementation 기준으로는 사용하지 않는 것이 안전하다.

---

## 12. 현재 남은 백엔드 개선 후보

배포 전/후로 개선하면 좋은 항목:

- production 환경 변수 정리
- deployed health check / logging / error monitoring
- BK Derby 출발 요청 body의 runtime schema validation
- game-server graceful shutdown (카드 게임)
- CORS origin 운영값 정리 (카드 게임)
- Redis adapter 도입 여부 판단 (카드 게임)
- admin API 권한 강화와 audit log 확장
- DB backup/restore 운영 문서

---

## 13. 문서 기준

이 문서는 다음 문서를 요약/정리한다.

- `docs/02_ARCHITECTURE.md`
- `docs/04_SOCKET_EVENTS.md`
- `docs/05_DATABASE_SCHEMA.md`
- `docs/06_POINT_WALLET.md`
- `docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md`
- `docs/15_HORSE_RACING_BACKEND_SPEC.md`
- `AUTH_STRUCTURE.md`
- `WALLET_TRANSACTIONS.md`
- `ENGINEERING_LOG.md`

`docs/02`, `04`, `05`, `06`, `11`은 첫 테이블 게임(블랙잭)을 예시로 쓴 초기 설계 문서다. 서버 권위, 지갑/원장 멱등성, 환불 규칙은 그대로 유효하다. 경마의 설계 의도는 `docs/15_HORSE_RACING_BACKEND_SPEC.md`에 있지만, 이 문서는 구현 전에 쓴 멀티플레이 스펙이므로 실제 구현과 다른 부분은 코드와 이 문서가 우선한다.

스펙과 실제 구현이 다르게 보일 때는 실제 코드와 이 문서의 "BK Derby 백엔드 구현 상태"를 우선해서 포트폴리오 문구를 작성한다.

Boxing은 스펙만 존재하고 runtime/backend implementation이 없다. 배포되는 game-server module이나 DB transaction helper로 연결되어 있지 않다.
포트폴리오에서 "구현된 게임"으로 말하지 않고, "추후 확장 후보로 backend-facing specification을 작성했다" 정도로만 말한다.
관련 문서: `docs/16_BOXING_BACKEND_SPEC.md`
