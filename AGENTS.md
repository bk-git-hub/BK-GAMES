# BK Games Agent Guide

Keep this file concise and current. It contains repository-wide guidance only; task-specific requirements belong in the user request or the relevant design document.

## Repository Map

- `apps/web`: Next.js UI and web routes, the on-device store and table hooks for every game, the canvas renderers and Web Audio sound of BK BMX and BK Slalom, the PWA (manifest and `public/sw.js`), the dormant BK Derby API route handlers, and frontend-only state.
- `apps/game-server`: NestJS authentication bridge and authoritative real-time server for the dormant server versions of blackjack and baccarat; no live game uses it.
- `packages/db`: Drizzle schema, migrations, wallet, ledger, rewards, betting, and settlement.
- `packages/game-engine`: Pure game rules and deterministic simulations.
- `packages/shared`: Public cross-app types, the on-device engines for BK Derby, BK Underground, BK BMX, BK Slalom, blackjack, and baccarat and the device wallet they share, BK Derby's ticket rules, its forty-horse stable and race cards, the horses' records that set the odds, and its paid tipsters, the BK Derby HTTP contract, card-game socket contracts (whose shapes the on-device tables also use), and the deterministic race models that settle each race and drive its replay.
- `docs`: Architecture, domain specifications, implementation decisions, and operational reports.
- `private`: Personal reference material; never treat it as implementation authority or commit it.

## Source-of-Truth Routing

Read only the documents relevant to the task:

- Cross-cutting architecture: `docs/02_ARCHITECTURE.md`
- Security-critical implementation decisions: `docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md`
- Database and wallet: `packages/db/src/schema.ts` (all tables, including racing), `docs/06_POINT_WALLET.md`; `docs/05_DATABASE_SCHEMA.md` is a blackjack-era draft
- Socket contracts: `packages/shared/src/socket-events.ts` (blackjack and baccarat; racing has no socket namespace); `docs/04_SOCKET_EVENTS.md` is a blackjack-only draft
- HTTP APIs and admin behavior: `docs/07_API_SPEC.md`, `docs/08_ADMIN_SPEC.md`
- Device wallet (one document for every game, `bk-games:device:v1`): `packages/shared/src/device-local.ts`, `apps/web/src/lib/device-store.ts`
- Horse racing (BK Derby, single-player with no account; points and races stay on the device): `packages/shared/src/racing-local.ts`, `packages/shared/src/racing-tickets.ts`, the stable, race cards, and odds (`packages/shared/src/racing-stable.ts`, `packages/shared/src/racing-card.ts`), the horses' records and the crowd's chances the odds come from (`packages/shared/src/racing-form.ts`), the paid tipsters (`packages/shared/src/racing-tipsters.ts`), the result draw and race replay (`packages/shared/src/racing-card-simulation.ts`), `apps/web/src/lib/bk-derby-local.ts`, and `apps/web/src/app/racing/bk-derby`; the server version (`packages/db/src/racing-solo.ts`, `apps/web/src/lib/racing-solo.ts`, the route handlers under `apps/web/src/app/api/racing/solo`) is dormant; `docs/15_HORSE_RACING_BACKEND_SPEC.md` is the pre-implementation multiplayer spec
- Blackjack and baccarat (single-player on the device with the server's rules and pacing; seats, shoe, and history stay on the device; hidden from players for now: the lobby leaves them out, `apps/web/next.config.ts` redirects their routes to `/`, and `apps/web/public/sw.js` does not cache them): `packages/shared/src/blackjack-local.ts`, `packages/shared/src/baccarat-local.ts`, the rules in `packages/game-engine`, `apps/web/src/lib/blackjack-local.ts`, `apps/web/src/lib/baccarat-local.ts`, `apps/web/src/lib/step-player.ts`, and `apps/web/src/app/blackjack`, `apps/web/src/app/baccarat`
- Offline PWA: `apps/web/src/app/manifest.ts`, `apps/web/public/sw.js`, `apps/web/src/app/_pwa`
- Dormant server versions of blackjack and baccarat (game-server namespaces, server settlement, game token, admin API; off unless `CARD_GAMES_ENABLED=true`): `docs/archive/card-games/00_INDEX.md`
- BK Underground (underground fight nights, single-player with no account; five bettable bouts a night on one parlay slip, odds from public records only; fighters' HP, stats, and traits never reach the screen): `docs/22_BK_UNDERGROUND_DESIGN.md`, `packages/game-engine/src/underground`, `packages/shared/src/underground-local.ts`, `apps/web/src/lib/bk-underground-local.ts`, and `apps/web/src/app/underground`
- BK BMX (BMX races, single-player with no account; the same eight riders every race, one win bet per race at fixed odds counted from 400 practice races; the result stays hidden until the last rider is in on screen): `docs/23_BK_BMX_DESIGN.md`, `packages/game-engine/src/bmx`, `packages/shared/src/bmx-local.ts`, `apps/web/src/lib/bk-bmx-local.ts`, and `apps/web/src/app/bmx`
- BK Slalom (snowboard parallel giant slalom duels, single-player with no account; two identical riders on parallel red and blue courses set the same way and no entries, one bet per race on a side at fixed x1.97 either way, the 50:50 guaranteed by a seed-drawn course swap rather than tuning; the result stays hidden until the winner crosses the line on screen, or, for a finish under 0.05 s, until the photo-finish review ends): `docs/24_BK_SLALOM_DESIGN.md`, `packages/game-engine/src/slalom`, `packages/shared/src/slalom-local.ts`, `apps/web/src/lib/bk-slalom-local.ts`, and `apps/web/src/app/slalom`
- Boxing (dormant server spec; BK Underground does not follow it): `docs/16_BOXING_BACKEND_SPEC.md`
- Deployment: `docs/18_BACKEND_DEPLOYMENT_CHECKLIST.md`
- Next.js PPR work: `docs/19_NEXT16_PPR_ADOPTION_PLAN.md`, `docs/21_PPR_FINAL_PERFORMANCE_REPORT.md`

`docs/10_FIRST_TASKS.md` is historical setup guidance, not the current global implementation order. If current code and documentation materially disagree, report the conflict before making a design decision.

## Common Commands

Run commands from the repository root with the pinned pnpm version through Corepack.

```text
corepack pnpm install
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm build
```

Prefer the narrowest relevant verification during development:

```text
web:          corepack pnpm --filter web typecheck
web lint:     corepack pnpm --filter web lint
game server:  corepack pnpm --filter game-server test
game server lint (dormant; the root lint skips it): corepack pnpm --filter game-server lint:legacy
engine:       corepack pnpm --filter @bk-games/game-engine test
database:     corepack pnpm --filter @bk-games/db typecheck
```

Database smoke scripts require the appropriate local environment and PostgreSQL state. Select the script from `packages/db/package.json` that matches the changed flow; do not run migrations, seeds, or destructive database operations unless the task requires them.

## Critical Invariants

- The server is authoritative for cards, game state, bet limits, results, payouts, and settlement. Exception: the live games (BK Derby, BK Underground, BK BMX, BK Slalom, blackjack, baccarat) are free-points solo games with no account that deal, check bets, settle, and keep one shared wallet on the device (one browser storage document, written once per change under a Web Lock, idempotent by command ID); they never touch the server wallet or ledger, and their points convert to nothing.
- Every point mutation must be idempotent and must update the wallet and append its ledger entry in one database transaction.
- Never broadcast wallet balances, ledger data, auth tokens, raw auth user IDs, or admin roles in public table events.
- Round cancellation refunds use the persisted final bet amount and must be safe to retry.
- Bet limits are calculated and revalidated on the server; client values are display-only.
- Keep reusable game rules in `packages/game-engine`, not in gateways or UI components.
- Treat changes to `packages/shared` as public contract changes and verify every affected producer and consumer.
- The server versions of blackjack and baccarat are off by default and run only when `CARD_GAMES_ENABLED` is exactly `true`; the on-device tables do not depend on it. Do not re-enable, query, or re-link the server versions without an explicit request, and never drop their tables, schema definitions, or migrations.

## Working Agreements

- For file-changing work, briefly state the goal, expected files, and validation before editing. Read-only questions do not need a formal scope report.
- Keep each change focused. Do not mix unrelated documentation, refactors, and behavior changes.
- Continue through normal cross-file consequences of an in-scope change. Report before expanding into a new production dependency, DB schema, authentication behavior, wallet or settlement semantics, public API, or socket contract.
- Preserve user changes and unrelated worktree changes. Do not delete or rewrite files merely to make the worktree clean.
- Do not commit secrets, local environment files, logs, caches, runtime observations, or generated output artifacts.

## Verification and Done Criteria

- Add or update tests when behavior changes and a meaningful automated test is possible.
- Run the narrowest relevant checks first; run repository-wide checks when the change is cross-cutting or the task explicitly requires them.
- Review the final diff for scope, regressions, accidental generated files, secrets, and contract changes.
- Report changed files, commands run, results, and any skipped or blocked verification.
- A change is not complete when required verification is failing for a reason introduced by the change.

## Git

- After changing files, validate and commit the completed work unless the user explicitly says not to commit.
- Stage only explicit paths. Never use `git add .`, `git add -A`, `git add --all`, `git commit -a`, broad wildcard staging, or Stage All.
- Before committing, inspect `git diff --cached --name-only` and `git diff --cached`.
- Never include unrelated or pre-existing staged changes. If the staged scope is unclear or required verification fails, do not commit and explain why.
- Report the commit hash in the final response.

## Runtime Ownership

- Do not start, stop, restart, or kill a dev server or its PID unless the user explicitly asks.
- Web: `corepack pnpm --filter web dev` at `http://localhost:3000`.
- Game server: `corepack pnpm --filter game-server dev` with health check at `http://localhost:4000/health`.
- If runtime verification requires a restart, ask the user to perform it and explain why.
