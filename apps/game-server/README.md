# BK Games Card-Game Server

NestJS + Socket.IO realtime runtime for the server versions of the card games, blackjack and baccarat. The workspace package is named `game-server` and lives in the `bk-games` repository.

No live game uses this service. BK Derby, blackjack, and baccarat are single-player and run on the device, in the browser; see the [repository README](../../README.md#card-table-model). The device tables play this server's rules and pacing and use its socket-contract shapes, but they never connect to it. The server versions are off unless `CARD_GAMES_ENABLED` is exactly `true`, so with the default settings this service only answers its health check. The web app also no longer has the Socket.IO client that played them. [docs/archive/card-games/00_INDEX.md](../../docs/archive/card-games/00_INDEX.md) covers turning them back on, with the web code to restore, seeds, and smoke scripts.

The web app owns browser auth and UI. With the server versions on, this service owns the long-running table state, their Socket.IO namespaces, round timers, game commands, and settlement orchestration.

## Modules

| Module | Loaded | Purpose |
|---|---|---|
| `AuthModule` | Always | Validate short-lived game tokens issued by `apps/web` |
| `WalletModule` | Always | Game-server access to wallet-backed DB transaction helpers |
| `HealthModule` | Always | `GET /health` |
| `BlackjackModule` | Only with `CARD_GAMES_ENABLED=true` | `/blackjack` namespace and `GET /blackjack/tables` |
| `BaccaratModule` | Only with `CARD_GAMES_ENABLED=true` | `/baccarat` namespace |

The event contracts for both namespaces are in `packages/shared/src/socket-events.ts`.

## Local Development

From the repository root:

```bash
corepack pnpm --filter game-server dev
```

Default local URL:

```text
http://localhost:4000
```

Health check:

```text
http://localhost:4000/health
```

Per repository rules, dev server start/stop/restart is manual.

## Validation

From the repository root:

```bash
corepack pnpm --filter game-server typecheck
corepack pnpm --filter game-server lint:legacy
corepack pnpm --filter game-server test
```

The server is dormant, so its lint is `lint:legacy`: the root `corepack pnpm lint` does not run it. It has known Prettier and lint errors, left as they are while the server is off. Typecheck and tests still run from the root.

## Environment

Typical local environment values:

```text
GAME_SERVER_HOST=localhost
GAME_SERVER_PORT=4000
GAME_TOKEN_SECRET=...
DATABASE_URL=postgres://...
GAME_SERVER_CORS_ORIGINS=http://localhost:3000
CARD_GAMES_ENABLED=true
```

The game token secret must match the web app's `GAME_TOKEN_SECRET`.

The server reads the repository-root `.env` first and then `apps/game-server/.env`.

- Port: `GAME_SERVER_PORT`, then `PORT`, then `4000`.
- Host: `GAME_SERVER_HOST`; without it, `0.0.0.0` when `NODE_ENV=production` and `localhost` otherwise.
- CORS: `http://localhost:3000` and `http://127.0.0.1:3000` are always allowed. Add origins as comma-separated values in `GAME_SERVER_CORS_ORIGINS` or `CORS_ORIGINS`; the origin in `NEXT_PUBLIC_APP_URL` is also allowed. Outside production, `http` origins on port 3000 from loopback and private-network addresses are allowed unless `GAME_SERVER_ALLOW_NETWORK_DEV_ORIGINS=false`.
- `GAME_SOCKET_DEV_AUTH=true` lets commands fall back to handshake-supplied identity when no token is sent. Leave it unset outside local development.
