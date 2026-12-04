# BK Derby

BK Derby is a single-player horse-racing simulation played with free points. The player fills a ticket slip and starts the race. The server places the tickets, draws the race seed only after they are locked in, decides the finish order, and settles every ticket in one transaction. The browser replays the same seeded simulation as the race animation.

Points are free and have no cash value. There is no way to deposit, withdraw, exchange, or transfer them.

The repository and its workspace packages are named `bk-games` (`@bk-games/db`, `@bk-games/shared`, `@bk-games/game-engine`).

## What This Project Is

BK Derby is a portfolio-scale full-stack project focused on server-authoritative game logic and point-wallet correctness.

- Free points only
- No cash deposits or withdrawals
- No point exchange, point transfer, or marketplace
- Fictional horses only
- Authenticated accounts with Better Auth
- Wallet and ledger-backed point movement
- Server-authoritative tickets, results, and settlement
- Serverless: Next.js route handlers and PostgreSQL, with no long-running game server

The core loop is simple: open the home page, sign in to claim the daily free points, add tickets to the slip, press start, watch the five-second countdown and the race, and see the tickets settle as the last horse crosses the line. Guests can run practice races without points.

## Screenshots

| Account Access |
|---|
| <img src="./docs/screenshots/readme/auth.png" alt="Sign in and sign up page" width="420" /> |

| BK Derby |
|---|
| <img src="./docs/screenshots/readme/bk-derby.png" alt="BK Derby racing screen" width="640" /> |

Screenshots are local development snapshots.

## Product Surfaces

| Route | Purpose | Auth |
|---|---|---|
| `/` | Home page: entry to BK Derby plus a guest/login-aware daily reward and wallet panel | Public; login required to claim |
| `/auth` | Sign in and sign up | Public |
| `/lobby` | Legacy redirect to `/` | Public |
| `/racing/bk-derby` | BK Derby screen: track, ticket slip and start button, race history, horse records, and personal ticket history | Public for practice races; login required for point tickets |

## Tech Stack

| Area | Stack |
|---|---|
| Web and game API | Next.js 16, React 19, TypeScript, App Router, React Compiler, Cache Components; BK Derby runs in route handlers |
| Styling and UI | Tailwind CSS 4, Base UI, shadcn/ui primitives |
| Card-game server | NestJS 11, Socket.IO 4, for blackjack and baccarat, which are off by default |
| Database | PostgreSQL 17 locally, Drizzle ORM, node-postgres |
| Auth | Better Auth (email and password); JOSE-issued short-lived game tokens for the card-game sockets |
| Race simulation | Deterministic seeded TypeScript model in `packages/shared`, run on the server to settle and in the browser to animate |
| Monorepo | pnpm 10 workspaces, Turbo 2 |
| Local infra | Docker Compose PostgreSQL |
| Quality gates | TypeScript typecheck, ESLint, Jest game-server tests, Vitest and Node test-runner package tests, PostgreSQL smoke scripts |

## BK Derby Features

- A private race table for each player, with six fictional horses. Race numbers count per player, and one player's start never waits on another's.
- No schedule and no ticket window. The player starts each race: a five-second countdown, then the race, which must finish inside 50 seconds, then ten seconds of result.
- Up to ten tickets per race, of the seven types below. Each ticket stakes 100 to 6,000 points, and the slip's total must fit the wallet's available balance. The server re-validates every limit.
- Fixed multipliers. Each multiplier is the inverse of the ticket's chance in an evenly matched field, times a 90% payout rate. It is stored on the ticket as an integer numerator and denominator when the ticket is accepted, and payouts use integer math.
- Practice races for guests, and for players who start with an empty slip. The browser draws the seed, and nothing touches points or the database.
- Recent race history and per-horse records on the race screen, plus a personal ticket history for the signed-in user.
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

- Continue production hardening for deployment, observability, and operational recovery.
- Add runtime schema validation for shared HTTP and Socket.IO payloads. `packages/shared` provides compile-time TypeScript contracts, while the racing route handlers and the card-game gateways validate input by hand.
- Add an automated web test suite. Its `test` script is a placeholder; most database behavior is verified through PostgreSQL-backed smoke scripts.

## Architecture

```text
apps/web
  Next.js app for the public home, auth, the BK Derby screen, and the BK Derby API route handlers.

apps/game-server
  NestJS + Socket.IO runtime for the card games, which are off by default. BK Derby does not use it.

packages/shared
  The BK Derby HTTP contract and replay timeline, the deterministic race simulation, and the card-game socket contracts.

packages/db
  Drizzle schema, wallet ledger helpers, the single-player race transaction, ticket placement, settlement, history queries, seed scripts, and smoke scripts.

packages/game-engine
  Framework-free TypeScript game-logic modules with Vitest tests. The race does not import this package.
```

Runtime dependencies on the race path:

```mermaid
flowchart LR
  Browser["Browser"]
  Web["apps/web route handlers"]
  Shared["packages/shared"]
  DB["packages/db + PostgreSQL"]

  Browser --> Web
  Browser --> Shared
  Web --> DB
  Web --> Shared
  DB --> Shared
```

The web app owns the Better Auth browser session, and the BK Derby route handlers read it directly. The short-lived game token from `POST /api/game-token` is only for the card-game sockets.

## Race Model

The server is the source of truth for accepted tickets, the race seed, the finish order, and settlement. The browser animates the race from the server's seed, but it does not decide outcomes.

BK Derby's API is served by Next.js route handlers under `apps/web/src/app/api/racing/solo`:

| Endpoint | Purpose |
|---|---|
| `GET /api/racing/solo` | Lineup, stake limits, ticket types, and timings for everyone; for a signed-in player, also the wallet balance, the next race number, and a race still on screen |
| `POST /api/racing/solo/races` | Start a race with `{ commandId, tickets: [{ betType, entryNumbers, amount }] }`; login required |
| `GET /api/racing/solo/races` | The player's finished races, newest first; optional `limit` (default 8, max 50); login required |
| `GET /api/racing/solo/bets` | The player's tickets; optional `limit` (default 20, max 50); login required |

A start, step by step:

1. **Slip.** The browser sends the slip with a `commandId`. The route handler reads the Better Auth session and checks the request shape.
2. **Tickets.** `startSoloRacingRace` in `packages/db/src/racing-solo.ts` opens one transaction. It locks the player's private table, returns the earlier race if this `commandId` already started one (and refuses the id if the tickets differ), checks the slip's total against the available balance, creates the race and its entries, and places each ticket with `placeRacingBetInTransaction`, which enforces the stake limits, debits the wallet, and appends the `BET` ledger entry.
3. **Seed.** Only after every ticket is in does the server draw a random seed. It runs `packages/shared/src/racing-simulation.ts` and keeps the first seed whose race finishes inside 50 seconds, drawing at most eight. If none does, the race is cancelled and every ticket is refunded with a `CANCEL_REFUND` entry.
4. **Settlement.** In the same transaction, `settleRacingRaceInTransaction` writes the final ranks, marks each ticket won or lost, credits a `PAYOUT` entry for each winner, and marks the race settled. The race's `finishedAt` is the moment its last horse crosses the line on screen.
5. **Replay.** The response carries the seed, the entries, and the settled tickets. The browser rebuilds the same simulation timeline and plays it on a 100 ms clock aligned to the server time: the five-second countdown, then the race.
6. **Result.** The browser holds the result back until the race finishes on screen. The wallet it shows leaves out the pending payout, the race's tickets stay pending, and race history leaves the race out until its `finishedAt`, on the server as well. A reload mid-race resumes the replay instead of showing the result.

Practice races use the same simulation with a seed drawn in the browser. They touch no points and no database rows, and they last only as long as the page.

The simulation is deterministic: the same seed produces the same race in the browser and on the server, so the animation always matches the settled result.

`packages/shared` provides compile-time TypeScript contracts rather than runtime schemas. The route handlers parse and validate the request body themselves.

## Wallet And Points

The wallet system is intentionally conservative:

- Daily rewards create free points for play: 1,000 points per Korea-time day.
- Wallet updates and point ledger inserts happen atomically in one database transaction.
- A race start places every ticket, draws the seed, and settles in one database transaction, so a start happens completely or not at all.
- Point-changing requests use idempotency keys. A retried start returns the same race and charges once.
- Cancellation refunds use the stake stored on the ticket and are safe to retry.
- Balances and tickets go only to their signed-in owner. Nothing is broadcast.

Application code treats point ledger rows as append-only. PostgreSQL unique and check constraints protect idempotency, non-negative balances, and ledger balance math, but the database does not currently use a ledger-specific trigger or restricted role to prohibit every `UPDATE` or `DELETE`.

This keeps race animation and UX separate from point correctness. UI can be polished freely while the backend remains authoritative.

## Local Development

Install dependencies:

```bash
corepack pnpm install
```

Create a `.env` file at the repository root from `.env.example` and replace the placeholder secrets.

Start local PostgreSQL and apply the migrations:

```bash
docker compose up -d postgres
corepack pnpm db:migrate
```

No seed step is needed. Until the database has horses, the lineup comes from the built-in stable, and the first points race adds it.

Run the web app:

```bash
corepack pnpm --filter web dev
```

BK Derby needs only the web app and PostgreSQL. Start the game server (`corepack pnpm --filter game-server dev`) only to work on the card games, which also need `CARD_GAMES_ENABLED=true`.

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

Automated tests run in `apps/game-server` (Jest), `packages/game-engine` (Vitest), and `packages/db` and `packages/shared` (Node test runner). The web package has typecheck and lint coverage, while its `test` script does not yet run unit tests. Database smoke scripts require a configured PostgreSQL instance and matching schema state. `smoke:racing-solo` starts single-player races against it: retries that charge once, overspent and over-limit slips refused whole, per-player race numbers, concurrent starts, and a replay that lands on the settled order.

## Documentation Map

| Document | Purpose |
|---|---|
| [AGENTS.md](./AGENTS.md) | AI agent working rules, scope reporting, and commit discipline |
| [ENGINEERING_LOG.md](./ENGINEERING_LOG.md) | Public engineering progress log |
| [AUTH_STRUCTURE.md](./AUTH_STRUCTURE.md) | Auth, session, and game-token architecture |
| [WALLET_TRANSACTIONS.md](./WALLET_TRANSACTIONS.md) | Wallet ledger and transaction strategy |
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

- Full-stack monorepo design across a Next.js frontend with route handlers, a shared contract package, and a database package, with a NestJS real-time server kept for the dormant card games.
- Server-authoritative play without a long-running server: the seed is drawn only after the tickets are locked in, a race settles within the request that starts it, and the browser replays it from the seed on a clock aligned to the server.
- A deterministic seeded race model, so the animation and the settled result come from the same inputs.
- Wallet and ledger reasoning around idempotency, row locks, integer multipliers, single-transaction placement, settlement, and refund, and a payout display that never runs ahead of the race on screen.
- Moving a live multiplayer game off a long-running Socket.IO server onto serverless route handlers while keeping the wallet rules unchanged.
- Measured rendering work with Next.js 16 Cache Components and Partial Prerendering.
- AI-assisted development with explicit scope control, cross-thread coordination, and reviewable work units.
