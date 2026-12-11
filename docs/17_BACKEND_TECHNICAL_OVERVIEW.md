# Backend Technical Overview

이 문서는 BK Games 백엔드 구현을 포트폴리오/면접 설명에 연결하기 위한 현재 기준 문서다.

현재 운영 라인업은 싱글플레이 경마 BK Derby, 지하 격투 리그 BK Underground, BMX 레이스 BK BMX, 스노보드 평행대회전 BK Slalom, 블랙잭, 바카라다. 여섯 게임 모두 가입 없이 기기(브라우저) 안에서 베팅부터 정산까지 처리하고, 기기 지갑 하나를 함께 쓰며, 포인트와 기록을 브라우저 저장소에 둔다. 설치형 PWA라서 한 번 연 뒤에는 오프라인에서도 돈다. 서버는 앱 파일을 내려줄 뿐이다. 2026-12-07부터 블랙잭과 바카라는 플레이어에게서 숨겨 두어서 로비에는 BK Derby, BK Underground, BK BMX, BK Slalom만 보인다(7절).

BK Derby는 세 단계를 거쳤다. 공유 테이블에서 정해진 시간마다 출발하던 멀티플레이 버전(NestJS + Socket.IO)은 git 기록(`da6a4dc`까지)에 있다. 그다음의 서버 권위 싱글플레이 버전(Next.js route handler + PostgreSQL, 출발 요청 한 번에 정산)은 휴면 상태로 코드에 남아 있고 지금도 빌드·테스트된다. 이 문서의 서버 쪽 설명(인증, 지갑, route handler)은 그 휴면 경로와 카드 게임 서버 버전에 해당한다. `docs/15_HORSE_RACING_BACKEND_SPEC.md`는 구현 전에 쓴 멀티플레이 설계 스펙이며, 실제 구현과 다른 부분은 코드와 이 문서가 우선한다. 이 문서는 상세 룰보다 다음 질문에 답하는 것을 목표로 한다.

```text
어떤 백엔드 구조를 선택했는가?
왜 그렇게 나누었는가?
포인트 변경, 결과 결정, 정산, 새로고침, 검증은 어떻게 안전하게 처리하는가?
이력서에 적을 수 있는 기술 성과는 실제 구현과 맞는가?
```

블랙잭과 바카라의 서버 버전(NestJS game-server, 서버 정산, DB 테이블)은 코드를 남긴 채 `CARD_GAMES_ENABLED` 스위치 뒤에서 기본값으로 꺼져 있다. 2026-12부터 두 게임은 같은 규칙과 테이블 화면으로 기기 안에서 돈다(3절, 7절). 서버 버전의 구현 설명은 `docs/archive/card-games/17_BACKEND_OVERVIEW_CARD_GAMES.md`로 옮겼고, 되살리는 절차는 `docs/archive/card-games/00_INDEX.md`에 있다.

---

## 1. 현재 백엔드 요약

BK Games는 무료 포인트 기반 게임 플랫폼이다.

핵심 구조는 다음과 같다.

```text
apps/web
  Next.js app: 로비, BK Derby·BK Underground·BK BMX·BK Slalom 화면, 블랙잭/바카라 테이블, 여섯 게임이 함께 쓰는 기기 내 저장소(src/lib/device-store.ts),
  PWA(manifest, public/sw.js)
  휴면: Better Auth session/화면, BK Derby route handler(/api/racing/solo), game token route, 블랙잭 admin API

apps/game-server
  NestJS + Socket.IO realtime game server (기본값으로 꺼진 카드 게임 서버 버전 전용, 운영 중인 게임은 사용하지 않는다)

packages/shared
  기기 내 엔진(BK Derby racing-local.ts, BK Underground underground-local.ts, BK BMX bmx-local.ts, BK Slalom slalom-local.ts, blackjack-local.ts, baccarat-local.ts)과 공용 기기 지갑(device-local.ts),
  BK Derby 티켓 규칙(racing-tickets.ts), 말 40마리와 출전표·배당(racing-stable.ts, racing-card.ts),
  말들의 전적과 관중의 확률(racing-form.ts), 유료 픽스터(racing-tipsters.ts),
  결과 추첨과 replay timeline(racing-card-simulation.ts, 휴면 서버는 racing-simulation.ts),
  BK Derby HTTP contract, card-game socket contract (기기 내 카드 테이블도 같은 모양을 쓴다)

packages/db
  PostgreSQL schema, Drizzle queries, wallet/ledger transaction helpers, 휴면 서버 race transaction, seed/smoke scripts

packages/game-engine
  pure deterministic game-domain logic (블랙잭/바카라 규칙은 기기 내 카드 테이블이, BK Underground의 선수·경기 시뮬레이션·리그·배당은 underground-local.ts가,
  BK BMX의 트랙·라이더·레이스 시뮬레이션·배당·재생 계획은 bmx-local.ts가, BK Slalom의 코스·레이스 시뮬레이션·배당·재생 계획은 slalom-local.ts가 쓴다)
```

중요한 원칙:

- BK Derby는 기기 내 엔진이 베팅 가능 여부, 출전표 배당, 픽스터의 픽, 레이스 seed, 최종 결과, 정산을 결정한다. 화면은 같은 seed와 저장된 결승 시각으로 같은 레이스를 재생한다. 지갑은 브라우저 저장소에만 있고 어디로도 보내지 않는다.
- 블랙잭과 바카라도 기기 내 엔진이 셔플, 딜링, 베팅 검증, 정산을 결정한다. 서버 타이머가 하던 단계는 그 단계를 시작한 명령 안에서 끝내고, 화면은 서버가 보내던 갱신을 같은 속도로 재생한다.
- BK Underground도 기기 내 엔진이 슬립 검증, seed, 다섯 경기 결과, 전적과 배당, 정산을 결정한다. 화면은 같은 seed로 각 경기를 재생하고, HP 같은 숨은 상태는 엔진 밖으로 나가지 않는다.
- BK BMX도 기기 내 엔진이 베팅 검증, seed(베팅 확정 뒤), 레이스 결과, 정산을 결정한다. 배당은 연습 레이스 400번으로 미리 센 고정 배당이고, 화면은 같은 seed로 레이스를 재생하며 마지막 라이더가 들어올 때까지 결과를 숨긴다.
- BK Slalom도 같은 구조다. 배당은 양쪽 모두 ×1.97 고정이고, 레드가 이길 확률 50%는 튜닝이 아니라 seed의 마지막 글자로 두 선수의 코스를 정하는 코스 추첨으로 보장한다. 레이스 시뮬레이션은 그 글자를 읽지 않는다. 화면은 이긴 선수가 결승선을 넘을 때까지 결과를 숨긴다.
- 여섯 게임 모두 무료 포인트 솔로 게임이라 플레이어가 자기 포인트를 고쳐도 지킬 대상이 없다. 그래서 서버 권위 원칙의 예외로 둔다(`AGENTS.md`). 대신 멱등성, 전부-아니면-전무 처리, 정수 배당 계산은 기기 안에서도 지킨다.
- 서버 경로(휴면 서버 경마, 휴면 카드 게임 서버)는 기존 원칙을 그대로 따른다. 포인트 증감은 `packages/db`의 transaction helper로만 처리하고, `wallets.balance`와 `point_ledgers`를 같은 DB transaction 안에서 갱신하며, 잔액은 본인에게만 돌려준다.

---

## 2. 기술 스택

| 영역 | 사용 기술 | 선택 이유 |
|---|---|---|
| Web | Next.js App Router, React, TypeScript | 정적 페이지로 로비, BK Derby 화면, 카드 테이블 제공, 휴면 인증 UI와 route handler |
| 기기 내 저장 | `localStorage`, Web Locks | 여섯 게임의 공용 지갑과 기록을 문서 하나에 저장, 탭 사이 이중 지출 방지 |
| PWA | Web App Manifest, service worker(`apps/web/public/sw.js`) | 홈 화면 설치와 오프라인 플레이 |
| Realtime server | NestJS, Socket.IO | 카드 게임 서버 버전용 long-running WebSocket 서버, namespace/room, gateway/service 구조 분리 (기본값으로 꺼짐) |
| DB | PostgreSQL | 서버 지갑, 원장, 게임 결과, 히스토리 저장 (휴면 서버 기능: 서버 경마, 카드 게임 서버 버전) |
| ORM/query | Drizzle ORM | TypeScript schema와 SQL transaction helper를 코드 가까이에 유지 |
| Auth | Better Auth | PostgreSQL-backed session, Drizzle adapter, Next.js auth route 통합 (휴면: 지금은 가입 없음) |
| Game token | jose JWT | web session을 카드 게임 socket identity로 안전하게 bridge (휴면) |
| Shared contract | TypeScript shared package | 프론트/서버 HTTP·socket payload type 불일치 감소 |
| Race model | `packages/shared/src/racing-card.ts`, `racing-form.ts`, `racing-card-simulation.ts` pure functions | 숨긴 능력치로 결과 확률을, 말들의 전적으로 배당을 정하고, 정산과 화면 재생이 같은 seed에서 같은 레이스를 계산 (휴면 서버는 `racing-simulation.ts`) |
| Card rules | `packages/game-engine` 블랙잭/바카라 pure functions | 서버 버전과 기기 내 테이블이 같은 규칙으로 딜링·정산 |
| Test | Jest, Vitest, node:test, smoke scripts | game-server service/gateway, pure engine, shared simulation, DB client, DB transaction path 검증 |
| Local infra | Docker Compose PostgreSQL | 로컬 DB 개발/검증 환경 구성 |

Redis는 현재 MVP 필수 구성에 넣지 않았다. 운영 중인 여섯 게임은 서버 상태가 아예 없다.

카드 게임 서버 버전을 되살릴 때의 Redis 도입 기준:

- game-server를 여러 인스턴스로 scale-out해야 할 때
- Socket.IO Redis adapter가 필요할 때
- table state/timer ownership을 단일 process memory에서 분리해야 할 때
- rate limit, presence, distributed lock 등 별도 shared runtime state가 필요할 때

---

## 3. 왜 게임이 서버 없이 기기 안에서 도는가

처음 BK Derby는 모든 접속자가 하나의 공유 테이블에서 같은 레이스를 보는 멀티플레이 구조였다. 정해진 시간마다 출발하고 서버가 100ms마다 말 위치를 broadcast했기 때문에, 다음 책임을 지는 long-running NestJS + Socket.IO game-server가 필요했다.

- Socket.IO connection 유지와 room broadcast
- betting/prestart/race/result timer 관리
- reconnect snapshot 제공
- 서버 권위 상태 전환과 DB settlement handoff

싱글플레이로 바꾸면서 이 책임이 사라졌다. 플레이어가 출발을 누르면 HTTP 요청 한 번이 티켓 접수, seed 추첨, 정산을 한 DB transaction으로 끝내고 seed를 돌려주었다. 서버가 들고 있어야 할 timer, room, 연결 상태가 없으므로 serverless function으로 충분했다.

그다음 목표가 "가입 없이 PWA로 설치해 매일 무료 포인트로 혼자 가볍게 즐기는 게임"으로 정해졌다. 공유하는 상태가 없고 포인트에 가치가 없으니 서버가 결과를 지켜야 할 이유도 사라졌다. 그래서 출발과 정산을 기기로 옮겼다. 엔진(`packages/shared/src/racing-local.ts`)은 HTTP API와 같은 검사 순서·에러 코드·응답 타입을 쓰므로 BK Derby 화면은 거의 바뀌지 않았다.

같은 달 블랙잭과 바카라도 기기로 옮겼다. 두 게임은 여러 플레이어가 한 테이블에 앉는 실시간 구조라서 서버가 베팅 타이머, 플레이어 차례, 딜러 차례, 카드 공개 속도를 쥐고 있었다. 혼자 앉는 테이블에는 기다릴 다른 플레이어도, 방송할 상대도 없다. 그래서 서버 타이머가 하던 단계(블랙잭 딜링과 딜러 차례, 바카라 라운드 전체)를 그 단계를 시작한 명령 안에서 끝내 저장하고, 명령은 서버가 보냈을 갱신(table snapshot, table event, wallet update)을 시각과 함께 돌려준다. 화면은 그 갱신을 서버와 같은 속도(블랙잭 카드 650ms, 딜러 750ms, 바카라 카드 공개 1.5초)로 재생한다. 엔진(`packages/shared/src/blackjack-local.ts`, `baccarat-local.ts`)은 `packages/game-engine`의 규칙을 그대로 쓰고 socket contract 모양으로 답하므로, 테이블 화면은 소켓 대신 훅만 바꿨다.

```text
정적 호스팅 (Vercel)
  로비, BK Derby와 두 카드 테이블 페이지, 스크립트, 그림/음악/카드 파일만 내려준다

브라우저 (기기)
  기기 내 엔진이 검증, seed 추첨과 셔플, 정산을 하고 localStorage 문서 하나에 기록한다
  service worker가 앱을 캐시해 오프라인에서도 연다

휴면 (코드에 남아 있음)
  Better Auth, PostgreSQL 지갑/원장, /api/racing/solo route handler
  NestJS game-server: 기본값으로 꺼진 카드 게임 서버 버전 전용 (CARD_GAMES_ENABLED=true일 때만)
```

대가:

- 포인트가 그 브라우저 저장소에 묶인다. 사이트 데이터를 지우거나 기기를 바꾸면 0부터 시작한다.
- 플레이어가 저장소를 고쳐 자기 포인트를 바꿀 수 있다. 무료이고 가치가 없으며 기기 밖으로 나가지 않으므로 허용한다.
- 카드 테이블에 저장된 상태는 늘 라운드의 끝이나 플레이어 결정 대기다. 그래서 재생 도중 새로고침하면 남은 애니메이션 없이 끝난 테이블을 보여준다.

면접 설명:

```text
처음에는 공유 테이블 실시간 경마라서 WebSocket 연결, 타이머, room broadcast를 유지하는 NestJS Socket.IO 서버를 따로 두었습니다. 싱글플레이로 바꾸면서 출발 요청 한 번에 서버가 결과를 정하고 정산까지 끝내도록 serverless route handler로 옮겼고, 마지막으로 가입 없이 혼자 즐기는 무료 포인트 게임이라는 목표에 맞춰 같은 규칙을 기기 내 엔진으로 옮겼습니다. 지킬 대상이 없는 곳에서는 서버 권위를 내려놓고, 멱등성과 전부-아니면-전무 출발 같은 정합성 규칙은 기기 안에서 그대로 지켰습니다. 블랙잭과 바카라도 같은 방식으로 옮기면서, 서버 타이머가 하던 단계를 명령 안에서 끝내고 서버가 보내던 갱신을 같은 속도로 재생해 테이블 화면과 진행감을 그대로 유지했습니다. 지금은 계정, DB, 네트워크 없이 설치형 PWA로 오프라인에서도 돕니다.
```

---

## 4. 인증과 게임 서버 연결

Better Auth는 web app이 소유한다. 지금은 휴면 상태다. 운영 중인 여섯 게임에는 계정이 없고, `/auth`는 `/`로 리다이렉트한다. Better Auth는 처음 쓸 때 만들어지므로 `BETTER_AUTH_SECRET` 없이도 앱이 빌드되고 돈다. session 읽기는 `apps/web/src/lib/auth.ts`의 `getRequestSession()`으로 모았다(request header를 먼저 읽어서 빌드 중에 Better Auth를 만들지 않는다).

휴면 서버 BK Derby route handler는 Better Auth session cookie를 server-side에서 직접 읽고, 티켓의 `userId`를 session에서만 가져온다. 브라우저가 보낸 `userId`는 쓰지 않으며 game token도 필요 없다.

카드 게임 서버 버전의 socket을 켜면 게임 서버는 브라우저가 보낸 `userId`를 신뢰하지 않는다. 대신 다음 흐름을 사용한다.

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

### 기기 내 지갑 (여섯 게임 공용)

여섯 게임의 지갑은 브라우저 `localStorage` 문서 하나(`bk-games:device:v1`)에 있고, BK Derby의 레이스 기록, 말들의 전적, 다음 레이스에 산 픽, BK Underground의 리그와 밤 기록, BK BMX와 BK Slalom의 레이스 기록, 블랙잭/바카라 테이블도 같은 문서에 있다. 위 서버 규칙을 기기 안의 형태로 옮겼다.

```text
Web Lock(bk-games:device) 획득
  저장된 문서를 다시 읽는다
  순수 함수가 다음 문서를 계산한다 (검증 → 차감 → seed 또는 셔플 → 정산)
  새 문서를 한 번에 쓴다
Web Lock 해제
```

- 탭 두 개가 같은 포인트를 두 번 쓰지 못한다. 베팅과 그 포인트가 따로 저장되는 일이 없다.
- 출발은 `commandId`로 멱등하다. 재시도하면 같은 레이스를 돌려주고, 같은 id에 다른 티켓이면 `IDEMPOTENCY_CONFLICT`로 거절한다. 픽 구매도 `commandId`로 멱등하고, 한 레이스에서 같은 픽스터의 값은 한 번만 받는다. 카드 테이블은 최근 명령 id 32개를 기억해 재시도를 무시한다.
- 거절된 슬립과 거절된 베팅은 상태를 바꾸지 않는다. 출발과 테이블 명령은 전부 반영되거나 전혀 반영되지 않는다.
- ledger 대신 각 레이스 기록이 티켓, 스테이크, 배당을 담는다. 최근 50개 레이스와 바카라 최근 72라운드만 남긴다.
- 일일 보상은 한국 시간 하루에 1,000P 한 번이고 여섯 게임이 함께 쓴다.
- 쿠폰 코드는 쓸 때마다 포인트를 더한다(무제한 리필, BK99 = 10,000P). 없는 코드는 아무것도 바꾸지 않는다. 다른 기기나 브라우저는 이 문서를 볼 수 없어서, 한 번만 쓰는 코드는 서버가 있어야 만들 수 있다. 기기당 한 번만 주던 첫 버전이 남긴 `redeemedCoupons` 목록은 문서를 읽을 때 버린다.
- 예전 BK Derby 문서(`bk-games:bk-derby:v1`)는 처음 읽을 때 포인트, 보상 날짜, 레이스를 그대로 옮기고, 첫 쓰기에서 지운다.

자세한 내용은 `WALLET_TRANSACTIONS.md`의 "On-Device Wallet"에 있다.

관련 문서:

- `WALLET_TRANSACTIONS.md`
- `docs/05_DATABASE_SCHEMA.md`
- `docs/06_POINT_WALLET.md`
- `docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md`

---

## 6. API Contract와 Private Data

BK Derby의 HTTP contract는 `packages/shared/src/racing-solo.ts`에, 카드 게임 socket contract는 `packages/shared/src/socket-events.ts`에 모은다. BK Derby에는 socket namespace가 없다. 기기 내 엔진도 HTTP contract와 같은 응답 타입과 에러 코드를 돌려주므로, 화면은 두 경로를 같은 코드로 그린다. 기기 내 카드 테이블도 socket contract의 table snapshot, table event, wallet update 모양과 에러 코드를 그대로 돌려주므로, 테이블 화면은 서버 시절 코드로 그린다.

휴면 서버 BK Derby의 응답 규칙:

- `GET /api/racing/solo`의 lineup, 한도, bet type, timing은 누구에게나 같다.
- wallet balance, 다음 레이스 번호, 화면에 남은 레이스, 레이스·티켓 내역은 로그인한 본인 응답에만 담는다.
- 서버는 아무것도 broadcast하지 않는다.

카드 게임 서버 버전의 socket을 켜면 public table room과 private user room을 나누는 규칙(`docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md`)이 그대로 적용된다. wallet balance, wallet delta, ledger id는 private user room/socket으로만 보낸다.

---

## 7. 게임 구현 상태

상태:

```text
가입 없는 싱글플레이 경마, BK Underground, BK BMX, BK Slalom, 블랙잭/바카라, 기기 내 엔진 + 설치형 오프라인 PWA로 운영
블랙잭/바카라는 2026-12-07부터 숨김: 로비에 없고 /blackjack, /baccarat은 로비로 리다이렉트
서버 권위 싱글플레이 경마 backend/API(Next.js route handler + PostgreSQL)는 휴면 상태로 유지
카드 게임 서버 버전(NestJS game-server + PostgreSQL)도 휴면 상태로 유지
```

레이스 timing:

```text
출발 버튼 → 카운트다운 10초 (빠른 출발 3초) → 레이스 (거리에 따라 약 35~45초) → 결과 표시 10초
replay tick interval: 100ms (브라우저)
```

주요 구현 (기기 내 엔진):

- 레이스마다 출전표가 있다. 말 40마리(`racing-stable.ts`: 스피드·지구력·순발력·안정성과 주행 습성) 중 6마리, 거리, 그날 컨디션을 레이스 번호로 정하고, 거리·페이스·컨디션과 폼(30경주마다 새 수준을 향해 천천히 오르내리며 능력치 ±4점 안)을 반영한 능력치로 실제 우승 확률을 정한다(`racing-card.ts`). 레이스 번호가 같으면 출전표도 같다. 말은 6경주 블록 단위로 배정되어 두 레이스 연속으로 나오지 않으므로, 다음 출전표는 화면의 레이스 결과에 영향받지 않는다
- 능력치, 컨디션, 폼은 화면에 보이지 않는다. 화면에는 말들의 전적만 나온다(`racing-form.ts`): 통산 출전·우승·평균 착순, 거리대(단거리 1,000~1,200m / 중거리 1,400~1,600m / 장거리 1,800~2,000m)별 평균 착순, 최근 5경주 착순. 전적은 모든 기기에서 같은 프리시즌 60경주(레이스 번호 0 이하)로 시작해 이 기기의 레이스마다 쌓인다
- 일곱 가지 마권의 배당은 관중이 전적으로 매긴 우승 확률(최근 경주 가중 평균, 통산 평균, 거리대 평균을 섞은 예상 착순)에서 계산한 적중 확률에 지급률 90%를 적용해 0.1 단위로 내린 고정 배당이다(1.0~999.9배). 결과는 숨긴 능력치로 뽑으므로 관중의 확률은 평균적으로 맞고 레이스마다 어긋난다. 인기 1위 말의 우승률은 약 27%다
- 유료 픽스터 넷(`racing-tipsters.ts`)이 레이스마다 예상 1·2·3착을 판다: 마주 회장님(100,000P), 올인 신사(3,000P), 엑셀 오과장(1,000P), 경마장 죽돌이(200P). 이름 앞에는 요즘 처지를 말하는 수식어(조교사랑 사돈 맺은, 최근 집 날린, 정품 인증 풀린, 출입 금지 당한)가 붙고, 적중률은 화면에 보이지 않아 플레이어가 겪어 보고 알아낸다. 픽스터마다 따로 사며, 산 픽은 화면에서 아무 마권 종류로 바로 고를 수 있다. 첫 픽을 사는 순간 그 레이스의 seed를 미리 뽑아 저장하고(`nextRace`), 픽스터는 각자 정한 확률로 그 seed의 실제 우승마를 1착으로 고르며, 아니면 자기 방식(회장님: 숨긴 능력치 순, 올인 신사: 관중이 가장 덜 미는 두 마리를 숨긴 능력치 순으로 앞에 놓고 나머지도 능력치 순, 오과장: 전적 추정, 죽돌이: 무작위)으로 고른다. 그래서 1착 예상이 단승으로 맞는 비율은 회장님부터 싼 순으로 약 60%, 35%, 42%, 20%, 연승(2착 이내)으로는 약 75%, 45%, 63%, 36%다(1만 2천 레이스 측정, 인기 1위 말은 약 28%, 53%). 배당은 seed와 무관하게 전적으로 정해지므로 픽을 사도 바뀌지 않는다
- 레이스 기록은 그 레이스의 픽스터 픽을 모두 남긴다(산 픽은 구매 기록과 함께, 회장님이 생기기 전 레이스는 세 명분). 이 기기에서 끝난 최근 30경주의 픽스터별 적중 횟수는 상태 응답의 `record`에 남아 있지만 화면에는 보이지 않는다. 1착 예상을 단승으로 따라가면 평균 회수율이 비싼 순으로 약 284%(회장님), 208%(올인 신사), 178%(오과장), 103%(죽돌이)라, 회장님 픽은 스테이크가 약 54,000P, 올인 신사 픽은 약 2,800P를 넘어야 픽 값을 내고도 남는다. 픽 값은 `RACING_TIPSTERS`의 상수다
- `startRacingLocalRace`가 요청 형태 → 멱등성 → 출전표(레이스 번호) → 잔액 → 티켓별 최소 금액 순서로 검사하고(출전표 외에는 서버와 같은 순서와 에러 코드, 티켓 최대 금액은 없어서 잔액 전부를 걸 수 있다), 통과하면 출전표 배당으로 티켓을 팔고 스테이크 차감, seed 추첨, 정산을 한 번의 상태 변경으로 처리. 출발 요청은 마권을 고른 출전표의 레이스 번호를 함께 보내고, 그 사이 다른 탭에서 레이스가 돌았으면 `RACE_CARD_CHANGED`로 거절한다
- seed는 레이스마다 `crypto.getRandomValues`로 한 번 뽑는다: 픽을 처음 살 때, 산 픽이 없으면 티켓을 모두 확정한 뒤에. 그 seed로 출전표의 실제 우승 확률대로 순위와 결승 시각을 추첨한다(Plackett-Luce, `drawRacingCardRaceResult`). 모든 말이 결승선을 통과하므로 다시 뽑거나 취소하지 않는다
- 적중 판정과 지급액은 `packages/shared/src/racing-tickets.ts`의 정수 계산 (판매한 배당률 분자를 티켓에 저장)
- 화면은 같은 seed와 저장된 결승 시각으로 레이스를 재생한다(`buildRacingCardRaceTimeline`). 말은 주행 습성(도주/선행/선입/추입)대로 달리고, 레이스의 20%에서는 뒤처져 있던 3착 이내 말이 막판에 몰아친다. 재생은 결과를 바꾸지 않는다. 출전표 이전의 레이스는 원래 시뮬레이션(`buildRacingSimulationTimeline`)으로 재생한다
- `finishedAt`은 마지막 말이 화면에서 결승선을 통과하는 시각이다. 그 전까지 레이스 내역은 그 레이스를 빼고, 화면은 지급액과 티켓 결과를 보여주지 않는다. 레이스 도중 새로고침해도 결과가 미리 보이지 않고 재생이 이어진다. 그때까지 지급액은 기기 전체에서 보류되어(`getRacingLocalHeldWinnings`) 로비와 다른 게임 화면의 잔액에서도 빠지고, 픽 구매를 포함해 BK Derby, BK Underground, BK BMX, BK Slalom의 어떤 베팅도 그 지급액을 쓸 수 없다
- 빈 슬립으로 출발하면 포인트를 쓰지 않는 연습 레이스를 한다 (기록하지 않음). 연습 레이스는 관중의 확률로 결과를 뽑으므로 출전표에 나온 것 이상을 알려주지 않고, 미리 뽑은 seed도 쓰지 않는다
- 일일 보상(한국 시간 하루 1,000P, 여섯 게임 공용)은 로비, 경주 화면, BK Underground 화면, BK BMX 화면, BK Slalom 화면, 두 카드 테이블에서 받는다
- 쿠폰 입력창은 로비에 있다(BK99, 쓸 때마다 10,000P)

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
BK Derby는 플레이어가 출발을 누르면 기기 내 엔진이 슬립 전체를 검증하고, 티켓을 말들의 전적으로 매긴 고정 배당으로 확정한 뒤, 픽을 살 때 미리 뽑아 둔 seed(없으면 새로 뽑은 seed)로 말들의 숨긴 능력대로 최종 순위를 추첨하고 정산합니다. 이 결과를 Web Lock 안에서 브라우저 저장소에 한 번에 기록하고, 화면은 같은 seed와 결승 시각으로 레이스를 재생하며 지급액은 화면에서 레이스가 끝난 뒤에 보여줍니다.
```

주의할 표현:

```text
"서버가 결과를 정한다"는 지금의 BK Derby와 다르다. 결과는 기기에서 정하고, 서버 권위 버전은 휴면 상태다.
"서버가 레이스를 실시간으로 중계한다", "모든 tick을 DB에 저장한다"도 현재 구현과 다르다. seed와 저장된 결승 시각만 있으면 어느 tick이든 다시 계산할 수 있다.
```

### 휴면 서버 구현

- 플레이어마다 private racing table (`racing_tables.owner_user_id`). 레이스 번호는 플레이어별로 센다
- `POST /api/racing/solo/races`가 티켓 접수, seed 추첨(`node:crypto`), 정산을 한 DB transaction으로 처리 (`startSoloRacingRace`)
- 출발 요청의 `commandId`를 private table 단위로 unique하게 저장(`racing_races.start_command_id`)
- seed를 `racing_races.seed`와 `seed_locked_at`에 고정하고, final rank와 finishedAtMs를 DB에 저장
- 레이스 내역 API, 본인 티켓 내역 API (로그인 필요)

관련 문서/코드:

- `packages/shared/src/racing-local.ts` (기기 내 엔진)
- `packages/shared/src/racing-tickets.ts` (티켓 규칙과 배당)
- `packages/shared/src/racing-simulation.ts`
- `packages/shared/src/racing-solo.ts` (contract)
- `apps/web/src/lib/bk-derby-local.ts` (저장소, Web Lock)
- `apps/web/src/app/racing/bk-derby/`
- 휴면: `packages/db/src/racing-solo.ts`, `apps/web/src/lib/racing-solo.ts`, `apps/web/src/app/api/racing/solo/`
- `docs/15_HORSE_RACING_BACKEND_SPEC.md` (구현 전 멀티플레이 설계)

### 블랙잭과 바카라 (기기 내 테이블)

2026-12-07부터 숨겨 두었다. 로비가 두 테이블을 빼고(`apps/web/src/app/_home/game-list.tsx`의 `hidden`), `apps/web/next.config.ts`가 `/blackjack`과 `/baccarat`을 로비로 리다이렉트하며, `sw.js`가 두 페이지와 카드 그림을 캐시하지 않는다. 아래 구현은 그대로 남아 있고 빌드·테스트된다.

규칙 (서버 메인 테이블과 같다):

```text
블랙잭: 6덱, 라운드마다 새로 셔플, 딜러 soft 17 스탠드, 에이스·10 업카드에서 피크, 블랙잭 3:2,
        late surrender, 4핸드까지 split, split 뒤 double 없음, insurance 없음
        좌석 7개, 좌석당 최초 베팅 100~6,000P, 좌석 합계 24,000P, 플레이어 합계 42,000P
바카라: 8덱 shoe, 75%에서 cut card, 라운드당 메인 베팅 하나(100~6,000P),
        Player 1:1, Banker 0.95:1, Tie 8:1, 타이 때 Player/Banker push
```

진행 속도 (서버와 같다):

```text
블랙잭: Deal → 카드 650ms 간격 → 플레이어 결정(타이머 없음) → 딜러 750ms 간격 → 결과 검토 6.5초
바카라: 베팅 → 600ms → 딜링 350ms → 카드 공개 1.5초씩 → 정산 표시 750ms → 라운드 종료 5초
```

주요 구현:

- 명령(좌석, 베팅, 딜, 플레이어 행동)은 Web Lock 안에서 저장된 문서를 다시 읽고, 서버와 같은 검사와 에러 코드로 확인한 뒤 한 번에 쓴다. `commandId`로 멱등하다.
- 서버 타이머가 하던 단계(블랙잭 딜링, 마지막 결정 뒤 딜러 차례와 정산, 바카라 라운드 전체)는 그 단계를 시작한 명령 안에서 끝난다. 그래서 저장된 테이블은 라운드 사이나 플레이어 결정 대기에만 머물고, 페이지를 닫아도 베팅이나 배당을 잃지 않는다.
- 명령은 서버가 보냈을 갱신(table snapshot, table event, wallet update)을 시각(`atMs`)과 함께 돌려준다. `apps/web/src/lib/step-player.ts`가 그 시각에 맞춰 화면에 적용한 뒤 저장된 테이블을 다시 읽는다.
- 서버의 베팅 타이머 자리는 블랙잭의 Deal 버튼이, 바카라의 베팅 창은 베팅 즉시 딜링이 대신한다. 바카라는 베팅 없이 한 라운드를 돌려 로드맵을 볼 수도 있다.
- 셔플은 `crypto.getRandomValues`로 한다. 바카라 shoe와 최근 72라운드(로드맵)는 기기에 남는다.
- 화면은 한 번에 명령 하나만 보내고, 재생 중 클릭은 버린다. 재생 도중 새로고침하면 남은 애니메이션 없이 끝난 테이블을 보여준다.

관련 코드:

- `packages/shared/src/blackjack-local.ts`, `packages/shared/src/baccarat-local.ts` (기기 내 엔진)
- `packages/shared/src/device-local.ts`, `apps/web/src/lib/device-store.ts` (공용 기기 지갑)
- `packages/game-engine/src/blackjack`, `packages/game-engine/src/baccarat` (규칙)
- `apps/web/src/lib/blackjack-local.ts`, `apps/web/src/lib/baccarat-local.ts`, `apps/web/src/lib/step-player.ts`
- `apps/web/src/app/blackjack/`, `apps/web/src/app/baccarat/`
- 휴면 서버 버전: `apps/game-server/src/blackjack`, `apps/game-server/src/baccarat`, `packages/db/src/blackjack-*.ts`, `packages/db/src/baccarat-*.ts` (`docs/archive/card-games/00_INDEX.md`)

### BK Underground (기기 내 격투 리그)

규칙:

```text
하룻밤 다섯 경기 동시 진행, 1경기는 메인 이벤트(두 선수 레이팅 합이 가장 큰 경기)
경기: 3라운드 × 20초, 휴식 3초. KO(텐 카운트 3.6초), TKO(다운 3회, 심판 스톱, 코너 기권), 판정(심판 3명)
슬립: 한 밤에 한 장, 1~5경기 픽, 100P부터 잔액 전부(올인)까지, 고른 경기 배당의 곱, 전부 맞혀야 지급
배당: 공개 전적(Elo, 전원 1,500 시작)만으로 정한다. 첫 경기 ×2.00, ×1.10~×15.00, 마진 없음
```

진행 속도:

```text
시작 → 선수 입장 8초 → 다섯 경기 동시 재생(한 밤 평균 약 73초) → 결과판 10초 → 다음 밤
```

주요 구현:

- 시작 명령 하나가 슬립 검사, seed 추첨(슬립 확정 뒤), 다섯 경기 시뮬레이션, 전적·레이팅 반영, 정산, 다음 밤 대진까지 끝내고 Web Lock 안에서 한 번에 쓴다. `commandId`로 멱등하다.
- 선수 40명의 능력치와 특성은 숨긴다. 시뮬레이션은 공개 타임라인(타격 결과, 다운, 휘청임 등)만 내보내고, HP와 체력이 그 타임라인에 없다는 것을 엔진 테스트가 확인한다.
- 화면은 각 경기 결과, 슬립 결과, 잔액의 당첨금, 갱신된 전적을 화면에서 그 순간이 올 때까지 숨긴다. 결과 바로 보기 버튼으로 재생을 건너뛸 수 있다.
- 최근 30밤을 기기에 남기고, 어느 경기든 seed로 다시 시뮬레이션해서 다시보기로 그린다. 엔진 버전이 다르면 저장된 결과만 보여준다.
- 배당은 레이팅 차이를 Elo 척도 460으로 읽는다(레이팅은 400으로 움직인다). 시뮬레이션 10만 경기에서 강자에만 걸든 약자에만 걸든 약 100%가 돌아오도록 맞췄다.

관련 코드:

- `packages/game-engine/src/underground` (선수, 시뮬레이션, 리그, 배당)
- `packages/shared/src/underground-local.ts` (기기 내 엔진)
- `apps/web/src/lib/bk-underground-local.ts`, `apps/web/src/app/underground/`
- `docs/22_BK_UNDERGROUND_DESIGN.md` (설계와 백로그)

### BK BMX (기기 내 BMX 레이스)

규칙:

```text
라이더 8명이 매 레이스 함께 달린다. 출발 게이트와 그날 컨디션은 seed가 정한다
트랙: 380m, 점프 4개(더블, 테이블탑, 스텝업, 프로 더블), 베름 3개, 롤러 구간
레이스: 초당 60스텝 물리 시뮬레이션, 혼전 단계(실수 배율 1.9), 80초 안에 못 들어온 라이더는 미완주
베팅: 한 레이스에 라이더 한 명 단승, 100P부터 잔액 전부까지(화면 칩 100·500·1,000·올인), 구경만(0P)도 가능, 고르지 않으면 관전
배당: 연습 레이스 400번(seed mc-3-0~mc-3-399)의 우승 비율로 공정가의 90%, 0.1 단위 내림, 최소 x1.2. 레이스마다 같다
지급: 고른 라이더가 1위면 floor(건 포인트 × 배당), 원금 포함
```

진행 속도:

```text
출발 → 게이트 콜 3.16초 + seed의 게이트 지연 절반(약 3.2~4.5초) → 레이스 재생 → 마지막 라이더가 들어오면 결과
레이스 재생: 정속, 큰 크래시 0.3배속 1.1초(2.6초에 한 번까지), 사진 판정 0.3배속 1.3초(한 번), 3위 결승 1초 뒤부터 3배속
게이트가 떨어진 뒤 결과까지: 베팅 없는 연습 레이스 400번 기준 36.5~53.2초, 중앙값 41.3초
다시 보기: 짧은 게이트 콜 0.96초, 화면에서만 재생
```

주요 구현:

- 출발 명령 하나가 요청 형태 → 멱등성 → 레이스 번호(`RACE_CLOSED`) → 화면에 남은 레이스(`RACE_IN_PROGRESS`) → 잔액 → 최소 금액 순서로 검사하고, 통과하면 seed 추첨(`crypto.getRandomValues`, 32바이트), 레이스 시뮬레이션, 정산을 Web Lock 안에서 한 번에 쓴다. 거절된 베팅은 seed도 뽑지 않는다. `commandId`로 멱등하다.
- 출발할 때 재생 계획까지 계산해서, 게이트가 떨어지는 시각(`startedAt`)과 마지막 라이더가 화면에서 들어오는 시각(`finishedAt`)을 레이스 기록에 고정한다. 재생 계획은 화면에서 시간이 흐르는 속도만 바꾸고 레이스는 바꾸지 않는다.
- 화면은 결과, 베팅 결과, 잔액의 당첨금을 `finishedAt`까지 숨긴다. 결과로 건너뛰기는 `revealedAt`을 남겨 바로 보여준다. 레이스 도중 새로고침해도 재생이 이어진다.
- 배당표(`bmxOddsTable`)는 연습 레이스 400번을 센 값이며 코드에 고정되어 있다. 엔진 테스트가 400번을 다시 돌려서 우승이나 크래시가 하나라도 달라지면 실패하므로, 레이스 모델을 바꾸면 배당표도 다시 세야 한다.
- 최근 30레이스를 기기에 남긴다. 다시 보기는 마지막 레이스를 seed로 다시 돌려 그린다. 엔진 버전(`bmx-v2`)이 다르거나 다시 돌린 결과가 저장된 결과와 다르면 저장된 결과만 보여준다.
- 화면은 캔버스에 트랙, 라이더, 크래시 캠, 타이밍 그래픽, 결과판을 그리고, 소리는 Web Audio로 만든다(음원 파일 없음). BK Underground와 달리 라이더 능력치는 화면에 공개한다.

관련 코드:

- `packages/game-engine/src/bmx` (트랙, 라이더, 시뮬레이션, 배당, 재생 계획)
- `packages/shared/src/bmx-local.ts` (기기 내 엔진)
- `apps/web/src/lib/bk-bmx-local.ts`, `apps/web/src/app/bmx/`
- `docs/23_BK_BMX_DESIGN.md` (설계와 프로토타입과 다른 점)

### BK Slalom (기기 내 스노보드 평행대회전)

규칙:

```text
선수 엔트리 없음: 똑같은 두 선수가 같은 모양으로 나란히 놓인 레드 코스(왼쪽)와 블루 코스(오른쪽)를 동시에 내려온다. 블루 코스는 레드 코스를 12m 옮긴 것이라 두 선수는 같은 순간에 같은 방향으로 턴한다
코스: 420m(엔진 기준. 화면의 km/h와 cm는 엔진 1m를 0.75m로 읽으므로 실제로는 315m 코스다), 기문 20개, 상단 급사면, 둔덕이 있는 중간 완사면, 하단 급사면, 피니시 피치. 중간 기록은 기문 5, 10, 15
코스 추첨: seed는 16진수 64자. 마지막 글자가 짝수면 선수 A가 레드, 홀수면 블루. 레이스는 앞 63자만 읽는다
레이스: 초당 60스텝, 출발 반응, 그날 컨디션, 기문마다 라인 판정(깔끔, 늦음, 엣지 걸림, 기문 놓침), 뒤진 선수의 압박, 넘어짐, 실격, 미완주, 60초 상한
승부: 먼저 결승선을 넘은 쪽(1/1000초, 넘어간 만큼 되돌려 계산). 둘 다 실격·미완주면 지난 기문 수, 같으면 그 기문을 먼저 지난 쪽. 완전히 같으면 A
베팅: 한 레이스에 레드나 블루 한쪽, 100P부터 잔액 전부까지(화면 칩 100·500·1,000·올인), 구경만(0P)도 가능, 고르지 않으면 관전
배당: 양쪽 모두 x1.97 고정(정수 197), 환급률 98.5%
지급: 고른 쪽이 이기면 floor(건 포인트 × 197 / 100), 원금 포함. 무승부와 환불 없음
```

진행 속도:

```text
출발 → 출발 신호 3.0초(RIDERS READY 1.0초, ATTENTION 0.8초, 삐 소리 세 번, 높은 삐 소리와 함께 게이트) → 레이스 재생 → 이긴 선수가 결승선을 넘으면 결과
레이스 재생: 정속, 넘어짐 0.4배속 1.0초(레이스당 두 번까지), 사진 판정 0.3배속 1.2초(한 번), 실격·미완주 뒤 남은 선수가 들어올 때까지 2배속, 승부 뒤 정속 1.5초
다시 보기: 짧은 출발 신호 1.0초, 화면에서만 재생
사진 판독 다시 보기: 사진 판독 레이스의 결과가 나온 뒤, 사진 판정 슬로 모션 2.5초 전부터 판독과 결과까지, 화면에서만 재생
판독 패널 다시 열기: 사진 판독 레이스의 결과판 PHOTO FINISH 배지로 판독 패널만 다시 열어 4초 판독 뒤 판정에서 멈춤, 닫기(×)로 결과판에 돌아감, 화면에서만
```

주요 구현:

- 출발 명령 하나가 요청 형태 → 멱등성 → 레이스 번호(`RACE_CLOSED`) → 화면에 남은 레이스(`RACE_IN_PROGRESS`) → 잔액 → 최소 금액 순서로 검사하고, 통과하면 seed 추첨(`crypto.getRandomValues`, 32바이트), 레이스 시뮬레이션, 정산을 Web Lock 안에서 한 번에 쓴다. 거절된 베팅은 seed도 뽑지 않는다. `commandId`로 멱등하다.
- 50:50은 튜닝이 아니라 구조로 보장한다. 두 선수는 같은 모델이고, 레이스는 한쪽 코스 좌표에서 돌린 뒤 다른 코스의 선수만 옆 코스로 옮긴다. 판정은 seed 앞 63자, 선수, 기문을 묶은 키의 해시로 굴려서 한 선수의 실수가 다른 선수의 판정을 밀어내지 않는다. 엔진 테스트가 마지막 글자의 홀짝만 바꾸면 색만 뒤바뀌는지와 연습 레이스 10,000번의 레드 승률(48.5~51.5%)을 확인한다.
- 출발할 때 재생 계획까지 계산해서, 게이트가 열리는 시각(`startedAt`)과 이긴 선수가 화면에서 결승선을 넘는 시각(`finishedAt`)을 레이스 기록에 고정한다.
- 화면은 결과, 베팅 결과, 잔액의 당첨금, 최근 결과 줄과 연승을 `finishedAt`까지 숨긴다. 결과로 건너뛰기는 `revealedAt`을 남겨 바로 보여준다. 레이스 도중 새로고침해도 재생이 이어진다.
- 최근 결과 줄(최근 20레이스의 승자, 승수, 지금 연승)은 저장된 최근 30레이스 중 결과가 공개된 것으로 계산하고 따로 저장하지 않는다.
- 최근 30레이스를 기기에 남긴다. 다시 보기는 마지막 레이스를 seed로 다시 돌려 그린다. 엔진 버전(`slalomEngineVersion`, 지금은 `slalom-v3`)이 다르거나 다시 돌린 결과가 저장된 결과와 다르면 저장된 결과만 보여준다.
- 화면은 캔버스에 추적 카메라로 사면, 기문, 카빙 자국과 눈보라, 출발 게이트, 결승 전광판을 그리고, 소리는 Web Audio로 만든다(음원 파일 없음).

관련 코드:

- `packages/game-engine/src/slalom` (코스, 시뮬레이션, 배당, 재생 계획)
- `packages/shared/src/slalom-local.ts` (기기 내 엔진)
- `apps/web/src/lib/bk-slalom-local.ts`, `apps/web/src/app/slalom/`
- `docs/24_BK_SLALOM_DESIGN.md` (설계와 측정한 밸런스)

### 오프라인 PWA

- `apps/web/src/app/manifest.ts`, `public/icons`, `apple-icon.png`, `favicon.ico`로 설치 정보 제공
- `apps/web/public/sw.js`가 로비, BK Derby, BK Underground, BK BMX, BK Slalom 페이지를 그 페이지가 참조하는 `/_next` 파일 전부와 함께 캐시하고, 경마 그림과 음악, BK Underground 국기도 캐시한다. BK BMX와 BK Slalom은 캔버스와 Web Audio만 쓰므로 페이지와 빌드 파일(직접 서빙하는 글꼴 포함)이면 충분하다. 페이지는 파일이 모두 캐시된 뒤에만 저장하므로 캐시된 페이지는 항상 오프라인에서 열린다. 설치 때 캐시하는 페이지는 200으로 응답해야 해서(리다이렉트되면 설치가 실패한다) 숨긴 카드 테이블은 목록에서 뺐다
- 페이지 요청은 네트워크 우선, 3초 안에 응답이 없거나 실패하면 캐시. 캐시에 없는 페이지는 오프라인일 때 로비로 보낸다
- `/sw.js?v=<build>`로 등록하고 빌드마다 버전이 바뀌므로, 배포마다 새 캐시를 만들고 이전 캐시를 지운다. 그림/음악/카드/국기는 별도 캐시에 두고 조건부 요청으로 재검증한다
- 음악의 byte range 요청은 캐시된 파일에서 잘라 응답한다 (Safari 오프라인 재생에 필요)
- 로비에 설치 버튼(Chromium의 설치 프롬프트)과 iPhone Safari용 공유 메뉴 안내를 보여준다

---

## 8. API Surface

운영 중인 여섯 게임은 API를 호출하지 않는다. 아래 route handler는 휴면 서버 버전이다.

휴면 서버 BK Derby (Next.js route handler):

| API | 목적 |
|---|---|
| `GET /api/racing/solo` | lineup, 한도, bet type, timing. 로그인했으면 wallet balance, 다음 레이스 번호, 화면에 남은 레이스 |
| `POST /api/racing/solo/races` | 레이스 출발: 티켓 접수, seed 추첨, 정산 (로그인 필요) |
| `GET /api/racing/solo/races` | 끝난 레이스 내역, 최신순 (로그인 필요) |
| `GET /api/racing/solo/bets` | 본인 티켓 내역 (로그인 필요) |

그 밖의 web app route:

| API | 목적 |
|---|---|
| `POST /api/game-token` | Better Auth session 기반 short-lived game token 발급 (휴면 카드 게임 서버 socket용) |

game-server는 `GET /health`를 항상 제공하고, 카드 게임 서버 버전을 켰을 때만 `GET /blackjack/tables`와 두 socket namespace를 연다.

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

BK Derby 기기 내 엔진은 `@bk-games/shared` 테스트(`racing-local.test.ts`, `racing-card.test.ts`, `racing-card-simulation.test.ts`, `racing-form.test.ts`, `racing-tipsters.test.ts`, `racing-tickets.test.ts`)가 검증한다: 한국 시간 일일 보상 경계, 거절된 슬립의 무변경, 멱등 재시도와 충돌, 바뀐 출전표의 거절, 출전표 결정성과 적중 확률 합, 연속 출전 없는 블록 편성과 폼의 폭, 프리시즌과 전적 누적, 관중 확률의 평균 정확도, 배당과 지급률, 픽스터별 적중률, 픽 구매의 멱등성·거절·미리 뽑은 seed로의 정산, 끝난 레이스만 세는 픽스터 기록, 주행 습성 사이 균형, 결과 추첨 빈도, 역전과 막판 추입 빈도, 정산과 배당, replay 결정성, 내역 노출 시점, 저장 상태 파싱(출전표·전적 이전 레이스 포함).

블랙잭/바카라 기기 내 엔진과 공용 지갑은 `blackjack-local.test.ts`, `baccarat-local.test.ts`, `device-local.test.ts`가 검증한다: 서버 순서와 속도의 딜링·공개, split/double/surrender/딜러 피크, 배당, 거절된 베팅의 무변경, 멱등 재시도, shoe 교체와 장부 맞춤, 저장 상태 파싱, 여섯 게임 공용 잔액과 일일 보상, 쓸 때마다 주는 쿠폰, 예전 BK Derby 문서 이전, BK BMX와 BK Slalom 이전 문서에 새 레이스 기록 만들기.

BK Underground는 `underground-local.test.ts`가 기기 내 엔진을 검증한다: 단일 픽과 조합 슬립의 정산, 틀린 픽 하나로 슬립 전체 실패, 거절된 슬립의 무변경(seed도 뽑지 않음), 멱등 재시도와 충돌, 결과 공개 시점과 건너뛰기, seed 재생, 최근 30밤 보관, 손상된 리그 복구, 로스터에 능력치·특성·반전이 없음. 선수, 시뮬레이션(HP가 공개 타임라인에 없음 포함), 리그, 배당은 game-engine의 `underground` Vitest가 검증한다.

BK BMX는 `bmx-local.test.ts`가 기기 내 엔진을 검증한다: 적중 베팅의 지급과 낙첨, 관전과 구경만(포인트 무변경), seed의 레이스와 결승 순서 기록, 게이트 시각과 결과 시각, 결과 전 다음 레이스 거절과 건너뛰기, 거절된 베팅의 무변경(seed도 뽑지 않음), 잘못된 요청 거절, 멱등 재시도, 정산된 레이스의 재생, 최근 30레이스 보관, 저장 상태 파싱과 손상된 레이스 버리기. 레이스 모델(결정성, 결승 순서, 이벤트 기록, 종료 시각), 배당(연습 레이스 400번 재집계와 레이스 분위기 범위, 지급률, 정수 배당), 게이트 콜과 재생 계획은 game-engine의 `bmx` Vitest가 검증한다.

DB smoke (휴면 서버 경로):

```text
corepack pnpm --filter @bk-games/db smoke:wallet
corepack pnpm --filter @bk-games/db smoke:daily-reward
corepack pnpm --filter @bk-games/db smoke:racing-wallet
corepack pnpm --filter @bk-games/db smoke:racing-solo
```

주의:

- DB smoke는 PostgreSQL이 실행 중이어야 한다.
- dev server start/stop/restart는 수동 운영 규칙을 따른다.
- 단위 테스트에는 꺼져 있는 블랙잭/바카라 서버 버전 코드의 테스트도 포함된다. 되살릴 수 있는 상태를 유지하기 위한 것이며, 두 게임의 DB smoke는 스위치를 켠 환경에서만 돈다(`docs/archive/card-games/00_INDEX.md`).

---

## 10. 배포 관점

배포에서 중요한 점:

- 여섯 게임 모두 환경변수 없이 정적 페이지만으로 배포된다. 모든 Vercel 배포(미리보기 포함)가 그대로 여섯 게임을 서빙한다. DB 클라이언트와 Better Auth는 처음 쓸 때 만들어지므로 `DATABASE_URL`, `BETTER_AUTH_SECRET` 없이도 빌드된다.
- 서버 부하는 앱 파일 다운로드뿐이다. 설치 뒤에는 service worker가 캐시에서 연다.
- 배포 주소(origin)마다 브라우저 저장소가 따로라서, 미리보기 주소에서 쌓은 포인트는 정식 주소로 넘어가지 않는다.
- PostgreSQL, function region, game-server는 휴면 서버 기능이나 카드 게임 서버 버전을 다시 켤 때만 필요하다 (`docs/18_BACKEND_DEPLOYMENT_CHECKLIST.md`).

저비용 demo 배포 조합:

```text
Frontend + 여섯 게임: Vercel (환경변수 없음)
DB: 휴면 서버 기능을 켤 때만 Neon / Supabase PostgreSQL
Card-game server: 카드 게임 서버 버전을 켤 때만 Railway / Render / Fly small always-on service
Redis: 초기 생략, 카드 게임 server scale-out 때 도입
```

면접 설명:

```text
처음에는 실시간 Socket.IO 서버가 long-running process여야 해서 프론트 배포와 분리했습니다. 경마를 싱글플레이로 바꾸면서 serverless function과 serverless Postgres로 옮겼고, 마지막으로 게임 자체를 기기로 옮겨 지금은 정적 배포 하나로 운영합니다. 서버가 잠들 일도, DB 비용도, 환경변수 설정도 없습니다.
```

---

## 11. 이력서 문구로 사용 가능한 기술 성과

아래 문구는 현재 구현 기준으로 사용 가능하다.

### 서비스 아키텍처 설계와 전환

```text
Next.js 웹 앱, 공유 게임 규칙·contract 패키지, DB 패키지를 모노레포로 구성하고, 공유 테이블 실시간 경마를 NestJS Socket.IO 서버에서 serverless route handler 기반 싱글플레이로, 다시 가입 없는 기기 내 엔진으로 옮기면서 같은 규칙·응답 타입·에러 코드를 유지했으며, 실시간 블랙잭/바카라도 같은 규칙·socket contract·진행 속도를 유지한 채 기기 내 테이블로 옮김
```

근거:

- `packages/shared/src/racing-local.ts`, `racing-tickets.ts`, `racing-card.ts`, `racing-form.ts`, `racing-tipsters.ts`, `racing-card-simulation.ts` (기기 내 엔진)
- `apps/web/src/lib/bk-derby-local.ts`
- `packages/shared/src/blackjack-local.ts`, `baccarat-local.ts`, `device-local.ts` (기기 내 카드 테이블과 공용 지갑)
- 휴면 서버 버전: `apps/web` (`/api/racing/solo` route handler), `packages/db/src/racing-solo.ts`
- `apps/game-server` (카드 게임 서버 버전용으로 남김)
- 멀티플레이 버전은 git 기록(`da6a4dc`까지)

### 오프라인 PWA

```text
직접 작성한 service worker로 페이지와 그 페이지가 참조하는 빌드 파일을 함께 캐시해(파일이 모두 캐시된 뒤에만 페이지 저장) 설치형 앱이 오프라인에서도 항상 열리게 하고, 빌드별 캐시 교체와 byte range 응답(Safari 오디오)까지 처리
```

근거:

- `apps/web/public/sw.js`
- `apps/web/src/app/manifest.ts`
- `apps/web/src/app/_pwa/service-worker-registration.tsx`

### 서버 권위형 결과 결정 (휴면 서버 버전)

```text
클라이언트가 결과를 계산하지 않고, 서버가 티켓을 잠근 뒤에 seed를 뽑아 결과를 결정·정산하며, 브라우저는 같은 seed로 시뮬레이션을 재생만 하도록 구성해 결과 조작과 사전 노출을 막음
```

지금의 BK Derby는 이 경로를 쓰지 않는다. 쓸 때는 "서버 권위 버전을 구현했고, 이후 목표가 바뀌어 기기 내 엔진으로 옮겼다"는 맥락을 함께 말한다.

근거:

- `startSoloRacingRace` (티켓 잠금 → seed 추첨 → 정산이 한 transaction)
- 레이스 내역의 `finishedAt` 기준 필터
- 브라우저의 배당 표시 보류

### 사용자 활동 기록 안정성 확보

```text
사용자별 포인트 변경과 결과 반영 흐름을 PostgreSQL transaction, idempotency key, 변경 이력 테이블 기반으로 처리해 중복 요청과 동시성 문제에 대응하고, 기기 내 지갑에서도 Web Lock과 한 번의 쓰기, commandId 멱등성으로 같은 보장을 유지
```

근거:

- `wallets`
- `point_ledgers`
- wallet row lock
- racing bet/settlement/cancel helpers
- 출발 요청 멱등성 (`racing_races.start_command_id`)
- 기기 내 지갑: `apps/web/src/lib/device-store.ts` (Web Lock, 문서 하나에 한 번 쓰기), `startRacingLocalRace`와 카드 테이블 명령 (commandId 멱등성)

### 기능 확장 가능한 데이터 모델 구축

```text
여러 미니게임이 같은 계정, 지갑, 변경 이력 구조를 재사용하도록 DB schema와 shared contract를 구성하고, 기능별 상세 기록은 독립 테이블로 분리
```

근거:

- shared `point_ledgers`
- `racing_*` game-specific tables (싱글플레이도 같은 테이블을 private table로 재사용)
- shared HTTP/socket contracts

주의:

- 현재 플레이어에게 보이는 게임은 BK Derby, BK Underground, BK BMX, BK Slalom이다. 블랙잭과 바카라도 기기 내 싱글플레이로 구현되어 있지만 2026-12-07부터 숨겨 두었다. 서버의 같은 계정/지갑/원장 구조 위에서 여러 게임을 운영 중이라고 말하지 않는다.
- 같은 계정/지갑/원장 구조 위에 블랙잭과 바카라를 구현했던 근거는 `docs/archive/card-games/17_BACKEND_OVERVIEW_CARD_GAMES.md`에 있다. 그 서버 버전은 지금 기본값으로 꺼져 있다.

### 검증 가능한 개발 흐름 구성

```text
TypeScript typecheck, Jest/Vitest/node:test 테스트, DB smoke script를 통해 결과 결정, 사용자 기록 처리, 주요 API 동작을 반복 검증할 수 있는 기반을 구성
```

근거:

- game-server Jest specs
- game-engine Vitest specs
- shared node:test (simulation, 출전표와 배당, 전적과 픽스터, replay timeline, 기기 내 엔진 여섯 개와 공용 지갑, 티켓 규칙)
- db smoke scripts (`smoke:racing-solo` 포함)

### deterministic simulation과 replay

```text
BK Derby는 레이스마다 한 번 뽑은 seed(픽을 살 때, 아니면 티켓을 확정한 뒤)와 그 seed로 추첨한 결승 시각을 레이스 기록에 고정하고, 화면은 같은 seed로 그 결승 시각을 향해 달리는 레이스를 재생하도록 구성해 화면의 레이스와 정산 결과를 항상 일치시킴
```

근거:

- 레이스 기록의 seed (기기: `racing-local.ts`, 휴면 서버: `racing_races.seed`)
- `drawRacingCardRaceResult` (기기 정산), `buildRacingSimulationFinal` (휴면 서버 정산)
- `buildRacingCardRaceTimeline`, `buildRacingSimulationTimeline` (화면 재생)
- shared simulation과 기기 내 엔진의 replay 결정성 테스트

주의:

- "모든 tick을 DB에 저장한다"는 현재 active implementation 기준으로는 사용하지 않는 것이 안전하다.

---

## 12. 현재 남은 백엔드 개선 후보

배포 전/후로 개선하면 좋은 항목:

- web 단위 테스트 (BK Derby 화면의 race model, 카드 테이블 훅의 step 재생)
- 카드 테이블 재생 도중 새로고침할 때 남은 갱신을 이어서 재생 (지금은 끝난 테이블을 바로 보여준다)
- 휴면 서버 경로(`packages/db`의 racing helper)가 `packages/shared/src/racing-tickets.ts`의 티켓 규칙을 쓰도록 중복 정리
- deployed error monitoring
- game-server graceful shutdown (카드 게임 서버 버전)
- CORS origin 운영값 정리 (카드 게임 서버 버전)
- Redis adapter 도입 여부 판단 (카드 게임 서버 버전)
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
- `docs/22_BK_UNDERGROUND_DESIGN.md`
- `docs/23_BK_BMX_DESIGN.md`
- `docs/24_BK_SLALOM_DESIGN.md`
- `AUTH_STRUCTURE.md`
- `WALLET_TRANSACTIONS.md`
- `ENGINEERING_LOG.md`

`docs/02`, `04`, `05`, `06`, `11`은 첫 테이블 게임(블랙잭)을 예시로 쓴 초기 설계 문서다. 서버 권위, 지갑/원장 멱등성, 환불 규칙은 서버 경로(휴면 카드 게임 서버, 휴면 서버 경마)에서 그대로 유효하고, 지금의 여섯 게임은 기기 내 정산이라는 명시적 예외다. 경마의 설계 의도는 `docs/15_HORSE_RACING_BACKEND_SPEC.md`에 있지만, 이 문서는 구현 전에 쓴 멀티플레이 스펙이므로 실제 구현과 다른 부분은 코드와 이 문서가 우선한다.

스펙과 실제 구현이 다르게 보일 때는 실제 코드와 이 문서의 "게임 구현 상태"를 우선해서 포트폴리오 문구를 작성한다.

Boxing은 스펙만 존재하고 runtime/backend implementation이 없다. 배포되는 game-server module이나 DB transaction helper로 연결되어 있지 않다.
포트폴리오에서 "구현된 게임"으로 말하지 않고, "추후 확장 후보로 backend-facing specification을 작성했다" 정도로만 말한다.
관련 문서: `docs/16_BOXING_BACKEND_SPEC.md`
