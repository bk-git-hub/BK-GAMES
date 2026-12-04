# BK Derby Web

Next.js frontend and API for BK Derby. The workspace package is named `web` and lives in the `bk-games` repository.

This app owns the public home page, auth screens, the BK Derby race screen, and its API: Better Auth, the BK Derby route handlers under `/api/racing/solo`, and `POST /api/game-token` for the card-game sockets.

## Current Routes

| Route | Purpose | Auth |
|---|---|---|
| `/` | Home page: entry to BK Derby plus a guest/login-aware daily reward and wallet panel | Public; login required to claim |
| `/auth` | Sign in and sign up | Public |
| `/lobby` | Legacy redirect to `/` | Public |
| `/racing/bk-derby` | BK Derby race screen | Public for practice races; login required for point tickets |

## BK Derby Screen

`/racing/bk-derby` is single-player. The player fills a ticket slip and presses start, and the race runs on this page:

- Ticket slip for the seven ticket types, up to ten tickets per race, with the stake limits from `GET /api/racing/solo`
- Start button: `POST /api/racing/solo/races` places the tickets, settles the race, and returns its seed
- Track that replays the shared deterministic simulation from that seed on a clock aligned to the server time
- Race history, horse records, and the signed-in user's ticket history from `GET /api/racing/solo/races` and `GET /api/racing/solo/bets`
- Wallet balance from the API responses, holding back a payout until the race finishes on screen

The page renders the first state on the server and asks again after mounting. Guests, and players who start with an empty slip, run practice races: the browser draws the seed, and nothing touches points or the database.

The race model, request shapes, and settlement steps are in the [repository README](../../README.md#race-model).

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

## Validation

From the repository root:

```bash
corepack pnpm --filter web typecheck
corepack pnpm --filter web lint
corepack pnpm --filter web build
```

## Runtime Dependencies

The public home page should render without requiring the game server.

BK Derby needs only this app and PostgreSQL:

- Better Auth session routes
- PostgreSQL-backed auth, wallet, and racing data
- The BK Derby route handlers under `/api/racing/solo`

The card games, which are off unless `CARD_GAMES_ENABLED=true`, also need `POST /api/game-token` and the game server at `NEXT_PUBLIC_GAME_SERVER_URL`.

## Vercel Notes

The Vercel project root should be `apps/web`.

Minimum production environment variables for a working authenticated deployment:

```text
DATABASE_URL
BETTER_AUTH_SECRET
BETTER_AUTH_URL or NEXT_PUBLIC_APP_URL
```

Run the functions next to the database. A race start makes several queries in one transaction, so every round trip counts. With the Neon database in Singapore (`ap-southeast-1`), set the project's function region to Singapore (`sin1`).

Only when the card games are on, also set `CARD_GAMES_ENABLED=true`, `GAME_TOKEN_SECRET`, and `NEXT_PUBLIC_GAME_SERVER_URL`. `NEXT_PUBLIC_GAME_SERVER_URL` should be the game-server origin only, without a Socket.IO namespace.
