# BK Derby

BK Derby is a single-player horse-racing simulation played with free points. There is no sign-up: the player opens the app, claims the day's free points, fills a ticket slip, and starts the race. The game runs on the device. It locks in the tickets, draws the race seed only afterwards, decides the finish order with a deterministic simulation, settles every ticket, and replays the same simulation as the race animation. It installs as a PWA and plays offline.

Points are free and have no cash value. There is no way to deposit, withdraw, exchange, or transfer them.

The repository and its workspace packages are named `bk-games` (`@bk-games/db`, `@bk-games/shared`, `@bk-games/game-engine`).

## What This Project Is

BK Derby is a portfolio-scale full-stack project focused on deterministic game logic and point-wallet correctness.

- Free points only
- No cash deposits or withdrawals
- No point exchange, point transfer, or marketplace
- Fictional horses only
- No account: points, tickets, and race history stay in the browser on the device
- Installable PWA that plays offline
- Idempotent, all-or-nothing race starts with integer payout math

The core loop is simple: open the app, claim the daily free points, add tickets to the slip, press start, watch the five-second countdown and the race, and see the tickets settle as the last horse crosses the line. Practice races need no points.

The repository also keeps an earlier server version of BK Derby (Better Auth accounts, a PostgreSQL wallet and ledger, and Next.js route handlers) and the card games. They still build, but the app does not use them; see [Dormant Server Features](#dormant-server-features).

## Screenshots

| BK Derby |
|---|
| <img src="./docs/screenshots/readme/bk-derby.png" alt="BK Derby racing screen" width="640" /> |

Screenshots are local development snapshots.

## Product Surfaces

| Route | Purpose |
|---|---|
| `/` | Lobby: the device's points and daily reward, the entry to BK Derby, and an install button or install steps |
| `/racing/bk-derby` | BK Derby screen: track, daily reward, ticket slip and start button, race history, horse records, and ticket history |
| `/lobby` | Legacy redirect to `/` |
| `/auth` | Redirects to `/`; sign-in is hidden |

None of these pages needs an account.

## Tech Stack

| Area | Stack |
|---|---|
| Web app | Next.js 16, React 19, TypeScript, App Router, React Compiler, Cache Components; static pages, with BK Derby running in the browser |
| Offline and install | Web app manifest and a hand-written service worker (`apps/web/public/sw.js`) |
| Styling and UI | Tailwind CSS 4, Base UI, shadcn/ui primitives |
| Card-game server | NestJS 11, Socket.IO 4, for blackjack and baccarat, which are off by default |
| BK Derby storage | `localStorage` on the device, changed under a Web Lock |
| Race simulation | Deterministic seeded TypeScript model in `packages/shared`, run once to settle and again to animate |
| Dormant server stack | PostgreSQL 17, Drizzle ORM, node-postgres, Better Auth (email and password), JOSE-issued game tokens for the card-game sockets |
| Monorepo | pnpm 10 workspaces, Turbo 2 |
| Local infra | Docker Compose PostgreSQL |
| Quality gates | TypeScript typecheck, ESLint, Jest game-server tests, Vitest and Node test-runner package tests, PostgreSQL smoke scripts |

## BK Derby Features

- Six fictional horses, and race numbers that count up on the device.
- A daily reward of 1,000 points per Korea-time day, claimed on the lobby or the race screen.
- No schedule and no ticket window. The player starts each race: a five-second countdown, then the race, which must finish inside 50 seconds, then ten seconds of result.
- Up to ten tickets per race, of the seven types below. Each ticket stakes 100 to 6,000 points, and the slip's total must fit the balance. A slip that breaks a rule is refused whole.
- Fixed multipliers. Each multiplier is the inverse of the ticket's chance in an evenly matched field, times a 90% payout rate. It is stored on the ticket as an integer numerator and denominator, and payouts use integer math.
- Practice races, which cost nothing and are not recorded.
- Recent race history, per-horse records, and ticket history on the race screen; the device keeps the latest 50 races.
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

## Planned Work

- Bring blackjack and baccarat to the same on-device, offline model.
- Add an automated web test suite. Its `test` script is a placeholder; the on-device engine is covered by `packages/shared` tests.
- Add runtime schema validation for the Socket.IO payloads of the dormant card games, which their gateways validate by hand.

## Architecture

```text
apps/web
  Next.js app: the lobby, the BK Derby screen and its on-device store, the PWA manifest and
  service worker, and the dormant auth pages and API route handlers.

apps/game-server
  NestJS + Socket.IO runtime for the card games, which are off by default. BK Derby does not use it.

packages/shared
  BK Derby's on-device engine and ticket rules, the deterministic race simulation and replay
  timeline, the BK Derby HTTP contract, and the card-game socket contracts.

packages/db
  Drizzle schema, wallet ledger helpers, and the dormant server race transaction, ticket placement,
  settlement, seed scripts, and smoke scripts.

packages/game-engine
  Framework-free TypeScript game-logic modules with Vitest tests. The race does not import this package.
```

Runtime dependencies on the race path:

```mermaid
flowchart LR
  Page["BK Derby page (browser)"]
  Store["apps/web/src/lib/bk-derby-local.ts"]
  Engine["packages/shared racing-local + racing-tickets + racing-simulation"]
  Storage["localStorage (device)"]
  Worker["Service worker cache"]

  Page --> Store
  Store --> Engine
  Store --> Storage
  Page --> Engine
  Worker -. "serves pages, scripts, art offline" .-> Page
```

The server is needed only to download the app. After the first visit, the service worker serves it from the cache.

## Race Model

The on-device engine in `packages/shared/src/racing-local.ts` is the source of truth for accepted tickets, the race seed, the finish order, and settlement. It is pure: it takes the stored state and returns the next state, and `apps/web/src/lib/bk-derby-local.ts` stores the result. Its responses use the same types and error codes as the server's HTTP contract (`packages/shared/src/racing-solo.ts`), so the race screen renders both the same way.

A start, step by step:

1. **Slip.** The race screen hands the slip and a `commandId` to the store. The store takes a Web Lock and re-reads the stored state, so two open tabs never spend the same points.
2. **Tickets.** `startRacingLocalRace` checks the request shape, returns the earlier race if this `commandId` already started one (and refuses the id if the tickets differ), then checks the slip's total against the balance and each ticket's stake limits, in the same order as the server. A slip that breaks a rule changes nothing.
3. **Seed.** Only after the tickets are fixed does the engine draw a random seed (`crypto.getRandomValues`). It runs `packages/shared/src/racing-simulation.ts` and keeps the first seed whose race finishes inside 50 seconds, drawing at most eight. If none does, the race is cancelled and every stake is refunded.
4. **Settlement.** The engine debits the stakes, marks each ticket won or lost with the rules in `packages/shared/src/racing-tickets.ts`, credits the payouts, and records the race. The store writes this new state once, so a start happens completely or not at all. The race's `finishedAt` is the moment its last horse crosses the line on screen.
5. **Replay.** The race screen rebuilds the same simulation timeline from the seed and plays it on a 100 ms clock: the five-second countdown, then the race.
6. **Result.** The screen holds the result back until the race finishes on screen. The balance it shows leaves out the pending payout, the race's tickets stay pending, and race history leaves the race out until its `finishedAt`. A reload mid-race resumes the replay instead of showing the result.

Practice races use the same simulation with a seed drawn in the browser. They touch no points and are not recorded.

The simulation is deterministic: the same seed always produces the same race, so the animation always matches the settled result.

The device is the only authority, so a player can edit their own points in browser storage. The points are free, have no value, and never leave the device, so there is nothing to protect. Clearing the site's data or changing devices starts over at zero.

## Wallet And Points

BK Derby's wallet lives in `localStorage` under `bk-games:bk-derby:v1`, and the rules stay conservative:

- The daily reward creates free points for play: 1,000 points per Korea-time day, claimable once per day.
- Every change re-reads the stored state inside a Web Lock and writes the new state once, so tabs cannot interleave and a change is never half applied.
- A race start validates the whole slip, draws the seed, and settles in one state change, so a start happens completely or not at all.
- Starts are idempotent by `commandId`: a retried start returns the same race and charges once.
- Cancellation refunds use the stake stored on the ticket.
- Nothing about the wallet is sent anywhere.

The app asks the browser to keep this storage persistent, which installed apps are usually granted. If storage is blocked, as in some private windows, the game still runs from memory until the page closes.

The server wallet and ledger in `packages/db` keep their stricter rules (one database transaction per point mutation, idempotency keys, append-only ledger rows); see [WALLET_TRANSACTIONS.md](./WALLET_TRANSACTIONS.md). BK Derby no longer uses them.

## Install And Offline

The app is an installable PWA. `apps/web/src/app/manifest.ts` describes it, and `apps/web/public/sw.js` caches it:

- The lobby and BK Derby pages are cached at install together with every `/_next` file they reference, plus the racing art and audio. A page is stored only once its files are cached, so a cached page always opens offline.
- Page loads try the network first and fall back to the cache after three seconds or on failure. An uncached page redirects to the lobby offline.
- The app registers the worker as `/sw.js?v=<build>`, with a version that changes on every build, so each deploy installs a fresh cache. Racing art and audio live in a separate cache and are revalidated with conditional requests rather than downloaded again.
- Audio byte ranges are served from the cached file, which Safari needs to play the race music offline.
- The lobby shows an Install app button where the browser offers an install prompt, and the Share-menu steps on iPhone Safari.

The worker registers only in production builds.

## Dormant Server Features

These stay in the repository and still build, but the app no longer uses them:

- Better Auth accounts. `/auth` redirects to `/`, and the lobby shows no sign-in.
- The server BK Derby: the route handlers under `apps/web/src/app/api/racing/solo`, `apps/web/src/lib/racing-solo.ts`, and `packages/db/src/racing-solo.ts`, which place tickets, draw the seed, and settle in one PostgreSQL transaction.
- The server wallet, ledger, and daily reward in `packages/db`.
- Blackjack and baccarat on the NestJS game server, off unless `CARD_GAMES_ENABLED=true`.

The database client and Better Auth are created on first use, so the web app builds and serves BK Derby without `DATABASE_URL` or `BETTER_AUTH_SECRET`.

## Local Development

Install dependencies:

```bash
corepack pnpm install
```

Run the web app:

```bash
corepack pnpm --filter web dev
```

BK Derby needs only the web app: no database and no environment variables. The service worker registers only in production builds; to try install and offline play locally, run `corepack pnpm --filter web build` and `corepack pnpm --filter web start`.

The dormant server features need more. Create a `.env` file at the repository root from `.env.example`, replace the placeholder secrets, then start PostgreSQL and apply the migrations:

```bash
docker compose up -d postgres
corepack pnpm db:migrate
```

Start the game server (`corepack pnpm --filter game-server dev`) only to work on the card games, which also need `CARD_GAMES_ENABLED=true`.

Default local URLs:

| Service | URL |
|---|---|
| Web | `http://localhost:3000` |
| Game server (card games only) | `http://localhost:4000` |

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

Automated tests run in `apps/game-server` (Jest), `packages/game-engine` (Vitest), and `packages/db` and `packages/shared` (Node test runner). The `packages/shared` tests cover BK Derby's on-device engine: the daily reward's Korea-time day, refused slips that change nothing, idempotent retries, settlement and payouts, replay determinism, history timing, and parsing stored state. The web package has typecheck and lint coverage, while its `test` script does not yet run unit tests. Database smoke scripts require a configured PostgreSQL instance and matching schema state, and cover the dormant server wallet and server BK Derby.

## Documentation Map

| Document | Purpose |
|---|---|
| [AGENTS.md](./AGENTS.md) | AI agent working rules, scope reporting, and commit discipline |
| [ENGINEERING_LOG.md](./ENGINEERING_LOG.md) | Public engineering progress log |
| [AUTH_STRUCTURE.md](./AUTH_STRUCTURE.md) | Auth, session, and game-token architecture (dormant) |
| [WALLET_TRANSACTIONS.md](./WALLET_TRANSACTIONS.md) | Wallet ledger and transaction strategy, server and on-device |
| [apps/web/README.md](./apps/web/README.md) | Web app routes, validation commands, and deployment notes |
| [apps/game-server/README.md](./apps/game-server/README.md) | Card-game server modules, socket namespaces, and environment |
| [docs/15_HORSE_RACING_BACKEND_SPEC.md](./docs/15_HORSE_RACING_BACKEND_SPEC.md) | Original BK Derby design spec for a shared, scheduled race, written before implementation. The live game is single-player, so its schedule, socket, and broadcast sections no longer apply |
| [docs/17_BACKEND_TECHNICAL_OVERVIEW.md](./docs/17_BACKEND_TECHNICAL_OVERVIEW.md) | Backend technical overview (Korean) |
| [docs/18_BACKEND_DEPLOYMENT_CHECKLIST.md](./docs/18_BACKEND_DEPLOYMENT_CHECKLIST.md) | Deployment checklist (Korean) |
| [docs/19_NEXT16_PPR_ADOPTION_PLAN.md](./docs/19_NEXT16_PPR_ADOPTION_PLAN.md) | Next.js 16 Cache Components and Partial Prerendering adoption plan (Korean) |
| [docs/21_PPR_FINAL_PERFORMANCE_REPORT.md](./docs/21_PPR_FINAL_PERFORMANCE_REPORT.md) | Partial Prerendering final performance report (Korean) |
| [docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md](./docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md) | Implementation decisions on idempotency, the ledger schema, refunds, private socket events, and stake limits (Korean) |
| [docs/06_POINT_WALLET.md](./docs/06_POINT_WALLET.md) | Early point-wallet policy draft (Korean), written before the racing build; its point amounts predate the current values |
| [docs/02_ARCHITECTURE.md](./docs/02_ARCHITECTURE.md) | Early monorepo architecture draft (Korean), written before the racing build |

## Portfolio Framing

BK Derby demonstrates:

- Full-stack monorepo design across a Next.js frontend, a shared package for game rules and contracts, and a database package, with a NestJS real-time server kept for the dormant card games.
- One game moved three times: from a live multiplayer Socket.IO server, to server-authoritative single-player route handlers, to an on-device engine with no account, keeping the same rules, contract types, and error codes throughout.
- A deterministic seeded race model, so the animation and the settled result come from the same inputs, and a seed drawn only after the tickets are locked in.
- Wallet reasoning around idempotency, all-or-nothing starts, integer multipliers, settlement, and refund, on PostgreSQL and on the device (Web Locks, one write per change), and a payout display that never runs ahead of the race on screen.
- An installable, offline PWA built on a hand-written service worker that never caches a page without the files it needs.
- Measured rendering work with Next.js 16 Cache Components and Partial Prerendering.
- AI-assisted development with explicit scope control, cross-thread coordination, and reviewable work units.
