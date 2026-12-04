# Backend Deployment Checklist

이 문서는 BK Games 배포 직전에 확인할 값을 정리한다.

배포 대상은 경마 전용 제품(BK Derby)이다. BK Derby는 싱글플레이이며 Vercel의 Next.js route handler와 PostgreSQL만으로 돈다. 상시 실행 game-server는 기본 경로에 필요 없다. 블랙잭/바카라는 기본값으로 꺼져 있으며, 켤 때만 game-server를 배포한다(5절).

현재 추천 배포 조합:

```text
Frontend + BK Derby API: Vercel (function region을 DB 리전에 맞춘다)
DB: Neon / Supabase / Railway PostgreSQL
Game server: 카드 게임을 켤 때만 Railway / Render / Fly 같은 always-on Node service
Redis: 생략, 카드 게임 server를 multi-instance로 늘릴 때 도입
```

---

## 1. 사용자가 준비해야 하는 값

아래 값은 사용자가 각 서비스에서 생성하거나 복사해야 한다.

| 값 | 어디서 얻는가 | 어디에 넣는가 |
|---|---|---|
| PostgreSQL `DATABASE_URL` | Neon/Supabase/Railway DB 생성 후 connection string 복사 | web, db migration 환경 (카드 게임을 켜면 game-server도) |
| `BETTER_AUTH_SECRET` | 긴 랜덤 문자열 생성 | web |
| Frontend production URL | Vercel 배포 후 URL 확인 | web `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL` |

카드 게임을 켤 때만 필요한 값:

| 값 | 어디서 얻는가 | 어디에 넣는가 |
|---|---|---|
| `GAME_TOKEN_SECRET` | 긴 랜덤 문자열 생성 | web, game-server 모두 같은 값 |
| Backend production URL | Railway/Render/Fly 배포 후 URL 확인 | web `NEXT_PUBLIC_GAME_SERVER_URL` |

secret은 Git에 커밋하지 않는다.

랜덤 secret 생성 예시:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 2. Web 환경변수와 function region

Vercel web app에 넣을 값:

```env
NODE_ENV=production
DATABASE_URL=postgresql://...
BETTER_AUTH_SECRET=긴_랜덤_값
BETTER_AUTH_URL=https://your-web.vercel.app
NEXT_PUBLIC_APP_URL=https://your-web.vercel.app
```

주의:

- `CARD_GAMES_ENABLED`는 설정하지 않는다. 값이 정확히 `true`일 때만 블랙잭/바카라가 켜진다. 비어 있거나 `TRUE`, `1`, `yes` 같은 값은 모두 꺼짐으로 처리한다. `NEXT_PUBLIC_` 변수로 만들지 않는다.
- `GAME_TOKEN_SECRET`과 `NEXT_PUBLIC_GAME_SERVER_URL`은 카드 게임을 켤 때만 필요하다. 이미 넣어 두었다면 남겨 두어도 BK Derby에는 영향이 없다.

Function region:

- BK Derby 출발 요청 하나는 한 transaction 안에서 여러 query를 차례로 보낸다. function과 DB 사이 왕복 지연이 query 수만큼 쌓이므로 function region을 DB 리전에 맞춘다.
- 운영 DB가 Neon `ap-southeast-1`(싱가포르)이므로 Vercel project 설정의 Functions 항목에서 Function Region을 Singapore(`sin1`)로 바꾼 뒤 다시 배포한다.

---

## 3. DB 초기화 순서

배포 DB connection string을 `DATABASE_URL`로 설정한 뒤 실행한다.

```bash
corepack pnpm db:migrate
```

- migration `0011`이 싱글플레이 경마에 필요한 컬럼과 index를 만든다(`racing_tables.owner_user_id`, `racing_races.start_command_id`). 새 web을 배포하기 전에 먼저 적용한다. 적용하지 않으면 로그인한 사용자의 경마 화면과 출발 요청이 실패한다.
- `0011`은 nullable 컬럼과 partial unique index를 추가만 하므로, 예전 버전이 돌고 있는 동안 먼저 적용해도 된다.
- seed는 필요 없다. DB에 말이 없으면 lineup은 코드에 있는 기본 마필로 보여 주고, 첫 포인트 레이스가 말을 DB에 넣는다. `seed:racing-main`은 예전 공유 테이블(`main`)과 말을 만드는 스크립트이며, 실행해도 해는 없다.

migration은 꺼져 있는 블랙잭/바카라 테이블도 함께 만든다. 테이블 정의와 migration은 되살릴 수 있도록 남겨 둔 것이므로 지우지 않는다. 두 게임의 seed(`seed:blackjack-main`, `seed:baccarat-main`)는 기본 경로에서 실행하지 않으며, 스위치가 꺼져 있으면 실행해도 거부된다.

---

## 4. 배포 후 smoke 확인

최소 확인:

```text
1. web /auth sign-up or sign-in works
2. /racing/bk-derby shows the lineup, and a guest start runs a practice race
3. after login, a start with tickets counts down for 5 seconds, runs the race, and adds the payout to the wallet only after the last horse finishes
4. reloading mid-race resumes the replay without showing the result early
5. GET /api/racing/solo returns viewer: null for a guest and no user id or email for a signed-in user
6. /blackjack and /baccarat return 404 (card games stay off)
```

---

## 5. Game server (카드 게임을 켤 때만)

BK Derby만 운영할 때는 game-server를 배포하지 않아도 된다. 이미 Render에 떠 있는 service는 카드 게임이 꺼져 있으면 health check에만 응답하므로, 삭제하거나 suspend해도 BK Derby에는 영향이 없다. 남겨 두면 `render.yaml`의 `autoDeployTrigger: commit` 때문에 `packages/**` 등이 바뀔 때마다 다시 build된다.

카드 게임을 되살리는 절차와 검증은 `docs/archive/card-games/00_INDEX.md`를 따른다. game-server와 web에 같은 `CARD_GAMES_ENABLED=true`를 넣어야 하고, web은 재배포가 필요하다.

game-server 배포 환경에 넣을 값:

```env
NODE_ENV=production
DATABASE_URL=postgresql://...
GAME_TOKEN_SECRET=web과_같은_값
GAME_SOCKET_DEV_AUTH=false
GAME_SERVER_HOST=0.0.0.0
GAME_SERVER_CORS_ORIGINS=https://your-web.vercel.app
NEXT_PUBLIC_APP_URL=https://your-web.vercel.app
CARD_GAMES_ENABLED=true
```

이때 web에는 `CARD_GAMES_ENABLED=true`, `GAME_TOKEN_SECRET`, `NEXT_PUBLIC_GAME_SERVER_URL`을 추가한다. `NEXT_PUBLIC_GAME_SERVER_URL`에는 socket namespace를 붙이지 않는다. frontend socket client가 namespace를 붙인다.

포트:

- Railway/Render/Fly 같은 PaaS는 보통 `PORT`를 자동으로 제공한다.
- `GAME_SERVER_PORT`가 있으면 그 값을 우선 사용한다.
- `GAME_SERVER_PORT`가 없으면 game-server는 `PORT`를 사용한다.
- 둘 다 없으면 로컬 기본값 `4000`을 사용한다.

build command:

```bash
corepack pnpm --filter game-server build
```

start command:

```bash
corepack pnpm --filter game-server start:prod
```

Railway 배포에서는 repository root의 `railway.json`이 위 build/start command와 `/health` health check를 고정한다.

Render 무료 플랜 배포에서는 repository root의 `render.yaml`(Blueprint)이 싱가포르 리전 free web service, 의존성 설치를 포함한 build/start command, `/health` health check, 비밀이 아닌 환경변수를 고정한다. 리전은 운영 DB(Neon `ap-southeast-1`)에 맞춘 것이다. Blueprint를 만들 때 `DATABASE_URL`과 `GAME_TOKEN_SECRET`을 입력하고, `CARD_GAMES_ENABLED=true`는 service의 Environment에 추가한다.

Render 무료 플랜 동작:

- 15분 동안 들어오는 HTTP 요청이나 WebSocket 메시지가 없으면 서버가 잠든다. 다음 접속 때 깨어나는 데 약 1분이 걸린다.
- 워크스페이스당 월 750시간까지 무료이고, 잠든 시간은 차감되지 않는다. 다 쓰면 다음 달까지 정지된다.
- 배포 후 받은 `https://<service>.onrender.com` 주소를 web의 `NEXT_PUBLIC_GAME_SERVER_URL`에 넣고 web을 다시 배포한다.

health check:

```text
GET https://your-backend-url/health
```

---

## 6. 현재 배포 한계

- BK Derby는 요청마다 끝나고 상태를 process memory에 두지 않으므로 instance 수와 무관하다. 다만 Vercel function cold start와 Neon scale-to-zero 복귀 때문에 한동안 요청이 없다가 들어온 첫 요청은 느릴 수 있다.
- 카드 게임 server는 single instance 기준이다.

운영 규모가 커질 때 필요한 후속 작업:

- structured logging/error monitoring
- DB backup/restore runbook
- production admin authorization hardening
- 카드 게임을 켤 경우: Socket.IO Redis adapter, multi-instance table state ownership strategy, graceful shutdown and in-flight round recovery policy
