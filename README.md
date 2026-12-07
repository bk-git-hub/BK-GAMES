# BK Games

BK Games is a set of single-player games played with free points: BK Derby horse racing, BK Underground fight nights, blackjack, and baccarat. There is no sign-up: the player opens the app, claims the day's free points, and plays. Every game runs on the device, and all four share one wallet there. BK Derby locks in the tickets, draws the race seed only afterwards, decides the finish order with a deterministic simulation, settles every ticket, and replays the same simulation as the race animation. BK Underground does the same for five bouts a night between fighters whose stats stay hidden, priced from their public records alone. Blackjack and baccarat deal from a shoe shuffled on the device, with the rules, pacing, and table screens of the earlier real-time server. The app installs as a PWA and plays offline.

Blackjack and baccarat are hidden from players for now: the lobby lists only BK Derby and BK Underground, `/blackjack` and `/baccarat` redirect to it, and the offline cache leaves them out. Their tables, engines, and tests stay in the repository.

Points are free and have no cash value. There is no way to deposit, withdraw, exchange, or transfer them.

The repository and its workspace packages are named `bk-games` (`@bk-games/db`, `@bk-games/shared`, `@bk-games/game-engine`).

## What This Project Is

BK Games is a portfolio-scale full-stack project focused on deterministic game logic and point-wallet correctness.

- Free points only
- No cash deposits or withdrawals
- No point exchange, point transfer, or marketplace
- Fictional horses and fighters only
- No account: points, tickets, table seats, and history stay in the browser on the device
- Installable PWA that plays offline
- Idempotent, all-or-nothing commands with integer payout math

The core loop is simple: open the app, claim the daily free points, and pick a game. In BK Derby, add tickets to the slip, press start, watch the countdown (ten seconds, or three with the quick start) and the race, and see the tickets settle as the last horse crosses the line; practice races need no points. In BK Underground, pick winners in one to five of the night's bouts on one slip, start the night, and watch the five bouts at once; the slip pays the product of its odds only if every pick wins. At the blackjack table, take a seat, bet, press Deal, and play the hand against the dealer. At the baccarat table, bet on Player, Banker, or Tie and watch the cards turn one by one.

The repository also keeps the earlier server versions of these games: Better Auth accounts, a PostgreSQL wallet and ledger, Next.js route handlers for BK Derby, and the NestJS real-time server for blackjack and baccarat. They still build, but the app does not use them; see [Dormant Server Features](#dormant-server-features).

## Screenshots

| BK Derby |
|---|
| <img src="./docs/screenshots/readme/bk-derby.png" alt="BK Derby racing screen" width="640" /> |

Screenshots are local development snapshots.

## Product Surfaces

| Route | Purpose |
|---|---|
| `/` | Lobby: the device's points and daily reward, the listed games, and an install button or install steps |
| `/racing/bk-derby` | BK Derby screen: track, daily reward, ticket slip and start button, race history, horse records, and ticket history |
| `/underground` | BK Underground: the night's five bouts and the slip, the live arena with a ring switcher and commentary, the results, the 40-fighter roster, and replays of the last 30 nights |
| `/blackjack` | Hidden for now: redirects to `/` (`apps/web/next.config.ts`). Blackjack table: seven seats, chips, Deal, player actions, the dealer's turn, result review, and the table's event feed |
| `/baccarat` | Hidden for now: redirects to `/`. Baccarat table: Player, Banker, and Tie bets, card-by-card reveals, the roads, and recent rounds |
| `/lobby` | Legacy redirect to `/` |
| `/auth` | Redirects to `/`; sign-in is hidden |

None of these pages needs an account.

## Tech Stack

| Area | Stack |
|---|---|
| Web app | Next.js 16, React 19, TypeScript, App Router, React Compiler, Cache Components; static pages, with every game running in the browser |
| Offline and install | Web app manifest and a hand-written service worker (`apps/web/public/sw.js`) |
| Styling and UI | Tailwind CSS 4, Base UI, shadcn/ui primitives |
| Device storage | One `localStorage` document for every game, changed under a Web Lock |
| Race simulation | Deterministic seeded TypeScript model in `packages/shared`, run once to settle and again to animate |
| Fight simulation | Deterministic seeded TypeScript model in `packages/game-engine`, run once to settle each night and again to replay each bout |
| Card rules | Blackjack and baccarat rules in `packages/game-engine`, run on the device by table engines in `packages/shared` |
| Card-game server | NestJS 11, Socket.IO 4, for the dormant server versions of blackjack and baccarat |
| Dormant server stack | PostgreSQL 17, Drizzle ORM, node-postgres, Better Auth (email and password), JOSE-issued game tokens for the card-game sockets |
| Monorepo | pnpm 10 workspaces, Turbo 2 |
| Local infra | Docker Compose PostgreSQL |
| Quality gates | TypeScript typecheck, ESLint, Jest game-server tests, Vitest and Node test-runner package tests, PostgreSQL smoke scripts |

## BK Derby Features

- Six fictional horses, and race numbers that count up on the device.
- A daily reward of 1,000 points per Korea-time day, shared by every game and claimed on the lobby, the race screen, or either card table.
- No schedule and no ticket window. The player starts each race: a ten-second countdown, then the race, which must finish inside 50 seconds, then ten seconds of result. The soundtrack's 14-second intro plays at 1.4x over the countdown, so its race theme lands on the start, and the race plays at 1.2x.
- A quick start for players who would rather not wait: the Countdown toggle by the start button picks three seconds instead of ten. The quick countdown sounds start beeps, three short low ones and a long high one as the gates open, and the soundtrack comes in at its race theme. The toggle is a setting for the browser (`bk-games:bk-derby:countdown`), and each race stores the countdown it ran with.
- Up to ten tickets per race, of the seven types below. Each ticket stakes 100 to 6,000 points, and the slip's total must fit the balance. A slip that breaks a rule is refused whole.
- Fixed multipliers. Each multiplier is the inverse of the ticket's chance in an evenly matched field, times a 90% payout rate. It is stored on the ticket as an integer numerator and denominator, and payouts use integer math.
- Practice races, which cost nothing and are not recorded.
- Recent race history, per-horse records, and ticket history on the race screen; the device keeps the latest 50 races. Tapping a past race shows its finish again: each horse's time and its gap to the horse just ahead.
- No spoilers: the payout, the ticket results, and the race's place in history appear only once the race finishes on screen, including after a reload mid-race.

| Ticket | Picks | Wins when | Multiplier with six horses |
|---|---|---|---|
| `WIN` | 1 | The horse finishes first | 5.4x |
| `PLACE` | 1 | The horse finishes in the top two (top three in a field of eight or more) | 2.7x |
| `QUINELLA` | 2 | Both horses finish in the top two, in either order | 13.5x |
| `EXACTA` | 2 | The horses finish first and second in the chosen order | 27x |
| `QUINELLA_PLACE` | 2 | Both horses finish in the top three | 4.5x |
| `TRIO` | 3 | The three horses fill the top three, in any order | 18x |
| `TRIFECTA` | 3 | The horses finish first, second, and third in the chosen order | 108x |

## BK Underground Features

- Forty fictional fighters from 22 countries, each with a ring name, a real name, a flag beside the name (from [flag-icons](https://github.com/lipis/flag-icons), MIT), a background, and a build. Their stats and traits stay hidden, and some of them fight nothing like they look.
- Five bouts a night, all at once, with the strongest pairing as the main event. A bout is three 20-second rounds and ends by KO, TKO, or a three-judge decision. Each night opens with an eight-second walkout and keeps its results up for ten seconds.
- One slip per night with one to five picks, staking 100 to 6,000 points. It pays the stake times the product of the picked odds, rounded down once, and only if every pick wins.
- Odds from public records alone. Every fighter starts on the same Elo rating, so a first bout pays x2.00 either way. The odds are the fair price of the ratings' win chance, read on a wider scale than the ratings move on, so that backing every favourite or every underdog returns about the stake. There is no house margin; odds run from x1.10 to x15.00 and are fixed when the night is booked.
- No HP bar or number anywhere. The arena shows strikes, combos (one-two, one-two-hook, uppercuts) with a hit counter, blocks, knockdowns, stumbles, taunts, and fouls with Korean ring commentary, and a fighter's condition shows only in how they move.
- No spoilers: each bout's result appears when that bout ends on screen, the slip's outcome and payout when its first miss or its last pick ends, and the new records once the night's results come down. A skip button shows every result at once.
- Records with no season reset: wins, losses, KO wins, streaks, the last ten opponents, and a league ranking across all forty fighters.
- Every bout of the last 30 nights replays from its seed, with pause, seek, and 1x/2x/4x speeds.

## Blackjack Features

- The earlier server's main-table rules: six decks shuffled fresh every round, the dealer stands on soft 17 and checks for blackjack under an ace or a ten-value card, blackjack pays 3:2, and there is no insurance or even money.
- Hit, stand, double on the first two cards, late surrender, and split up to four hands, including any two ten-value cards. Split aces take one card each and are not split again, and there is no double after a split.
- Seven seats, as many of them as the player wants. Each seat's opening bet is 100 to 6,000 points, and with doubles and splits a seat's bets stay within 24,000 points and the player's within 42,000.
- The player presses Deal once the bets are in, where the server's betting timer used to deal. There is no turn timer: the table waits for each decision.
- Dealt at the server's pace, one card every 650 ms and one dealer step every 750 ms, then 6.5 seconds of result review before the next bets. Seats stay taken between rounds and visits.

## Baccarat Features

- The earlier server's main-table rules: an eight-deck shoe with the cut card at 75%, a fresh shoe when it runs low, and the standard third-card rules.
- One bet per round on Player, Banker, or Tie, from 100 to 6,000 points. Player pays 1:1, Banker 0.95:1, and Tie 8:1; Player and Banker bets push on a tie.
- No betting window: placing a bet deals the round. A round can also be dealt without a bet, to follow the roads before betting.
- Revealed at the server's pace: a short pause after the bet, then 1.5 seconds per card and five seconds of result.
- Big road, bead plate, and recent results from the last 72 rounds, kept on the device with the shoe.

## Planned Work

- Add BK Underground highlight reels: up to 20 seconds of a bout's key moments, so a player who backed several bouts can watch one in full and catch up on the rest ([backlog](./docs/22_BK_UNDERGROUND_DESIGN.md)).
- Add an automated web test suite. Its `test` script is a placeholder; the on-device engines are covered by `packages/shared` tests.
- Add blackjack and baccarat table screenshots to this README.
- Add runtime schema validation for the Socket.IO payloads of the dormant card-game server, whose gateways validate them by hand.

## Architecture

```text
apps/web
  Next.js app: the lobby, the BK Derby and BK Underground screens, the blackjack and baccarat
  tables, the device store they share, the PWA manifest and service worker, and the dormant
  auth pages and API route handlers.

apps/game-server
  NestJS + Socket.IO runtime for the dormant server versions of blackjack and baccarat, off by
  default. The live games do not use it.

packages/shared
  The on-device engines for BK Derby, BK Underground, blackjack, and baccarat and the device
  wallet they share,
  BK Derby's ticket rules, the deterministic race simulation and replay timeline, the BK Derby
  HTTP contract, and the card-game socket contracts, whose shapes the device tables reuse.

packages/db
  Drizzle schema, wallet ledger helpers, and the dormant server race transaction, ticket placement,
  settlement, seed scripts, and smoke scripts.

packages/game-engine
  Framework-free TypeScript game-logic modules with Vitest tests, including the blackjack and
  baccarat rules the device tables run and BK Underground's fighters, bout simulation, league,
  and odds. The race does not import this package.
```

Runtime dependencies in the browser:

```mermaid
flowchart LR
  Derby["BK Derby page"]
  Underground["BK Underground page"]
  Tables["Blackjack and baccarat pages"]
  DerbyStore["apps/web/src/lib/bk-derby-local.ts"]
  UndergroundStore["apps/web/src/lib/bk-underground-local.ts"]
  TableStores["apps/web/src/lib/blackjack-local.ts + baccarat-local.ts"]
  DeviceStore["apps/web/src/lib/device-store.ts"]
  Engines["packages/shared device-local + racing-local + underground-local + blackjack-local + baccarat-local"]
  Rules["packages/game-engine blackjack + baccarat rules, underground fights"]
  Storage["localStorage (device)"]
  Worker["Service worker cache"]

  Derby --> DerbyStore
  Underground --> UndergroundStore
  Tables --> TableStores
  DerbyStore --> DeviceStore
  UndergroundStore --> DeviceStore
  TableStores --> DeviceStore
  DeviceStore --> Storage
  DerbyStore --> Engines
  UndergroundStore --> Engines
  TableStores --> Engines
  Engines --> Rules
  Worker -. "serves pages, scripts, art, and cards offline" .-> Derby
  Worker -.-> Underground
  Worker -.-> Tables
```

The server is needed only to download the app. After the first visit, the service worker serves it from the cache.

## Race Model

The on-device engine in `packages/shared/src/racing-local.ts` is the source of truth for accepted tickets, the race seed, the finish order, and settlement. It is pure: it takes the stored state and returns the next state, and `apps/web/src/lib/bk-derby-local.ts` stores the result in the device document. Its responses use the same types and error codes as the server's HTTP contract (`packages/shared/src/racing-solo.ts`), so the race screen renders both the same way.

A start, step by step:

1. **Slip.** The race screen hands the slip and a `commandId` to the store. The store takes a Web Lock and re-reads the stored state, so two open tabs never spend the same points.
2. **Tickets.** `startRacingLocalRace` checks the request shape, returns the earlier race if this `commandId` already started one (and refuses the id if the tickets differ), then checks the slip's total against the balance and each ticket's stake limits, in the same order as the server. A slip that breaks a rule changes nothing.
3. **Seed.** Only after the tickets are fixed does the engine draw a random seed (`crypto.getRandomValues`). It runs `packages/shared/src/racing-simulation.ts` and keeps the first seed whose race finishes inside 50 seconds, drawing at most eight. If none does, the race is cancelled and every stake is refunded.
4. **Settlement.** The engine debits the stakes, marks each ticket won or lost with the rules in `packages/shared/src/racing-tickets.ts`, credits the payouts, and records the race. The store writes this new state once, so a start happens completely or not at all. The race's `finishedAt` is the moment its last horse crosses the line on screen.
5. **Replay.** The race screen rebuilds the same simulation timeline from the seed and plays it on a 100 ms clock: the countdown the race was started with, ten seconds or three, then the race.
6. **Result.** The screen holds the result back until the race finishes on screen. The balance it shows leaves out the pending payout, the race's tickets stay pending, and race history leaves the race out until its `finishedAt`. A reload mid-race resumes the replay instead of showing the result.

Practice races use the same simulation with a seed drawn in the browser. They touch no points and are not recorded.

The simulation is deterministic: the same seed always produces the same race, so the animation always matches the settled result.

## Fight Night Model

The on-device engine in `packages/shared/src/underground-local.ts` is the source of truth for the league, the nights, and the slips. The fighters, the bout simulation, the matchmaking, and the odds live in `packages/game-engine/src/underground`. Like the race engine, it is pure, and `apps/web/src/lib/bk-underground-local.ts` stores its result in the device document under the Web Lock.

1. **Card.** Each night is booked when the one before it starts: five matchups drawn from the standings, fewest bouts first and close in rating, with their odds fixed.
2. **Slip.** `startUndergroundLocalFight` checks the request, returns the earlier night for a retried `commandId` (and refuses the id if the slip differs), then checks the stake against the balance and the limits. A refused slip changes nothing and draws no seed.
3. **Seed and settlement.** Only then does the engine draw the seed. It simulates the five bouts, moves every record and rating, settles the slip, and books the next night, and the store writes all of it once.
4. **Replay.** The screen rebuilds each bout from the seed. The simulation hands out only a public timeline of what a spectator could see, so HP and stamina never reach the screen.
5. **Result.** The screen holds back each result, the slip's outcome, the payout in the balance, and the new records until their moment on screen; a reload resumes the replay.

## Card Table Model

The blackjack and baccarat engines in `packages/shared/src/blackjack-local.ts` and `packages/shared/src/baccarat-local.ts` are the source of truth for their tables. They deal and settle with the rules in `packages/game-engine`, and they answer in the game server's socket-contract types (`packages/shared/src/socket-events.ts`), so the server-era table screens render them unchanged. A hook replaces the socket on each page.

A command, step by step:

1. **Command.** A seat, bet, deal, or player action goes to the table's store (`apps/web/src/lib/blackjack-local.ts` or `apps/web/src/lib/baccarat-local.ts`) with a `commandId`. The store takes the device's Web Lock and re-reads the stored state.
2. **Rules.** The engine checks the command as the server did, with the same error codes. A refused command changes nothing, and a retried `commandId` changes nothing either.
3. **Automated phases.** Everything the server's timers did runs inside the command that starts it: the blackjack deal, and the dealer's turn and settlement after the last decision; the whole baccarat round, from the deal through the payout. The shoe is shuffled with `crypto.getRandomValues`. The store writes the result once, so the stored table rests only between rounds or on a player decision, and closing the page mid-round never loses a bet or a payout.
4. **Steps.** The command also returns every update the server would have sent, each with its time: the table snapshot, the table event, and the wallet update. `apps/web/src/lib/step-player.ts` plays them at the server's pace, then the page reads the stored table back, which also picks up a daily reward or another tab's change made meanwhile.

A reload during the animation shows the table where the round ends, without replaying the rest. The page runs one command at a time, as the server handled a socket's commands in order, and drops a click made while steps are still playing, since that click acted on a table that is already out of date.

## Wallet And Points

Every game's points live in one `localStorage` document, `bk-games:device:v1`, together with BK Derby's race history, BK Underground's league and nights, and both card tables. BK Derby's earlier document, `bk-games:bk-derby:v1`, is read once and carried over with its points, reward date, and races; the first write removes it. The rules stay conservative:

- The daily reward creates free points for play: 1,000 points per Korea-time day, claimable once per day, shared by every game.
- Every change re-reads the stored document inside a Web Lock and writes the new document once, so tabs cannot interleave and a change is never half applied. A bet and the points it spends are always saved together.
- A race start validates the whole slip, draws the seed, and settles in one change, and so does a BK Underground night. A blackjack or baccarat command runs its automated phases in one change too.
- Commands are idempotent by `commandId`: a retried start or bet returns the earlier result and charges once.
- Cancellation refunds use the stake stored on the ticket.
- A damaged race history, league, or table starts over on its own, and the points survive it.
- Nothing about the wallet is sent anywhere.

The device is the only authority, so a player can edit their own points in browser storage. The points are free, have no value, and never leave the device, so there is nothing to protect. Clearing the site's data or changing devices starts over at zero.

The app asks the browser to keep this storage persistent, which installed apps are usually granted. If storage is blocked, as in some private windows, the games still run from memory until the page closes.

The server wallet and ledger in `packages/db` keep their stricter rules (one database transaction per point mutation, idempotency keys, append-only ledger rows); see [WALLET_TRANSACTIONS.md](./WALLET_TRANSACTIONS.md). No live game uses them.

## Install And Offline

The app is an installable PWA. `apps/web/src/app/manifest.ts` describes it, and `apps/web/public/sw.js` caches it:

- The lobby, BK Derby, and BK Underground pages are cached at install together with every `/_next` file they reference, plus the racing art and audio and the fighters' flags. A page is stored only once its files are cached, so a cached page always opens offline. An install-time page must answer 200, so the hidden card tables, which redirect, and their card faces are left out.
- Page loads try the network first and fall back to the cache after three seconds or on failure. An uncached page redirects to the lobby offline.
- The app registers the worker as `/sw.js?v=<build>`, with a version that changes on every build, so each deploy installs a fresh cache. Racing art, audio, and flags live in a separate cache and are revalidated with conditional requests rather than downloaded again.
- Audio byte ranges are served from the cached file, which Safari needs to play the race music offline.
- The lobby shows an Install app button where the browser offers an install prompt, and the Share-menu steps on iPhone Safari.

The worker registers only in production builds.

## Dormant Server Features

These stay in the repository and still build, but the app no longer uses them:

- Better Auth accounts. `/auth` redirects to `/`, and the lobby shows no sign-in.
- The server BK Derby: the route handlers under `apps/web/src/app/api/racing/solo`, `apps/web/src/lib/racing-solo.ts`, and `packages/db/src/racing-solo.ts`, which place tickets, draw the seed, and settle in one PostgreSQL transaction.
- The server wallet, ledger, and daily reward in `packages/db`.
- The server versions of blackjack and baccarat: the NestJS game server's socket namespaces, their settlement in `packages/db`, the game-token route, and the blackjack admin API, off unless `CARD_GAMES_ENABLED=true`. The tables in the app do not depend on that switch.

The database client and Better Auth are created on first use, so the web app builds and serves every game without `DATABASE_URL` or `BETTER_AUTH_SECRET`.

## Local Development

Install dependencies:

```bash
corepack pnpm install
```

Run the web app:

```bash
corepack pnpm --filter web dev
```

Every game needs only the web app: no database and no environment variables. The service worker registers only in production builds; to try install and offline play locally, run `corepack pnpm --filter web build` and `corepack pnpm --filter web start`.

The dormant server features need more. Create a `.env` file at the repository root from `.env.example`, replace the placeholder secrets, then start PostgreSQL and apply the migrations:

```bash
docker compose up -d postgres
corepack pnpm db:migrate
```

Start the game server (`corepack pnpm --filter game-server dev`) only to work on the server versions of the card games, which also need `CARD_GAMES_ENABLED=true`.

Default local URLs:

| Service | URL |
|---|---|
| Web | `http://localhost:3000` |
| Game server (dormant card-game server only) | `http://localhost:4000` |

Useful checks:

```bash
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm --filter game-server test
corepack pnpm --filter @bk-games/db smoke:wallet
corepack pnpm --filter @bk-games/db smoke:daily-reward
corepack pnpm --filter @bk-games/db smoke:racing-wallet
corepack pnpm --filter @bk-games/db smoke:racing-solo
```

Automated tests run in `apps/game-server` (Jest), `packages/game-engine` (Vitest), and `packages/db` and `packages/shared` (Node test runner). The `packages/shared` tests cover the on-device engines. For BK Derby: the daily reward's Korea-time day, refused slips that change nothing, idempotent retries, settlement and payouts, replay determinism, history timing, and parsing stored state. For blackjack and baccarat: dealing, player actions, splits, doubles, surrender, the dealer's turn, payouts, refused bets that change nothing, idempotent retries, server-paced steps, the shoe, and parsing stored tables. For the device document: the shared wallet and daily reward, carrying BK Derby's earlier document over, and a damaged table or race history starting over without losing the points. The web package has typecheck and lint coverage, while its `test` script does not yet run unit tests. Database smoke scripts require a configured PostgreSQL instance and matching schema state, and cover the dormant server wallet and server BK Derby.

## Documentation Map

| Document | Purpose |
|---|---|
| [AGENTS.md](./AGENTS.md) | AI agent working rules, scope reporting, and commit discipline |
| [ENGINEERING_LOG.md](./ENGINEERING_LOG.md) | Public engineering progress log |
| [AUTH_STRUCTURE.md](./AUTH_STRUCTURE.md) | Auth, session, and game-token architecture (dormant) |
| [WALLET_TRANSACTIONS.md](./WALLET_TRANSACTIONS.md) | Wallet ledger and transaction strategy, server and on-device |
| [apps/web/README.md](./apps/web/README.md) | Web app routes, validation commands, and deployment notes |
| [apps/game-server/README.md](./apps/game-server/README.md) | Dormant card-game server modules, socket namespaces, and environment |
| [docs/archive/card-games/00_INDEX.md](./docs/archive/card-games/00_INDEX.md) | Card-game specs and the runbook for turning their server versions back on |
| [docs/15_HORSE_RACING_BACKEND_SPEC.md](./docs/15_HORSE_RACING_BACKEND_SPEC.md) | Original BK Derby design spec for a shared, scheduled race, written before implementation. The live game is single-player, so its schedule, socket, and broadcast sections no longer apply |
| [docs/17_BACKEND_TECHNICAL_OVERVIEW.md](./docs/17_BACKEND_TECHNICAL_OVERVIEW.md) | Backend technical overview (Korean) |
| [docs/22_BK_UNDERGROUND_DESIGN.md](./docs/22_BK_UNDERGROUND_DESIGN.md) | BK Underground design: the night, bout rules, hidden stats, record-based odds, the parlay slip, and the backlog (Korean) |
| [docs/18_BACKEND_DEPLOYMENT_CHECKLIST.md](./docs/18_BACKEND_DEPLOYMENT_CHECKLIST.md) | Deployment checklist (Korean) |
| [docs/19_NEXT16_PPR_ADOPTION_PLAN.md](./docs/19_NEXT16_PPR_ADOPTION_PLAN.md) | Next.js 16 Cache Components and Partial Prerendering adoption plan (Korean) |
| [docs/21_PPR_FINAL_PERFORMANCE_REPORT.md](./docs/21_PPR_FINAL_PERFORMANCE_REPORT.md) | Partial Prerendering final performance report (Korean) |
| [docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md](./docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md) | Implementation decisions on idempotency, the ledger schema, refunds, private socket events, and stake limits (Korean) |
| [docs/06_POINT_WALLET.md](./docs/06_POINT_WALLET.md) | Early point-wallet policy draft (Korean), written before the racing build; its point amounts predate the current values |
| [docs/02_ARCHITECTURE.md](./docs/02_ARCHITECTURE.md) | Early monorepo architecture draft (Korean), written before the racing build |

## Portfolio Framing

BK Games demonstrates:

- Full-stack monorepo design across a Next.js frontend, a shared package for game rules and contracts, and a database package, with a NestJS real-time server kept for the dormant server versions of the card games.
- Three games moved from servers to the device with no account: BK Derby from a live multiplayer Socket.IO server, through server-authoritative single-player route handlers, to an on-device engine, and blackjack and baccarat from the Socket.IO server to on-device tables, each keeping its rules, contract types, error codes, and pacing.
- A deterministic seeded race model, so the animation and the settled result come from the same inputs, and a seed drawn only after the tickets are locked in.
- An on-device fight league with hidden fighter stats, odds from public records calibrated by simulation to carry no house margin, and a public event timeline that keeps HP off the screen.
- Wallet reasoning around idempotency, all-or-nothing commands, integer multipliers, settlement, and refund, on PostgreSQL and on the device (Web Locks, one document and one write per change), and a payout display that never runs ahead of the game on screen.
- An installable, offline PWA built on a hand-written service worker that never caches a page without the files it needs.
- Measured rendering work with Next.js 16 Cache Components and Partial Prerendering.
- AI-assisted development with explicit scope control, cross-thread coordination, and reviewable work units.
