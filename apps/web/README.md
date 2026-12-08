# BK Games Web

Next.js app for BK Games: BK Derby, BK Underground, BK BMX, BK Slalom, blackjack, and baccarat. The workspace package is named `web` and lives in the `bk-games` repository.

This app owns the lobby, the BK Derby race screen, the BK Underground screen, the BK BMX screen, the BK Slalom screen, the blackjack and baccarat tables (hidden for now; see [Blackjack And Baccarat Tables](#blackjack-and-baccarat-tables)), the on-device store they share, and the PWA (manifest and service worker). No game needs an account or a server: points, tickets, table seats, and history stay in the browser on the device, and the installed app plays offline.

The app also keeps the dormant server features: Better Auth and its screens, the server BK Derby route handlers under `/api/racing/solo`, `POST /api/game-token` for the card-game sockets, and the blackjack admin API. They still build, but nothing in the app calls them.

## Current Routes

| Route | Purpose |
|---|---|
| `/` | Lobby: a top bar with the install button, one card with the device's points, daily reward, and coupon box, and the listed games |
| `/racing/bk-derby` | BK Derby race screen |
| `/underground` | BK Underground fight nights |
| `/bmx` | BK BMX races |
| `/slalom` | BK Slalom snowboard duels |
| `/blackjack` | Blackjack table; hidden for now, redirects to `/` (`next.config.ts`) |
| `/baccarat` | Baccarat table; hidden for now, redirects to `/` (`next.config.ts`) |
| `/lobby` | Legacy redirect to `/` |
| `/auth` | Redirects to `/` (`next.config.ts`); sign-in is hidden |

The lobby, the BK Derby, BK Underground, BK BMX, and BK Slalom screens, and both tables are static pages, and none of these routes needs an account.

While a route loads, it shows the app icon spinning like a tossed coin over the lobby's paper, with the BK Games wordmark and the page's name (`src/app/_loading/route-loading-shells.tsx`); with reduced motion the icon stands still.

## Device Store

`src/lib/device-store.ts` keeps one `localStorage` document, `bk-games:device:v1`, for every game: the shared points and daily reward, both card tables, BK Underground's league and nights, BK BMX's and BK Slalom's races, and BK Derby's races, horse records, and the picks bought for the next race. Every change takes the Web Lock `bk-games:device`, re-reads the document, and writes it once, so two tabs never spend the same points and a bet is never saved apart from its points. Other tabs hear about changes through the `storage` event. The first read carries BK Derby's earlier document, `bk-games:bk-derby:v1`, over, and the first write removes it. The document's rules live in `packages/shared/src/device-local.ts`.

The daily reward, 1,000 points per Korea-time day, is shared by every game and can be claimed on the lobby, the race screen, the BK Underground screen, the BK BMX screen, the BK Slalom screen, or either table (`src/lib/use-device-daily-reward.ts` on the BK Underground, BK BMX, and BK Slalom screens and the tables). The lobby also takes coupon codes (`redeemDeviceCoupon` in `src/lib/device-store.ts`): a code adds its points every time it is redeemed, and BK99 adds 10,000.

## BK Derby Screen

`/racing/bk-derby` is single-player. The player fills a ticket slip and presses start, and the race runs on this page:

- Daily reward button
- The next race's card: each horse's odds, popularity, running style, last five finishes, and record
- Tipsters: `buyLocalDerbyTip` in `src/lib/bk-derby-local.ts` buys a tipster's pick for the next race, and a bought pick can go on the slip as any ticket type
- Ticket slip for the seven ticket types, up to ten tickets per race, with the stake limits from the on-device engine
- Start button: `startLocalDerbyRace` in `src/lib/bk-derby-local.ts` places the tickets, settles the race, and returns its seed
- Countdown toggle by the start button: ten seconds, or three for a quick start (`countdown-preference.ts` keeps the choice in `bk-games:bk-derby:countdown`)
- Track that replays the race from that seed and its stored finish times, after the race's countdown. Over ten seconds the soundtrack's intro plays at 1.4x, so its race theme lands on the start; over three, `start-beeps.ts` sounds start beeps with Web Audio and the soundtrack comes in at its race theme. The race plays at 1.2x
- Result board that fills in as horses cross the line and stays through the result, then clears before the next race; on a phone it waits for the last horse, and the status bar shows the first three meanwhile
- Race history and ticket history from the device; tapping a past race opens its finish: each horse's time and its gap to the horse just ahead
- Balance that holds back a payout until the race finishes on screen

`src/lib/bk-derby-local.ts` runs the rules in `packages/shared/src/racing-local.ts`, which returns the same types and error codes as the server's HTTP contract, and saves the result through the device store. Practice races run on the next race's card with a seed drawn in the browser and touch no points.

The race model is in the [repository README](../../README.md#race-model).

## BK Underground Screen

`/underground` plays five bouts a night on the device (`src/app/underground/`):

- Match tab: the night's five bouts with portraits, flags, records, ranks, and streaks; the odds buttons fill a slip of one to five picks, with stake chips, the combined odds, and the payout if every pick wins. On a phone the slip docks at the bottom.
- Start: `startLocalUndergroundNight` in `src/lib/bk-underground-local.ts` places the slip, plays and settles every bout, and returns the night with its seed.
- Live night: an SVG arena per bout (`arena.tsx`), drawn from the bout's public timeline (`bout-playback.ts`) with Korean commentary (`underground-commentary.ts`); a ring switcher across the five bouts, a slip tracker, "결과 바로 보기" to skip to the results, and a results board with replays. No HP is drawn anywhere.
- Fighters and history tabs: all forty fighters in league order, and the last 30 nights, every bout replayable from its seed (`replay-dialog.tsx`).
- Balance and records that hold back a payout and the night's results until they happen on screen

`src/lib/bk-underground-local.ts` runs `packages/shared/src/underground-local.ts` inside the device store. The flags in `public/underground/flags/` are from flag-icons 7.6.0 (MIT, license in the same folder). The design is in [docs/22_BK_UNDERGROUND_DESIGN.md](../../docs/22_BK_UNDERGROUND_DESIGN.md), and the fight night model in the [repository README](../../README.md#fight-night-model).

## BK BMX Screen

`/bmx` races eight riders on the device (`src/app/bmx/`):

- Header: the device's points, the daily reward, a sound toggle, and 홈. Sound stays off until it is turned on; `bmx-audio.ts` makes the crowd, the gate lights' beeps, and crash thuds with Web Audio, with no sound files.
- Race card (`bmx-client.tsx`): the race number and its state, the pick line with the rider's odds and what the stake pays back, the stakes 구경만, 100, 500, and 1,000, 출발, 다시 보기, 결과로 건너뛰기, and the race's seed and start gates once it has run.
- Track feed: `bmx-stage.tsx` turns the clock into a scene every animation frame, the gate call and then the race on the engine's playback plan, and `bmx-renderer.ts` draws it on a canvas: the dusk track, the start gate, the riders and their crashes, the commentary bar and callouts, a crash camera for crashes off screen, the timing graphics and minimap, the result board, and the track profile under the feed.
- Riders (`bmx-riders.tsx`): the eight riders with their stat bars, odds, and win and crash rates from the 400 practice races; tapping one picks it, and tapping the picked rider again unpicks it. During a race the list follows the order on track, with each rider's live line.
- Commentary (`bmx-feed.tsx`, with the Korean lines from `bmx-commentary.ts`): every mistake, crash, pass, and finish so far, newest first.
- Start: `startLocalBmxRace` in `src/lib/bk-bmx-local.ts` places the bet, runs and settles the race, and returns its record. The result line and the payout in the balance wait until the last rider is in on screen (`finishedAt`), and 결과로 건너뛰기 calls `revealLocalBmxRace` to show them at once. A reload mid-race picks the playback up where it is, and a race that finished before the page opened stays off the track.
- 다시 보기 plays the last race again from its seed with a short gate call. It plays on the screen only and changes nothing on the device.
- Type: Barlow Condensed for the timing graphics, self-hosted with `next/font` (`bmx-fonts.ts`) so it also works offline; Korean text uses the device's own fonts. The page has the light BK Games look only (`bmx.module.css`, `bmx-stage.module.css`).

`src/lib/bk-bmx-local.ts` runs `packages/shared/src/bmx-local.ts` inside the device store. The design is in [docs/23_BK_BMX_DESIGN.md](../../docs/23_BK_BMX_DESIGN.md), and the race model in the [repository README](../../README.md#bmx-race-model).

## BK Slalom Screen

`/slalom` races two snowboarders down mirrored red and blue courses on the device (`src/app/slalom/`):

- Header: the device's points, the daily reward, a sound toggle, and 홈. Sound stays off until it is turned on; `slalom-audio.ts` makes the start beeps, the carving, the crowd, and the finish horn with Web Audio, with no sound files.
- Race card (`slalom-client.tsx`): the race number and its state, 레드 and 블루 at x1.97 (the left and right courses), the stakes 구경만, 100, 500, and 1,000, what the stake pays back, 출발, 다시 보기, 결과로 건너뛰기, and the race's seed once it has run. The result line reads 적중! with the points won, 낙첨 with the stake, or for 구경만 just 적중! or 아쉽네요.
- Course view: `slalom-stage.tsx` turns the clock into a scene every animation frame, the start signal and then the race on the engine's playback plan, and `slalom-renderer.ts` draws it on a canvas with the art in `slalom-art.ts`: a chase camera over the slope, the gates, carve trails and skid marks, spray, the start house and its lights, and the finish gantry with the timing board. HTML over the canvas holds the clock, the split box with the gap beside the side behind, the lane labels with 내 픽, English callouts over the riders, the start-signal plate, the rate during slow motion and fast-forward, and the result board.
- Recent results: the last 20 revealed races as red and blue dots, each side's wins, and the current streak ("레드 3연승 중") with its dots underlined, from the view's `recent`; a race joins only once its result is shown.
- Commentary (`slalom-feed.tsx`, with the Korean lines from `slalom-commentary.ts`): the start reactions, splits, mistakes, falls, disqualifications, and the finish so far, newest first.
- Start: `startLocalSlalomRace` in `src/lib/bk-slalom-local.ts` places the bet, runs and settles the race, and returns it with the result held back. The screen plays the stored race from `loadLocalSlalomReplay`; the result line, the payout in the balance, and the recent strip wait until the winner crosses the line on screen (`finishedAt`), and 결과로 건너뛰기 calls `revealLocalSlalomRace` to show them at once. A reload mid-race picks the playback up where it is, and a race that finished before the page opened stays off the course.
- 다시 보기 plays the last race again from its seed after a one-second start signal. It plays on the screen only and changes nothing on the device.
- Type: Barlow Condensed for the timing graphics and callouts, self-hosted with `next/font` (`slalom-fonts.ts`) so it also works offline; Korean text uses the device's own fonts. The page has the light BK Games look only (`slalom.module.css`, `slalom-stage.module.css`).

`src/lib/bk-slalom-local.ts` runs `packages/shared/src/slalom-local.ts` inside the device store. The design is in [docs/24_BK_SLALOM_DESIGN.md](../../docs/24_BK_SLALOM_DESIGN.md), and the race model in the [repository README](../../README.md#slalom-race-model).

## Blackjack And Baccarat Tables

Both tables are hidden from players for now. The lobby leaves them out (`hidden` in `src/app/_home/game-list.tsx`), `next.config.ts` redirects `/blackjack` and `/baccarat` to `/`, and `public/sw.js` caches neither their pages nor the card faces. Undoing those three changes brings them back. Everything below is unchanged and still builds.

The table screens (`src/app/blackjack/blackjack-table-client.tsx`, `src/app/baccarat/baccarat-table-client.tsx`) are the ones the game server's sockets used to feed. Their hooks, `use-blackjack-table.ts` and `use-baccarat-table.ts`, now run each command on the device and hand the screens the same socket-contract shapes:

- `src/lib/blackjack-local.ts` and `src/lib/baccarat-local.ts` run the engines in `packages/shared/src/blackjack-local.ts` and `packages/shared/src/baccarat-local.ts` inside the device store, with `crypto.getRandomValues` for the shuffle.
- A command returns the steps the server would have sent, each with its time. `src/lib/step-player.ts` plays them at the server's pace, then the hook reads the stored table back.
- A hook runs one command at a time and drops a click made while steps are still playing.
- Blackjack has a Deal button, which stands in for the server's betting timer. Baccarat deals as soon as a bet is placed, and Deal without bet plays a round to follow the roads.

The table model is in the [repository README](../../README.md#card-table-model).

## Install And Offline

- `src/app/manifest.ts` is the web app manifest; the icons are in `public/icons`, with `src/app/favicon.ico` and `src/app/apple-icon.png`.
- `public/sw.js` is the service worker. It caches the lobby, BK Derby, BK Underground, BK BMX, and BK Slalom pages with every `/_next` file they reference (the self-hosted fonts of BK BMX and BK Slalom included), plus the racing art and audio and the fighters' flags under `/underground/flags`, and answers page loads network first with a three-second fallback to the cache. Each page it caches at install must answer 200, since a redirect fails the install, so a hidden page has to leave `SHELL_PAGES` too.
- `src/app/_pwa/service-worker-registration.tsx` registers it as `/sw.js?v=<build>` in production builds only, with the per-build version from `next.config.ts`, so each deploy installs a fresh cache. In development it removes any leftover worker.
- `src/app/_home/install-app-button.tsx` puts Install app in the lobby's top bar: it opens the browser's install prompt where there is one, and shows the Share-menu steps on iPhone Safari.

When a game loads new art, audio, or card faces, add them to `SHELL_ASSETS` in `public/sw.js` so they are cached at install; other files under `/racing/`, `/cards/`, and `/underground/` are cached the first time they load.

## Local Development

From the repository root:

```bash
corepack pnpm --filter web dev
```

Default URL:

```text
http://localhost:3000
```

Per repository rules, dev server start/stop/restart is manual.

The service worker registers only in production builds. To try install and offline play, build and start the app:

```bash
corepack pnpm --filter web build
```

```bash
corepack pnpm --filter web start
```

## Validation

From the repository root:

```bash
corepack pnpm --filter web typecheck
corepack pnpm --filter web lint
corepack pnpm --filter web build
```

The on-device engines are tested in `packages/shared`:

```bash
corepack pnpm --filter @bk-games/shared test
```

## Runtime Dependencies

No game needs a database, environment variables, or the game server. The database client and Better Auth are created on first use, so the app builds and serves every game without `DATABASE_URL` or `BETTER_AUTH_SECRET`.

The dormant server features need PostgreSQL and the auth settings: Better Auth, the server wallet and daily reward, and the `/api/racing/solo` route handlers. `CARD_GAMES_ENABLED` now gates only the card games' server side: unless it is exactly `true`, `src/proxy.ts` answers the blackjack admin API with 404. The tables do not depend on it. The app no longer has a socket client, so playing the server versions again also means restoring the socket hooks, as `docs/archive/card-games/00_INDEX.md` describes.

## Vercel Notes

The Vercel project root should be `apps/web`.

The repository's `.vercelignore` leaves the game server and the docs out of the upload. It must keep `packages/game-engine`: `packages/shared` imports its card rules, and the web app does not build without it.

No game needs environment variables, so every deployment, previews included, serves the same games.

The dormant server features need these if they are turned back on:

```text
DATABASE_URL
BETTER_AUTH_SECRET
BETTER_AUTH_URL or NEXT_PUBLIC_APP_URL
```

The server versions of the card games also need `CARD_GAMES_ENABLED=true` and `GAME_TOKEN_SECRET`, plus `NEXT_PUBLIC_GAME_SERVER_URL` for the restored socket hooks. `NEXT_PUBLIC_GAME_SERVER_URL` should be the game-server origin only, without a Socket.IO namespace.

Each deployment origin keeps its own browser storage, so points on a preview URL do not carry over to production.
