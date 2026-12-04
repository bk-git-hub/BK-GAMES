# BK Derby Web

Next.js app for BK Derby. The workspace package is named `web` and lives in the `bk-games` repository.

This app owns the lobby, the BK Derby race screen and its on-device store, and the PWA (manifest and service worker). BK Derby needs no account and no server: points, tickets, and race history stay in the browser on the device, and the installed app plays offline.

The app also keeps the dormant server features: Better Auth and its screens, the server BK Derby route handlers under `/api/racing/solo`, and `POST /api/game-token` for the card-game sockets. They still build, but nothing in the app calls them.

## Current Routes

| Route | Purpose |
|---|---|
| `/` | Lobby: the device's points and daily reward, the entry to BK Derby, and an install button or install steps |
| `/racing/bk-derby` | BK Derby race screen |
| `/lobby` | Legacy redirect to `/` |
| `/auth` | Redirects to `/` (`next.config.ts`); sign-in is hidden |

The lobby and the race screen are static pages, and none of these routes needs an account.

## BK Derby Screen

`/racing/bk-derby` is single-player. The player fills a ticket slip and presses start, and the race runs on this page:

- Daily reward button: 1,000 points per Korea-time day
- Ticket slip for the seven ticket types, up to ten tickets per race, with the stake limits from the on-device engine
- Start button: `startLocalDerbyRace` in `src/lib/bk-derby-local.ts` places the tickets, settles the race, and returns its seed
- Track that replays the shared deterministic simulation from that seed
- Race history, horse records, and ticket history from the device
- Balance that holds back a payout until the race finishes on screen

`src/lib/bk-derby-local.ts` stores the state in `localStorage` (`bk-games:bk-derby:v1`), changes it under a Web Lock so two tabs never spend the same points, and tells other tabs about changes. The rules live in `packages/shared/src/racing-local.ts`, which returns the same types and error codes as the server's HTTP contract. Practice races use a seed drawn in the browser and touch no points.

The race model is in the [repository README](../../README.md#race-model).

## Install And Offline

- `src/app/manifest.ts` is the web app manifest; the icons are in `public/icons`, with `src/app/favicon.ico` and `src/app/apple-icon.png`.
- `public/sw.js` is the service worker. It caches the lobby and BK Derby pages with every `/_next` file they reference, plus the racing art and audio, and answers page loads network first with a three-second fallback to the cache.
- `src/app/_pwa/service-worker-registration.tsx` registers it as `/sw.js?v=<build>` in production builds only, with the per-build version from `next.config.ts`, so each deploy installs a fresh cache. In development it removes any leftover worker.
- `src/app/_home/install-app-button.tsx` shows Install app where the browser offers an install prompt, and the Share-menu steps on iPhone Safari.

When BK Derby loads new art or audio, add it to `SHELL_ASSETS` in `public/sw.js` so it is cached at install; other files under `/racing/` are cached the first time they load.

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

## Runtime Dependencies

BK Derby needs no database, no environment variables, and no game server. The database client and Better Auth are created on first use, so the app builds and serves BK Derby without `DATABASE_URL` or `BETTER_AUTH_SECRET`.

The dormant server features need PostgreSQL and the auth settings: Better Auth, the server wallet and daily reward, and the `/api/racing/solo` route handlers. The card games, which are off unless `CARD_GAMES_ENABLED=true`, also need `POST /api/game-token` and the game server at `NEXT_PUBLIC_GAME_SERVER_URL`.

## Vercel Notes

The Vercel project root should be `apps/web`.

BK Derby needs no environment variables, so every deployment, previews included, serves the full game.

The dormant server features need these if they are turned back on:

```text
DATABASE_URL
BETTER_AUTH_SECRET
BETTER_AUTH_URL or NEXT_PUBLIC_APP_URL
```

Only when the card games are on, also set `CARD_GAMES_ENABLED=true`, `GAME_TOKEN_SECRET`, and `NEXT_PUBLIC_GAME_SERVER_URL`. `NEXT_PUBLIC_GAME_SERVER_URL` should be the game-server origin only, without a Socket.IO namespace.

Each deployment origin keeps its own browser storage, so points on a preview URL do not carry over to production.
