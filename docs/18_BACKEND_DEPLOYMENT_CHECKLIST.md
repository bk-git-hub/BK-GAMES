# Backend Deployment Checklist

이 문서는 BK Games 배포 직전에 확인할 값을 정리한다.

배포 대상은 BK Derby, BK Underground, BK BMX, BK Slalom, 블랙잭, 바카라 여섯 게임이다. 여섯 게임 모두 가입 없는 싱글플레이이며 기기(브라우저) 안에서 정산하고, 지갑 하나를 함께 쓰며, 설치형 PWA로 오프라인에서도 돈다. 그래서 **환경변수도 DB도 없이 Vercel 정적 배포 하나로 충분하다.** DB 클라이언트와 Better Auth는 처음 쓸 때 만들어지므로 `DATABASE_URL`, `BETTER_AUTH_SECRET`이 없어도 빌드된다. 모든 배포(미리보기 포함)가 같은 게임을 서빙한다. 지금은 블랙잭과 바카라를 숨겨 두어서 플레이어에게는 BK Derby, BK Underground, BK BMX, BK Slalom만 보인다(`/blackjack`, `/baccarat`은 로비로 리다이렉트).

아래 1~4절의 환경변수, function region, DB 초기화는 휴면 서버 기능(Better Auth 계정, 서버 지갑, `/api/racing/solo` route handler)을 다시 켤 때만 필요하다. 블랙잭/바카라의 서버 버전은 기본값으로 꺼져 있으며, 켤 때만 game-server를 배포한다(5절). 기기 버전은 game-server 없이 돈다.

현재 추천 배포 조합:

```text
Frontend + 여섯 게임: Vercel (환경변수 없음)
DB: 휴면 서버 기능을 켤 때만 Neon / Supabase / Railway PostgreSQL
Game server: 카드 게임 서버 버전을 켤 때만 Railway / Render / Fly 같은 always-on Node service
Redis: 생략, 카드 게임 서버 버전을 multi-instance로 늘릴 때 도입
```

배포 전 확인:

- `apps/web/public/sw.js`가 배포에 포함된다(정적 파일). 빌드마다 등록 URL의 버전(`/sw.js?v=<build>`)이 바뀌므로 따로 캐시 무효화를 할 필요가 없다.
- 배포 주소(origin)마다 브라우저 저장소가 따로다. 미리보기 주소에서 쌓은 포인트는 정식 주소로 넘어가지 않고, 정식 도메인을 바꾸면 사용자의 포인트도 새로 시작한다.

---

## 1. 사용자가 준비해야 하는 값 (휴면 서버 기능을 켤 때만)

아래 값은 사용자가 각 서비스에서 생성하거나 복사해야 한다. 여섯 게임만 배포할 때는 필요 없다.

| 값 | 어디서 얻는가 | 어디에 넣는가 |
|---|---|---|
| PostgreSQL `DATABASE_URL` | Neon/Supabase/Railway DB 생성 후 connection string 복사 | web, db migration 환경 (카드 게임 서버 버전을 켜면 game-server도) |
| `BETTER_AUTH_SECRET` | 긴 랜덤 문자열 생성 | web |
| Frontend production URL | Vercel 배포 후 URL 확인 | web `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL` |

카드 게임 서버 버전을 켤 때만 필요한 값:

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

## 2. Web 환경변수와 function region (휴면 서버 기능을 켤 때만)

여섯 게임만 배포할 때는 아무 값도 넣지 않는다. 휴면 서버 기능을 켤 때 Vercel web app에 넣을 값:

```env
NODE_ENV=production
DATABASE_URL=postgresql://...
BETTER_AUTH_SECRET=긴_랜덤_값
BETTER_AUTH_URL=https://your-web.vercel.app
NEXT_PUBLIC_APP_URL=https://your-web.vercel.app
```

주의:

- `CARD_GAMES_ENABLED`는 설정하지 않는다. 값이 정확히 `true`일 때만 블랙잭/바카라의 서버 버전(game-server namespace, 관리자 API)이 켜진다. 기기 버전 테이블은 이 값과 상관없이 늘 열려 있다. 비어 있거나 `TRUE`, `1`, `yes` 같은 값은 모두 꺼짐으로 처리한다. `NEXT_PUBLIC_` 변수로 만들지 않는다.
- `GAME_TOKEN_SECRET`과 `NEXT_PUBLIC_GAME_SERVER_URL`은 카드 게임 서버 버전을 켤 때만 필요하다. 이미 넣어 두었다면 남겨 두어도 여섯 게임에는 영향이 없다. 지금의 web은 `NEXT_PUBLIC_GAME_SERVER_URL`을 읽지 않는다.

Function region:

- 휴면 서버 BK Derby의 출발 요청 하나는 한 transaction 안에서 여러 query를 차례로 보낸다. function과 DB 사이 왕복 지연이 query 수만큼 쌓이므로 function region을 DB 리전에 맞춘다.
- 운영 DB가 Neon `ap-southeast-1`(싱가포르)이므로 Vercel project 설정의 Functions 항목에서 Function Region을 Singapore(`sin1`)로 바꾼 뒤 다시 배포한다.

---

## 3. DB 초기화 순서 (휴면 서버 기능을 켤 때만)

BK Derby는 DB를 쓰지 않는다. 휴면 서버 기능을 켤 때 배포 DB connection string을 `DATABASE_URL`로 설정한 뒤 실행한다.

```bash
corepack pnpm db:migrate
```

- migration `0011`이 서버 싱글플레이 경마에 필요한 컬럼과 index를 만든다(`racing_tables.owner_user_id`, `racing_races.start_command_id`). 서버 경마 API를 쓰기 전에 먼저 적용한다.
- `0011`은 nullable 컬럼과 partial unique index를 추가만 하므로, 예전 버전이 돌고 있는 동안 먼저 적용해도 된다.
- seed는 필요 없다. DB에 말이 없으면 lineup은 코드에 있는 기본 마필로 보여 주고, 첫 포인트 레이스가 말을 DB에 넣는다. `seed:racing-main`은 예전 공유 테이블(`main`)과 말을 만드는 스크립트이며, 실행해도 해는 없다.

migration은 꺼져 있는 블랙잭/바카라 서버 버전의 테이블도 함께 만든다. 테이블 정의와 migration은 되살릴 수 있도록 남겨 둔 것이므로 지우지 않는다. 두 게임의 seed(`seed:blackjack-main`, `seed:baccarat-main`)는 기본 경로에서 실행하지 않으며, 스위치가 꺼져 있으면 실행해도 거부된다.

---

## 4. 배포 후 smoke 확인

최소 확인 (BK Derby):

```text
1. / shows "Player points" and the daily reward; claiming adds 1,000 points
2. /racing/bk-derby shows the lineup; an empty slip runs a practice race
3. a start with tickets counts down for 10 seconds (3 seconds with start beeps when the Countdown toggle is on 3초), runs the race, and adds the payout to the balance only after the last horse finishes
4. reloading mid-race resumes the replay without showing the result early
5. /manifest.webmanifest loads, and the browser offers to install the app (Chrome: Install app button or menu; iPhone Safari: Share → Add to Home Screen)
6. after the first visit, turning the network off and reopening /racing/bk-derby still opens the game and runs a race
7. / lists four games, BK Derby, BK Underground, BK BMX, and BK Slalom, while blackjack and baccarat are hidden; the balance on / matches the race screen, the BK Underground screen, the BK BMX screen, and the BK Slalom screen
8. /blackjack and /baccarat redirect to /, online and offline
9. /underground: pick a winner in one or more bouts and start the night; each result, the slip's outcome, and the payout appear only as the bouts finish on screen, and the skip button shows every result at once
10. offline, /underground still opens and plays a night, with a flag beside every fighter's name
11. /bmx: pick a rider and a stake and press 출발; the gate call plays, the race runs, and the result, the bet's outcome, and the payout appear only when the last rider is in on screen
12. /bmx: 결과로 건너뛰기 during a race shows the result and the payout at once, and afterwards the balance on /bmx matches the balance on /
13. offline, /bmx still opens and runs a race
14. /slalom: pick 레드 or 블루 and a stake and press 출발; the start signal plays, both riders race, and the result, the bet's outcome, and the payout appear only when the winner crosses the line on screen, and the recent-results strip and streak take the race in at the same moment
15. /slalom: 결과로 건너뛰기 during a race shows the result and the payout at once, and afterwards the balance on /slalom matches the balance on /
16. offline, /slalom still opens and runs a race
17. /auth redirects to /, and /api/admin/blackjack/tables/main/pause returns 404 (the card games' server side stays off)
```

휴면 서버 기능을 켰다면 추가로 `/api/racing/solo`가 게스트에게 `viewer: null`을 돌려주고, 로그인한 사용자에게도 user id나 email을 담지 않는지 확인한다.

---

## 5. Game server (카드 게임 서버 버전을 켤 때만)

여섯 게임만 운영할 때는 game-server를 배포하지 않아도 된다. 이미 Render에 떠 있는 service는 카드 게임 서버 버전이 꺼져 있으면 health check에만 응답하므로, 삭제하거나 suspend해도 여섯 게임에는 영향이 없다. 남겨 두면 `render.yaml`의 `autoDeployTrigger: commit` 때문에 `packages/**` 등이 바뀔 때마다 다시 build된다.

카드 게임 서버 버전을 되살리는 절차와 검증은 `docs/archive/card-games/00_INDEX.md`를 따른다. web에는 소켓 client가 없으므로 먼저 서버 버전의 web 코드를 되돌려야 한다. game-server와 web에 같은 `CARD_GAMES_ENABLED=true`를 넣어야 하고, web은 재배포가 필요하다.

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

이때 web에는 `CARD_GAMES_ENABLED=true`, `GAME_TOKEN_SECRET`, `NEXT_PUBLIC_GAME_SERVER_URL`을 추가한다. `NEXT_PUBLIC_GAME_SERVER_URL`에는 socket namespace를 붙이지 않는다. 되돌린 frontend socket client가 namespace를 붙인다.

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

- BK Derby는 서버 상태가 없고 정적 파일만 내려받으므로 cold start나 DB 복귀를 기다릴 일이 없다. 설치 뒤에는 service worker가 캐시에서 연다.
- 포인트는 사용자 기기의 브라우저 저장소에만 있다. 서버에서 백업하거나 복구할 수 없다.
- 카드 게임 서버 버전은 single instance 기준이다.

운영 규모가 커질 때 필요한 후속 작업:

- structured logging/error monitoring
- DB backup/restore runbook
- production admin authorization hardening
- 카드 게임 서버 버전을 켤 경우: Socket.IO Redis adapter, multi-instance table state ownership strategy, graceful shutdown and in-flight round recovery policy
