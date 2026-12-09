# BK Games Docs Index

BK Games 문서 인덱스다.

일부 초기 문서는 프로젝트 시작 시점의 MVP 설계 기록을 포함한다. 현재 구현/노출 상태를 빠르게 확인할 때는 루트 `README.md`와 `docs/17_BACKEND_TECHNICAL_OVERVIEW.md`를 우선한다.

```text
현재 visible game lineup = BK Derby, BK Underground, BK BMX, BK Slalom
```

블랙잭과 바카라는 2026-10-01부터 꺼져 있다가, 2026-12에 BK Derby처럼 가입 없이 기기 안에서 도는 싱글플레이로 돌아왔다. 서버 버전(game-server namespace, 서버 정산, game token, admin API)의 코드, 단위 테스트, DB 테이블, migration은 저장소에 그대로 있고 `CARD_GAMES_ENABLED` 값이 정확히 `true`일 때만 켜진다. 기기 버전은 이 스위치와 상관없다. 서버 버전 문서는 아래 "보관 문서"에 모았다.

2026-12-07부터 기기 버전 블랙잭과 바카라도 플레이어에게서 숨겨 두었다. 로비에 나오지 않고, `/blackjack`과 `/baccarat`은 로비로 리다이렉트되며(`apps/web/next.config.ts`), 오프라인 캐시에도 들어가지 않는다. 테이블 화면, 기기 내 엔진, 테스트는 그대로 남아 있다.

BK Underground(지하 격투장)는 2026-12에 처음부터 기기 안에서 도는 싱글플레이로 추가됐다. 하룻밤 다섯 경기에 조합 슬립으로 걸고, 선수의 능력치는 숨긴 채 공개 전적으로만 배당을 매긴다. 설계는 `22_BK_UNDERGROUND_DESIGN.md`에 있다.

BK BMX는 2026-12에 claude.ai 프로토타입을 옮겨 기기 안에서 도는 싱글플레이로 추가됐다. 매 레이스 같은 라이더 8명이 점프 4개와 베름 3개가 있는 380m 트랙을 달리고, 한 레이스에 라이더 한 명의 우승(단승)에 건다. 배당은 연습 레이스 400번에서 센 고정 배당이다. 설계는 `23_BK_BMX_DESIGN.md`에 있다.

BK Slalom(스노보드 평행대회전)은 2026-12에 처음부터 기기 안에서 도는 싱글플레이로 추가됐다. 선수 엔트리 없이 똑같은 두 선수가 나란히 놓인 레드 코스와 블루 코스를 동시에 내려오고, 한 레이스에 레드나 블루 한쪽에 건다. 배당은 양쪽 모두 ×1.97 고정이고, 레드가 이길 확률 50%는 튜닝이 아니라 시드로 두 선수의 코스를 정하는 코스 추첨으로 보장한다. 설계는 `24_BK_SLALOM_DESIGN.md`에 있다.

Boxing은 현재 visible game list, web route, game-server module, DB transaction helper에 연결되어 있지 않다. `16_BOXING_BACKEND_SPEC.md`는 재활성화 전까지 archived/future backend-facing spec으로 취급한다. BK Underground는 이 사양을 따르지 않는다.

---

## 문서 목록

| 파일 | 목적 |
|---|---|
| `02_ARCHITECTURE.md` | 모노레포/서버 구조 (초기 설계, 예시는 블랙잭 기준) |
| `04_SOCKET_EVENTS.md` | Socket.IO 이벤트 계약 초안 (블랙잭 기준, 현재 계약은 `packages/shared/src/socket-events.ts`) |
| `05_DATABASE_SCHEMA.md` | DB 모델 초안 (블랙잭 기준, 현재 스키마는 `packages/db/src/schema.ts`) |
| `06_POINT_WALLET.md` | 포인트 지갑/원장/정산 정책 |
| `07_API_SPEC.md` | Web API/BFF API 초안 |
| `08_ADMIN_SPEC.md` | 관리자 기능 초안 |
| `09_INITIAL_SETUP.md` | 프로젝트 생성 순서 (historical) |
| `10_FIRST_TASKS.md` | 첫 작업/커밋 단위 (historical) |
| `11_AI_AGENT_IMPLEMENTATION_DECISIONS.md` | AI 에이전트용 확정 구현 기준 |
| `15_HORSE_RACING_BACKEND_SPEC.md` | 구현 전에 쓴 멀티플레이 경마(BK Derby) 백엔드 설계 사양. 지금의 BK Derby는 기기 안에서 도는 싱글플레이 |
| `16_BOXING_BACKEND_SPEC.md` | archived/future 복싱 백엔드 사양, 현재 활성 게임 아님 |
| `17_BACKEND_TECHNICAL_OVERVIEW.md` | 현재 구조/기술 선택/포트폴리오 설명 기준 (기기 내 엔진 여섯 개와 공유 지갑, PWA, 휴면 서버 경로) |
| `18_BACKEND_DEPLOYMENT_CHECKLIST.md` | 배포 체크리스트: 여섯 게임 모두 env 없이 배포, 휴면 서버 기능의 환경변수/DB 초기화/검증 |
| `19_NEXT16_PPR_ADOPTION_PLAN.md` | Next.js 16 PPR 도입 계획과 성능 목표 |
| `20_PPR_PERFORMANCE_BASELINE.md` | PPR 적용 전·중간 성능 기준선 측정 |
| `21_PPR_FINAL_PERFORMANCE_REPORT.md` | PPR 최종 성능 보고서 |
| `22_BK_UNDERGROUND_DESIGN.md` | BK Underground(지하 격투장) 설계: 하룻밤 다섯 경기, 조합 슬립, 숨은 능력치와 특성, 전적 배당, 공개 시점, 다시보기, 백로그(하이라이트) |
| `23_BK_BMX_DESIGN.md` | BK BMX 설계: 트랙, 라이더 8명, 레이스 모델, 연습 레이스 400번의 고정 배당, 단승 베팅, 게이트 콜과 재생 계획, 공개 시점, 다시 보기, 프로토타입과 다른 점 |
| `24_BK_SLALOM_DESIGN.md` | BK Slalom(스노보드 평행대회전) 설계: 선수 엔트리 없이 레드와 블루 두 코스, 양쪽 ×1.97 고정 배당, 코스 추첨으로 보장하는 50:50, 레이스 모델, 출발 신호와 재생 계획, 공개 시점, 최근 20레이스와 연승 표시, 측정한 밸런스 |

`02`, `04`~`11`은 첫 테이블 게임이었던 블랙잭을 예시로 쓴 초기 문서다. 서버 권위, 지갑/원장 멱등성, 환불 규칙은 서버 경로(휴면 카드 게임 서버, 휴면 서버 경마)에 그대로 적용된다. 지금의 여섯 게임(BK Derby, BK Underground, BK BMX, BK Slalom, 블랙잭, 바카라)은 가입 없이 기기 안에서 정산하는 싱글플레이라 서버 권위 원칙의 예외이고, 멱등성과 전부-아니면-전무 처리는 기기 안에서 지킨다. `15_HORSE_RACING_BACKEND_SPEC.md`는 구현 전에 쓴 멀티플레이 경마 설계 스펙이다. 실제 구현과 다른 부분은 코드와 `17_BACKEND_TECHNICAL_OVERVIEW.md`가 우선한다.

`private/` 폴더의 문서는 개인 참고용이다.
구현 에이전트는 `docs/` 문서와 `11_AI_AGENT_IMPLEMENTATION_DECISIONS.md`를 기준으로 작업한다.

---

## 보관 문서 (Archive): 휴면 중인 카드 게임 서버

`archive/card-games/` 폴더에 블랙잭/바카라 서버 버전의 문서를 모았다. 게임 규칙과 테이블 화면은 기기 버전도 같지만, 실시간 서버와 서버 정산, 재활성화 절차는 현재 운영 기준이 아니며 서버 버전을 되살릴 때만 읽는다. 시작점은 `archive/card-games/00_INDEX.md`다.

| 파일 | 목적 |
|---|---|
| `archive/card-games/00_INDEX.md` | 스위치 의미(서버 버전만 켜고 끈다), 꺼진 상태의 동작, 재활성화 절차, 되살리기 전 알아둘 부채 |
| `archive/card-games/01_FINAL_SCOPE.md` | 초기 Blackjack-first MVP 범위와 제외 범위 |
| `archive/card-games/03_REALTIME_BLACKJACK_TABLE_SPEC.md` | 테이블제 실시간 블랙잭 스펙 |
| `archive/card-games/12_BACCARAT_SCOPE.md` | 바카라 MVP 범위와 제외 범위 |
| `archive/card-games/13_BACCARAT_REALTIME_TABLE_SPEC.md` | 실시간 바카라 테이블 스펙 |
| `archive/card-games/14_BACCARAT_IMPLEMENTATION_PLAN.md` | 바카라 구현 순서와 작업 단위 |
| `archive/card-games/17_BACKEND_OVERVIEW_CARD_GAMES.md` | `17`에서 떼어낸 블랙잭/바카라 백엔드 구현 설명 |
| `archive/card-games/ENGINEERING_LOG_CARD_GAMES.md` | 루트 `ENGINEERING_LOG.md`에서 떼어낸 블랙잭/바카라 기록 |

---

## 현재 방향

```text
BK Derby, BK Underground, BK BMX, BK Slalom, 블랙잭, 바카라는 가입 없이 기기(브라우저) 안에서 돈다. 여섯 게임이 기기 지갑 하나를 함께 쓰고, 서버는 앱 파일만 내려주며, 설치형 PWA로 오프라인에서도 플레이한다.
Better Auth, PostgreSQL 지갑, /api/racing/solo route handler는 휴면 상태로 코드에 남아 있다.
NestJS realtime game-server는 기본값으로 꺼진 카드 게임 서버 버전에만 쓴다.
```

이유:

- 프로젝트는 Next.js web + 별도 NestJS realtime game-server 구조로 시작했다. 실시간 멀티플레이 게임은 서버가 타이머와 진행 상태를 계속 쥐고 있어야 했기 때문이다 (첫 게임이었던 실시간 멀티플레이 블랙잭, 이후 공유 테이블 경마의 스케줄/틱 방송).
- 2026-12에 BK Derby를 싱글플레이로 바꾸면서 서버가 쥐고 있을 타이머와 연결이 사라졌다. 출발 요청 한 번에 티켓 접수, seed 추첨, 정산을 끝내고 브라우저가 그 seed로 레이스를 재생하므로 serverless request/response로 충분했다.
- 같은 달, 매일 무료 포인트로 혼자 가볍게 즐기는 게임이라는 목표에 맞춰 출발과 정산까지 기기로 옮겼다. 공유하는 상태도, 가치 있는 포인트도 없으니 지킬 대상이 없고, 계정·DB·네트워크가 플레이 루프에서 빠졌다. 대가는 포인트가 브라우저 저장소에 묶인다는 점이다 (사이트 데이터 삭제, 기기 변경 시 0부터).
- 같은 달 블랙잭과 바카라도 기기로 옮겼다. 혼자 앉는 테이블에는 다른 플레이어를 기다리는 타이머도, 방송할 상대도 없다. 서버 타이머가 하던 딜링, 딜러 차례, 바카라 라운드 전체를 그 단계를 시작한 명령 안에서 끝내고, 화면은 서버가 보내던 갱신을 같은 속도로 재생한다. 규칙은 `packages/game-engine`을 그대로 쓰고, 테이블 화면은 소켓 계약 모양을 그대로 받는다.
- BK Underground는 처음부터 기기 안에서 만들었다. BK Derby처럼 시작 명령 하나에 시드 추첨과 다섯 경기 정산을 끝내고, 화면이 그 시드로 경기를 재생한다.
- BK BMX도 처음부터 기기 안에서 만들었다. 출발 명령 하나가 베팅 확인, 시드 추첨, 레이스, 정산을 끝내고, 화면이 그 시드로 레이스를 재생한다.
- BK Slalom도 BK BMX와 같은 구조로 기기 안에서 만들었다.
- 카드 게임의 서버 버전(멀티플레이 테이블)을 다시 켜면 테이블/라운드/타이머/재접속/동시성 관리가 필요하므로 NestJS Gateway 구조를 그대로 쓴다.

---

## 핵심 원칙

```text
No Cash
No Exchange
No Transfer
No Marketplace
Server Authoritative Game (예외: 기기 안에서 정산하는 BK Derby, BK Underground, BK BMX, BK Slalom, 블랙잭, 바카라)
Point Ledger Required (서버 지갑)
```
